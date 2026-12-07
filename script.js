/* ==========================================================
   Nuestro destino está escrito por matemáticas
   Motor de la experiencia — JavaScript puro + Canvas 2D

   f(x) = sin(10x)   (blanca)
   g(x) = sin(11x)   (rosa)
   Ángulos en radianes. Las funciones nunca se deforman:
   solo se recorren con una cámara que avanza por el eje X.

   sin(10x) = sin(11x)  ⇔  x = 2kπ  ó  x = (2k+1)π / 21
   Encuentros: π/21, 3π/21, 5π/21, 7π/21, 9π/21 y el final 11π/21.
   ========================================================== */

(function () {
  'use strict';

  /* ---------------------------------------------------------
     Constantes y utilidades
     --------------------------------------------------------- */

  const TAU = Math.PI * 2;
  const SERIF =
    '"Cormorant Garamond","Palatino Linotype",Palatino,"Iowan Old Style","Book Antiqua",Georgia,"Times New Roman",serif';

  const INTRO_DELAY = 1.4; // el plano se ilumina antes de que nazcan las curvas
  const ENCOUNTERS = 6; // cinco normales + el final
  const LABEL_TEXT = 'y\u00A0=\u00A0sin\u00A010x';
  const LABEL_TEXT_2 = 'y\u00A0=\u00A0sin\u00A011x';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  /** Funciones matemáticas originales. */
  const f = (x) => Math.sin(10 * x);
  const g = (x) => Math.sin(11 * x);

  /** Generador pseudoaleatorio con semilla (mulberry32). */
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomSeed() {
    if (window.crypto && window.crypto.getRandomValues) {
      const u = new Uint32Array(1);
      window.crypto.getRandomValues(u);
      return u[0];
    }
    return (Math.random() * 4294967296) >>> 0;
  }

  /**
   * Intersección k-ésima de sin(10x) y sin(11x) para x > 0:
   * x = (2k+1)π/21. Se refina con Newton sobre h(x) = f(x) - g(x).
   */
  function intersectionX(k) {
    let x = ((2 * k + 1) * Math.PI) / 21;
    for (let i = 0; i < 4; i++) {
      const h = f(x) - g(x);
      const d = 10 * Math.cos(10 * x) - 11 * Math.cos(11 * x);
      if (Math.abs(d) < 1e-9) break;
      x -= h / d;
    }
    return x;
  }

  const formatTick = (v) => {
    const s = (Math.round(v * 100) / 100).toFixed(1);
    return s.charAt(0) === '-' ? '\u2212' + s.slice(1) : s;
  };

  /* ---------------------------------------------------------
     Geometría del corazón (curva paramétrica)
     x(θ) = 16 sin³θ
     y(θ) = 13cosθ − 5cos2θ − 2cos3θ − cos4θ
     Normalizado: ancho = 1, centrado en su caja envolvente.
     --------------------------------------------------------- */

  const HEART_N = 200;
  const HEART_X = new Float32Array(HEART_N + 1);
  const HEART_Y = new Float32Array(HEART_N + 1);
  let HEART_ASPECT = 1;

  (function buildHeart() {
    const rx = new Float64Array(HEART_N + 1);
    const ry = new Float64Array(HEART_N + 1);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let j = 0; j <= HEART_N; j++) {
      const th = (j / HEART_N) * TAU;
      const x = 16 * Math.pow(Math.sin(th), 3);
      const y =
        13 * Math.cos(th) -
        5 * Math.cos(2 * th) -
        2 * Math.cos(3 * th) -
        Math.cos(4 * th);
      rx[j] = x;
      ry[j] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const w = maxX - minX;
    const cy = (minY + maxY) / 2;
    const cx = (minX + maxX) / 2;
    for (let j = 0; j <= HEART_N; j++) {
      HEART_X[j] = (rx[j] - cx) / w;
      HEART_Y[j] = (ry[j] - cy) / w;
    }
    HEART_ASPECT = (maxY - minY) / w;
  })();

  /* ---------------------------------------------------------
     Línea de tiempo: relaciona tiempo con coordenada X
     Interpolación cúbica de Hermite monótona (tangentes de
     Fritsch–Carlson) que pasa EXACTAMENTE por cada encuentro.
     --------------------------------------------------------- */

  class Timeline {
    constructor(rand) {
      // Tiempos de los cinco encuentros (variables y con separación mínima)
      const ranges = [[20, 35], [45, 70], [75, 105], [110, 140], [145, 170]];
      const times = [];
      let prev = 0;
      ranges.forEach(([lo, hi], i) => {
        const min = Math.max(lo, prev + (i === 0 ? 0 : 15));
        const max = Math.max(min + 2, hi);
        const t = lerp(min, max, rand());
        times.push(t);
        prev = t;
      });
      // Encuentro final: hacia el segundo 180
      times.push(Math.max(179 + rand() * 3, prev + 10));

      this.times = times;
      this.meetX = times.map((_, i) => intersectionX(i));
      this.meetY = this.meetX.map(f);
      this.final = times[ENCOUNTERS - 1];
      this.buildKnots(rand);
      this.cursor = 0;
    }

    buildKnots(rand) {
      const knots = [
        { t: 0, x: 0, kind: 'rest' },
        { t: INTRO_DELAY, x: 0, kind: 'rest' }
      ];

      // Nacimiento: las curvas se escriben desde el origen
      const tb = 4.6 + rand() * 0.9;
      const xb = 0.08 + rand() * 0.014;
      knots.push({ t: tb, x: xb, kind: 'birth' });

      let tp = tb;
      let xp = xb;
      for (let i = 0; i < ENCOUNTERS; i++) {
        const Ti = this.times[i];
        const Xi = this.meetX[i];
        const last = i === ENCOUNTERS - 1;
        const span = Ti - tp;
        const n = span > 40 ? 3 : 2;
        let prevD = 0;
        for (let j = 1; j <= n; j++) {
          // Ritmo: nudos intermedios con pequeñas variaciones
          const u = j / (n + 1) + (rand() - 0.5) * 0.14;
          const base = last
            ? 1 - Math.pow(1 - u, 1.9)
            : lerp(u, u * u * (3 - 2 * u), 0.3);
          let d = base + (rand() - 0.5) * 0.1;
          d = clamp(d, prevD + 0.04, 0.97);
          prevD = d;
          knots.push({
            t: tp + u * span,
            x: xp + d * (Xi - xp),
            kind: 'free'
          });
        }
        knots.push({ t: Ti, x: Xi, kind: 'meet', index: i });
        tp = Ti;
        xp = Xi;
      }

      // Tras el final, la marcha se vuelve casi imperceptible
      knots.push({
        t: this.times[ENCOUNTERS - 1] + 70,
        x: this.meetX[ENCOUNTERS - 1] + 0.022,
        kind: 'end'
      });

      // Tangentes
      const n = knots.length;
      const del = new Array(n - 1);
      for (let i = 0; i < n - 1; i++) {
        del[i] = (knots[i + 1].x - knots[i].x) / (knots[i + 1].t - knots[i].t);
      }
      knots[0].m = 0;
      knots[n - 1].m = 0;
      for (let i = 1; i < n - 1; i++) {
        const a = del[i - 1];
        const b = del[i];
        const k = knots[i];
        if (a * b <= 0) {
          k.m = 0;
          continue;
        }
        let factor;
        if (k.kind === 'meet') factor = k.index === ENCOUNTERS - 1 ? 0.16 : 0.3;
        else if (k.kind === 'birth') factor = 0.9;
        else factor = rand() < 0.2 ? 0.35 : 0.85 + rand() * 0.3;
        const harmonic = (2 * a * b) / (a + b);
        k.m = Math.min(harmonic * factor, 2.9 * Math.min(a, b));
      }
      this.knots = knots;
    }

    /** Posición X de la cabeza de las curvas en el instante t. */
    position(t) {
      const K = this.knots;
      const last = K.length - 1;
      if (t <= 0) return 0;
      if (t >= K[last].t) return K[last].x;
      let i = this.cursor;
      while (i < last - 1 && t > K[i + 1].t) i++;
      while (i > 0 && t < K[i].t) i--;
      this.cursor = i;
      const k0 = K[i];
      const k1 = K[i + 1];
      const h = k1.t - k0.t;
      const s = (t - k0.t) / h;
      const s2 = s * s;
      const s3 = s2 * s;
      return (
        (2 * s3 - 3 * s2 + 1) * k0.x +
        (s3 - 2 * s2 + s) * h * k0.m +
        (-2 * s3 + 3 * s2) * k1.x +
        (s3 - s2) * h * k1.m
      );
    }
  }

  /* ---------------------------------------------------------
     Música
     --------------------------------------------------------- */

  class MusicController {
    constructor(button, audio, toast) {
      this.button = button;
      this.audio = audio;
      this.toast = toast;
      this.intent = false;
      this.fadeToken = 0;
      this.toastTimer = 0;
      this.targetVolume = 0.85;

      this.button.addEventListener('click', () => this.toggle());
      this.audio.addEventListener('error', () => {
        if (this.intent) this.fail();
      });
    }

    setUI(playing) {
      this.button.classList.toggle('is-playing', playing);
      this.button.setAttribute('aria-pressed', playing ? 'true' : 'false');
      this.button.setAttribute(
        'aria-label',
        playing ? 'Pausar música' : 'Reproducir música'
      );
    }

    note(text) {
      this.toast.textContent = text;
      this.toast.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.toast.classList.remove('show'), 4200);
    }

    fail() {
      this.fadeToken++;
      this.intent = false;
      this.setUI(false);
      this.note('No se pudo reproducir 22.mp3');
    }

    fadeTo(target, ms, done) {
      const token = ++this.fadeToken;
      const audio = this.audio;
      const from = audio.volume;
      const start = performance.now();
      const step = (now) => {
        if (token !== this.fadeToken) return;
        const k = clamp((now - start) / ms, 0, 1);
        try {
          audio.volume = clamp(lerp(from, target, k), 0, 1);
        } catch (e) {
          /* algunos navegadores móviles ignoran el volumen */
        }
        if (k < 1) requestAnimationFrame(step);
        else if (done) done();
      };
      requestAnimationFrame(step);
    }

    async toggle() {
      if (this.intent) this.pause();
      else await this.play();
    }

    async play() {
      this.intent = true;
      this.setUI(true);
      const audio = this.audio;
      if (!audio.getAttribute('src')) {
        audio.src = audio.dataset.src || '22.mp3';
      }
      audio.loop = true;
      try {
        audio.volume = 0;
      } catch (e) {
        /* sin control de volumen */
      }
      try {
        await audio.play();
        if (this.intent) this.fadeTo(this.targetVolume, 1600);
      } catch (err) {
        if (this.intent) this.fail();
      }
    }

    pause() {
      this.intent = false;
      this.setUI(false);
      this.fadeTo(0, 650, () => {
        if (!this.intent) this.audio.pause();
      });
    }
  }

  /* ---------------------------------------------------------
     Experiencia
     --------------------------------------------------------- */

  const FINAL_LAYERS = [
    { s: 1.0, alpha: 0.96, lw: 2.5, delay: 0.3, top: '#ffffff', bot: '#ff65aa' },
    { s: 0.83, alpha: 0.52, lw: 1.5, delay: 1.3, top: '#ffffff', bot: '#ffd0e6' },
    { s: 1.17, alpha: 0.44, lw: 1.3, delay: 2.1, top: '#ffb3d6', bot: '#f04491' }
  ];

  class Experience {
    constructor(dom) {
      this.dom = dom;
      this.canvas = dom.canvas;
      this.ctx = this.canvas.getContext('2d', { alpha: true });
      this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reduced = this.motionQuery.matches;
      this.motionQuery.addEventListener
        ? this.motionQuery.addEventListener('change', (e) => (this.reduced = e.matches))
        : this.motionQuery.addListener((e) => (this.reduced = e.matches));

      this.layout = {
        W: 0, H: 0, dpr: 1, landscape: false, m: 0, sx: 1, sy: 1, lw: 2.8,
        sc: 1, stepX: 0.1, stepY: 0.2, finalFx: 0, finalFy: 0, finalAxisY: 0,
        mainW: 0, padT: 0, padR: 0, padB: 0, padL: 0, tickFont: '', labelFont: '',
        labelW: 100, labelW2: 100
      };

      this.ambientCache = new WeakMap();
      this.last = null;
      this.dt = 0.016;

      this.buildGradients();
      this.reset();
      this.bindEvents();
      this.resize();
      this.tick = this.tick.bind(this);
      requestAnimationFrame(this.tick);
    }

    /* ----- reinicio ----- */

    reset() {
      this.rand = createRng(randomSeed());
      this.timeline = new Timeline(this.rand);
      this.t = 0;
      this.next = 0;
      this.emitters = [];
      this.finalE = null;
      this.X = 0;
      this.cam = 0;
      this.axisY = this.layout.H * 0.5;
      this.lblW = null;
      this.lblP = null;
      this.ui = { on: false, a: false, b: false, restart: false };
      this.wCam = 0;
      this.wPrep = 0;
      this.post = 0;
      this.prep = 0;

      const d = this.dom;
      d.message.classList.remove('is-on');
      d.msgA.classList.remove('show');
      d.msgB.classList.remove('show');
      d.restart.classList.remove('visible');
      d.restart.tabIndex = -1;
      if (this.layout.W) this.updateFinalComposition();
    }

    /* ----- eventos ----- */

    bindEvents() {
      const onResize = () => this.resize();
      if ('ResizeObserver' in window) {
        this.resizeObserver = new ResizeObserver(onResize);
        this.resizeObserver.observe(this.dom.stage);
      }
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', onResize);
      document.addEventListener('visibilitychange', () => {
        this.last = null; // evita saltos al volver a la pestaña
      });
      this.dom.restart.addEventListener('click', () => {
        this.reset();
        this.last = null;
      });
    }

    /* ----- tamaño real, devicePixelRatio, áreas seguras ----- */

    resize() {
      const L = this.layout;
      const rect = this.dom.stage.getBoundingClientRect();
      const W = Math.max(1, Math.round(rect.width));
      const H = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(W * dpr);
      this.canvas.height = Math.round(H * dpr);

      L.W = W;
      L.H = H;
      L.dpr = dpr;
      L.landscape = W / H >= 1.15;
      L.m = Math.min(W, H * 0.75);

      // Proporción fija entre ejes: las ondas jamás se estiran
      L.sy = H * (L.landscape ? 0.36 : 0.34);
      L.sx = L.sy * (L.landscape ? 4.2 : 3.4);
      L.lw = clamp(2.3 + L.m / 650, 2.5, 3.2);
      L.sc = L.lw / 2.8;
      L.stepX = L.sx * 0.1 >= 52 ? 0.1 : 0.2;
      L.stepY = L.sy * 0.2 >= 38 ? 0.2 : 0.5;

      const probe = getComputedStyle(this.dom.probe);
      L.padT = parseFloat(probe.paddingTop) || 0;
      L.padR = parseFloat(probe.paddingRight) || 0;
      L.padB = parseFloat(probe.paddingBottom) || 0;
      L.padL = parseFloat(probe.paddingLeft) || 0;

      const tf = clamp(L.m * 0.03, 10.5, 13);
      L.tickFont = 'italic ' + tf.toFixed(1) + 'px ' + SERIF;
      const lf = clamp(L.m * 0.044, 14.5, 21);
      L.labelFont = 'italic 500 ' + lf.toFixed(1) + 'px ' + SERIF;

      const ctx = this.ctx;
      ctx.font = L.labelFont;
      L.labelW = Math.max(ctx.measureText(LABEL_TEXT).width, ctx.measureText(LABEL_TEXT_2).width);

      // Degradados de las curvas (dependen del ancho)
      this.gradWhite = this.makeFadeGradient('247,245,242');
      this.gradPink = this.makeFadeGradient('240,68,145');

      this.updateFinalComposition();
    }

    updateFinalComposition() {
      const L = this.layout;
      const safeTop = L.padT;
      if (L.landscape) {
        L.finalFx = Math.max(L.W * 0.3, L.padL + L.W * 0.22);
        L.finalFy = (safeTop + (L.H - L.padB)) / 2;
        L.mainW = Math.min(L.W * 0.36, (L.H * 0.62) / HEART_ASPECT);
      } else {
        L.finalFx = L.W * 0.5;
        L.finalFy = Math.max(L.H * 0.37, safeTop + L.H * 0.2);
        L.mainW = Math.min(L.W * 0.66, (L.H * 0.34) / HEART_ASPECT);
      }
      const yF = this.timeline.meetY[ENCOUNTERS - 1];
      // Y(v) = axisY − v·sy  ⇒  axisY = fy + yF·sy
      L.finalAxisY = L.finalFy + yF * L.sy;
    }

    makeFadeGradient(rgb) {
      const c = this.ctx;
      const gr = c.createLinearGradient(0, 0, this.layout.W, 0);
      gr.addColorStop(0, 'rgba(' + rgb + ',0.3)');
      gr.addColorStop(0.2, 'rgba(' + rgb + ',1)');
      gr.addColorStop(1, 'rgba(' + rgb + ',1)');
      return gr;
    }

    /* Degradados unitarios reutilizables (se escalan con transform) */
    buildGradients() {
      const c = this.ctx;
      const radial = (stops) => {
        const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        stops.forEach(([o, col]) => gr.addColorStop(o, col));
        return gr;
      };
      this.gWhite = radial([
        [0, 'rgba(247,245,242,0.95)'],
        [0.22, 'rgba(247,245,242,0.38)'],
        [0.55, 'rgba(247,245,242,0.08)'],
        [1, 'rgba(247,245,242,0)']
      ]);
      this.gPink = radial([
        [0, 'rgba(255,120,178,0.95)'],
        [0.22, 'rgba(255,101,170,0.4)'],
        [0.55, 'rgba(240,68,145,0.1)'],
        [1, 'rgba(240,68,145,0)']
      ]);
      this.gFlash = radial([
        [0, 'rgba(255,255,255,1)'],
        [0.12, 'rgba(255,226,240,0.7)'],
        [0.38, 'rgba(255,101,170,0.26)'],
        [1, 'rgba(240,68,145,0)']
      ]);
      this.gSoft = radial([
        [0, 'rgba(255,101,170,0.34)'],
        [0.6, 'rgba(240,68,145,0.1)'],
        [1, 'rgba(240,68,145,0)']
      ]);
      const fl = c.createLinearGradient(-1, 0, 1, 0);
      fl.addColorStop(0, 'rgba(255,255,255,0)');
      fl.addColorStop(0.5, 'rgba(255,240,248,0.95)');
      fl.addColorStop(1, 'rgba(255,255,255,0)');
      this.gFlare = fl;
    }

    /* ----- coordenadas matemáticas → pantalla ----- */

    sxp(x) {
      return this.layout.W * 0.5 + (x - this.cam) * this.layout.sx;
    }

    Y(v) {
      return this.axisY - v * this.layout.sy;
    }

    /* ----- bucle principal ----- */

    tick(now) {
      if (this.last === null) this.last = now;
      const dt = clamp((now - this.last) / 1000, 0, 0.25);
      this.last = now;
      this.dt = dt;
      if (this.layout.W > 0) {
        this.t += dt;
        this.update();
        this.draw();
      }
      requestAnimationFrame(this.tick);
    }

    /* ----- actualización de estado ----- */

    update() {
      const L = this.layout;
      const tl = this.timeline;
      const t = this.t;
      const T6 = tl.final;

      this.X = tl.position(t);

      // Cámara: el extremo activo vive en la zona centro-derecha
      // y, hacia el final, la cámara se centra en la intersección definitiva.
      this.wCam = smooth(T6 - 32, T6, t);
      this.wPrep = smooth(T6 - 28, T6, t);
      this.post = smooth(T6, T6 + 25, t);
      const viewW = L.W / L.sx;
      const offN = 0.14 * viewW * smooth(0, 0.22, this.X);
      const offF = (L.finalFx / L.W - 0.5) * viewW;
      this.cam = this.X - lerp(offN, offF, this.wCam);
      this.axisY = lerp(L.H * 0.5, L.finalAxisY, this.wCam);

      // Anticipación (casi imperceptible) antes de cada encuentro normal
      let prep = 0;
      for (let i = 0; i < ENCOUNTERS - 1; i++) {
        const Ti = tl.times[i];
        const v = smooth(Ti - 7, Ti - 0.2, t) * (1 - smooth(Ti + 0.2, Ti + 3, t));
        if (v > prep) prep = v;
      }
      this.prep = prep;

      // Encuentros
      while (this.next < ENCOUNTERS && t >= tl.times[this.next]) {
        this.spawn(this.next);
        this.next++;
      }

      // Limpieza de corazones que ya se desvanecieron
      const E = this.emitters;
      let w = 0;
      for (let i = 0; i < E.length; i++) {
        if (t - E[i].t0 < E[i].end) E[w++] = E[i];
      }
      E.length = w;

      this.updateAmbient();
      this.updateMessage();
    }

    updateAmbient() {
      const t = this.t;
      const T6 = this.timeline.final;
      const d = this.dom;
      let pulse = 0;
      if (this.next > 0 && this.next <= ENCOUNTERS - 1) {
        const age = t - this.timeline.times[this.next - 1];
        pulse = 0.22 * Math.exp(-age / 1.6);
      }
      const calm = this.reduced ? 0.4 : 1;
      const blue = 0.82 + 0.1 * Math.sin(t * 0.11) * calm + 0.1 * this.wPrep;
      const pink =
        0.42 + 0.14 * Math.sin(t * 0.08 + 1) * calm + pulse + 0.22 * this.wPrep;
      const fin = 0.35 * this.wPrep + 0.65 * smooth(T6, T6 + 10, t);
      this.setOpacity(d.ambBlue, blue);
      this.setOpacity(d.ambPink, pink);
      this.setOpacity(d.ambFinal, fin * 0.95);
    }

    setOpacity(el, v) {
      const prev = this.ambientCache.get(el);
      if (prev === undefined || Math.abs(prev - v) > 0.004) {
        el.style.opacity = v.toFixed(3);
        this.ambientCache.set(el, v);
      }
    }

    updateMessage() {
      const a = this.t - this.timeline.final;
      const ui = this.ui;
      const d = this.dom;
      if (a >= 4.5 && !ui.on) {
        ui.on = true;
        d.message.classList.add('is-on');
      }
      if (a >= 5.2 && !ui.a) {
        ui.a = true;
        d.msgA.classList.add('show');
      }
      if (a >= 11.5 && !ui.b) {
        ui.b = true;
        d.msgB.classList.add('show');
      }
      if (a >= 22 && !ui.restart) {
        ui.restart = true;
        d.restart.classList.add('visible');
        d.restart.tabIndex = 0;
      }
    }

    /* ----- creación de encuentros ----- */

    spawn(i) {
      const tl = this.timeline;
      const x = tl.meetX[i];
      const y = tl.meetY[i];
      if (i < ENCOUNTERS - 1) this.emitters.push(this.makeNormal(i, x, y));
      else this.finalE = this.makeFinal(x, y);
    }

    hsl(h, s, l) {
      return 'hsl(' + h.toFixed(1) + ',' + s + '%,' + l + '%)';
    }

    makeNormal(i, x, y) {
      const r = this.rand;
      const hue = 330 + (r() - 0.5) * 12;
      const intensity = 0.8 + r() * 0.2 + i * 0.03;
      const count = this.reduced ? 2 : i === 4 ? 3 : r() < 0.5 ? 2 : 3;
      const grow = 1 + 0.06 * i;
      const tones = [
        [96, 78, 100, 100],
        [84, 64, 100, 92],
        [72, 56, 92, 86]
      ];
      const rings = [];
      let end = 0;
      for (let k = 0; k < count; k++) {
        const delay = k * (0.22 + r() * 0.12);
        const dur = (4.2 + r() * 1.6) * (1 + 0.12 * k) * (this.reduced ? 1.15 : 1);
        const tone = tones[k];
        rings.push({
          delay,
          dur,
          s0: 0.035 + 0.014 * k + r() * 0.008,
          s1: (0.22 + 0.07 * k + r() * 0.04) * grow,
          lw: 1.5 - 0.25 * k,
          alpha: intensity * (0.92 - 0.17 * k),
          top: this.hsl(hue, tone[3], tone[0]),
          bot: this.hsl(hue, tone[2], tone[1])
        });
        end = Math.max(end, delay + dur);
      }
      return {
        x, y,
        t0: this.timeline.times[i],
        rings,
        end: end + 0.4,
        flash: 0.8 + r() * 0.2 + i * 0.04,
        flashR: 0.07 + r() * 0.02
      };
    }

    makeFinal(x, y) {
      const r = this.rand;
      const count = this.reduced ? 5 : 8;
      const rings = [];
      for (let k = 0; k < count; k++) {
        rings.push({
          delay: k * 0.5,
          dur: 8 + k * 0.9 + r() * 0.8,
          s0: 0.25 + 0.04 * k,
          s1: 1.05 + 0.3 * k,
          lw: 2.0 - 0.1 * k,
          alpha: 0.82 - 0.06 * k,
          top: k % 3 === 1 ? '#ffffff' : k % 3 === 2 ? '#ffb3d6' : '#ffe6f1',
          bot: k % 2 === 0 ? '#ff65aa' : '#f04491'
        });
      }
      return { x, y, t0: this.timeline.final, rings };
    }

    /* ----- dibujo ----- */

    draw() {
      const L = this.layout;
      const c = this.ctx;
      c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
      c.clearRect(0, 0, L.W, L.H);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';

      this.drawPlane();
      this.drawHint();
      this.drawCurves();
      this.drawHearts();
      this.drawHeads();
      this.drawLabels();

      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    }

    /* --- cuadrícula y ejes --- */

    drawPlane() {
      const L = this.layout;
      const c = this.ctx;
      const t = this.t;
      const maxDim = Math.max(L.W, L.H);
      const intro = t < 3.4;
      const reveal = easeOutCubic(clamp((t - 0.15) / 3.0, 0, 1)) * maxDim * 1.6;
      const feather = maxDim * 0.35;
      const ambientShimmer = 0.9 + 0.1 * Math.sin(t * 0.7) * (this.reduced ? 0.4 : 1);
      const gridMul = 1 - 0.28 * this.wPrep - 0.22 * this.post;
      const base = smooth(0.05, 1.2, t) * gridMul * ambientShimmer;
      this.gridBase = base;

      const originX = this.sxp(0);
      const wDev = Math.max(1, Math.round(1 * L.dpr));
      this.snapOff = wDev % 2 ? 0.5 : 0;

      c.lineCap = 'butt';
      this.gridPass(false, intro, reveal, feather, base, originX);
      this.gridPass(true, intro, reveal, feather, base, originX);
      this.drawAxes(intro, reveal, base, originX);
      this.drawTickLabels(intro, reveal, feather, base, originX);
      this.drawOrigin(originX);
    }

    snap(v) {
      const d = this.layout.dpr;
      return (Math.floor(v * d) + this.snapOff) / d;
    }

    gridPass(major, intro, reveal, feather, base, originX) {
      const L = this.layout;
      const c = this.ctx;
      const W = L.W;
      const H = L.H;
      const minX = L.stepX / 2;
      const minY = L.stepY / 2;

      c.strokeStyle = major ? '#263b70' : '#17264a';
      c.lineWidth = major ? 1 : 0.8;
      const alpha = (major ? 0.85 : 0.75) * base;
      if (!intro) {
        c.globalAlpha = alpha;
        c.beginPath();
      }

      const x0 = this.cam - (W * 0.5) / L.sx;
      const x1 = this.cam + (W * 0.5) / L.sx;
      const i0 = Math.ceil(x0 / minX);
      const i1 = Math.floor(x1 / minX);
      for (let i = i0; i <= i1; i++) {
        if (((i & 1) === 0) !== major) continue;
        const px = this.snap(this.sxp(i * minX));
        if (intro) {
          const a = clamp((reveal - Math.abs(px - originX)) / feather, 0, 1);
          if (a <= 0) continue;
          c.globalAlpha = alpha * a;
          c.beginPath();
          c.moveTo(px, 0);
          c.lineTo(px, H);
          c.stroke();
        } else {
          c.moveTo(px, 0);
          c.lineTo(px, H);
        }
      }

      const v0 = (this.axisY - H) / L.sy;
      const v1 = this.axisY / L.sy;
      const j0 = Math.ceil(v0 / minY);
      const j1 = Math.floor(v1 / minY);
      for (let j = j0; j <= j1; j++) {
        if (((j & 1) === 0) !== major) continue;
        const py = this.snap(this.Y(j * minY));
        if (intro) {
          const a = clamp((reveal - Math.abs(py - this.axisY)) / feather, 0, 1);
          if (a <= 0) continue;
          c.globalAlpha = alpha * a;
          c.beginPath();
          c.moveTo(0, py);
          c.lineTo(W, py);
          c.stroke();
        } else {
          c.moveTo(0, py);
          c.lineTo(W, py);
        }
      }
      if (!intro) c.stroke();
    }

    drawAxes(intro, reveal, base, originX) {
      const L = this.layout;
      const c = this.ctx;
      const W = L.W;
      const H = L.H;
      const a = smooth(0.3, 1.4, this.t) * (0.7 + 0.3 * (base > 0 ? 1 : 0));
      const ay = this.snap(this.axisY);
      const ax = this.snap(originX);
      const hx0 = intro ? clamp(originX - reveal, 0, W) : 0;
      const hx1 = intro ? clamp(originX + reveal, 0, W) : W;

      c.strokeStyle = '#f7f5f2';
      c.lineCap = 'butt';

      // Resplandor suave del eje horizontal
      c.lineWidth = 5;
      c.globalAlpha = a * 0.05;
      c.beginPath();
      c.moveTo(hx0, ay);
      c.lineTo(hx1, ay);
      c.stroke();

      c.lineWidth = 1.3;
      c.globalAlpha = a * 0.78;
      c.beginPath();
      c.moveTo(hx0, ay);
      c.lineTo(hx1, ay);
      if (ax >= -2 && ax <= W + 2) {
        const vy0 = intro ? clamp(this.axisY - reveal, 0, H) : 0;
        const vy1 = intro ? clamp(this.axisY + reveal, 0, H) : H;
        c.moveTo(ax, vy0);
        c.lineTo(ax, vy1);
      }
      // Graduaciones sobre los ejes
      const minX = L.stepX;
      const i0 = Math.ceil((this.cam - (W * 0.5) / L.sx) / minX);
      const i1 = Math.floor((this.cam + (W * 0.5) / L.sx) / minX);
      for (let i = i0; i <= i1; i++) {
        const px = this.snap(this.sxp(i * minX));
        if (px < hx0 || px > hx1) continue;
        c.moveTo(px, ay - 4);
        c.lineTo(px, ay + 4);
      }
      if (ax >= -2 && ax <= W + 2) {
        const v0 = Math.ceil((this.axisY - H) / L.sy / L.stepY);
        const v1 = Math.floor(this.axisY / L.sy / L.stepY);
        for (let j = v0; j <= v1; j++) {
          const py = this.snap(this.Y(j * L.stepY));
          c.moveTo(ax - 4, py);
          c.lineTo(ax + 4, py);
        }
      }
      c.stroke();
    }

    drawTickLabels(intro, reveal, feather, base, originX) {
      const L = this.layout;
      const c = this.ctx;
      const W = L.W;
      const H = L.H;
      const a = smooth(0.6, 1.8, this.t) * base;
      if (a <= 0.01) return;

      c.font = L.tickFont;
      c.fillStyle = 'rgb(150,168,214)';
      c.textBaseline = 'middle';

      const clampY = (y) => clamp(y, L.padT + 12, H - L.padB - 8);

      // Eje X
      c.textAlign = 'center';
      const ly = clampY(this.axisY + 15);
      const i0 = Math.ceil((this.cam - (W * 0.5) / L.sx) / L.stepX);
      const i1 = Math.floor((this.cam + (W * 0.5) / L.sx) / L.stepX);
      for (let i = i0; i <= i1; i++) {
        if (i === 0) continue;
        const px = this.sxp(i * L.stepX);
        if (px < L.padL + 10 || px > W - L.padR - 10) continue;
        const k = intro ? clamp((reveal - Math.abs(px - originX)) / feather, 0, 1) : 1;
        c.globalAlpha = a * 0.72 * k;
        c.fillText(formatTick(i * L.stepX), px, ly);
      }

      // Eje Y: las etiquetas viajan con el eje y, cuando éste sale, se quedan al borde
      const axisScreen = this.sxp(0);
      const pinned = L.padL + 10;
      const lx = Math.max(axisScreen + 8, pinned);
      const la = lerp(0.5, 0.78, smooth(-30, 24, axisScreen - L.padL));
      c.textAlign = 'left';
      const j0 = Math.ceil((this.axisY - H) / L.sy / L.stepY);
      const j1 = Math.floor(this.axisY / L.sy / L.stepY);
      for (let j = j0; j <= j1; j++) {
        if (j === 0) continue;
        const py = this.Y(j * L.stepY);
        if (py < L.padT + 8 || py > H - L.padB - 8) continue;
        const k = intro ? clamp((reveal - Math.abs(py - this.axisY)) / feather, 0, 1) : 1;
        c.globalAlpha = a * la * k;
        c.fillText(formatTick(j * L.stepY), lx, py - 1);
      }
      if (axisScreen > 4 && axisScreen < W) {
        c.textAlign = 'right';
        c.globalAlpha = a * 0.78;
        c.fillText('0', axisScreen - 7, clampY(this.axisY + 15));
      }
    }

    drawOrigin(originX) {
      const t = this.t;
      const L = this.layout;
      if (originX < -60 || originX > L.W + 60) return;
      const a = smooth(0.9, 2.1, t);
      if (a <= 0.01) return;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
      const c = this.ctx;
      c.globalCompositeOperation = 'lighter';
      this.glow(this.gWhite, originX, this.axisY, (14 + pulse * 3) * L.sc, 0.7 * a);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = a * 0.95;
      c.fillStyle = '#f7f5f2';
      c.beginPath();
      c.arc(originX, this.axisY, 2.8 * L.sc, 0, TAU);
      c.fill();

      // Onda inicial desde el origen
      const age = t - 1.2;
      if (age > 0 && age < 2.4) {
        const p = age / 2.4;
        c.globalAlpha = (1 - p) * (1 - p) * 0.5;
        c.strokeStyle = '#f7f5f2';
        c.lineWidth = 1;
        c.beginPath();
        c.arc(originX, this.axisY, 6 + easeOutCubic(p) * 46 * L.sc, 0, TAU);
        c.stroke();
      }
    }

    glow(grad, x, y, R, alpha) {
      if (alpha <= 0.003 || R <= 0.5) return;
      const c = this.ctx;
      c.save();
      c.translate(x, y);
      c.scale(R, R);
      c.globalAlpha = alpha > 1 ? 1 : alpha;
      c.fillStyle = grad;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }

    /* --- punto de coincidencia próximo (discreto) --- */

    drawHint() {
      if (this.next >= ENCOUNTERS || this.t < 3) return;
      const L = this.layout;
      const tl = this.timeline;
      const xi = tl.meetX[this.next];
      const d = (xi - this.X) * L.sx;
      const lim = L.W * 0.55;
      if (d <= 0 || d >= lim) return;
      const c = this.ctx;
      const isFinal = this.next === ENCOUNTERS - 1;
      const a = Math.pow(1 - d / lim, 1.6) * (isFinal ? 0.62 : 0.45);
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 2.4);
      const px = this.sxp(xi);
      const py = this.Y(tl.meetY[this.next]);
      c.globalCompositeOperation = 'lighter';
      this.glow(this.gFlash, px, py, (11 + 4 * pulse) * L.sc, a * 0.5);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = a * (0.6 + 0.4 * pulse);
      c.strokeStyle = '#f7f5f2';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(px, py, (4.5 + 1.5 * pulse) * L.sc, 0, TAU);
      c.stroke();
    }

    /* --- curvas: y = sin 10x (blanca), y = sin 11x (rosa) --- */

    drawCurves() {
      const L = this.layout;
      const c = this.ctx;
      const X = this.X;
      if (this.t < INTRO_DELAY || X <= 1e-5) return;

      const xLeft = this.cam - (L.W * 0.5 + 30) / L.sx;
      const xs = Math.max(0, xLeft);
      if (X <= xs) return;
      const steps = Math.max(2, Math.ceil(((X - xs) * L.sx) / 1.6));
      const dx = (X - xs) / steps;
      const calm = this.reduced ? 0.85 : 1;
      const breathe = (0.92 + 0.08 * Math.sin(this.t * 1.7)) * calm;
      const boost = 1 + 0.3 * this.prep + 0.5 * this.wPrep + 0.35 * this.finalGlow();

      c.lineCap = 'round';
      c.lineJoin = 'round';

      for (let k = 0; k < 2; k++) {
        const fn = k === 0 ? g : f; // rosa debajo, blanca encima
        c.beginPath();
        for (let i = 0; i <= steps; i++) {
          const x = i === steps ? X : xs + i * dx;
          const px = this.sxp(x);
          const py = this.Y(fn(x));
          if (i === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.strokeStyle = k === 0 ? this.gradPink : this.gradWhite;

        c.globalCompositeOperation = 'lighter';
        c.lineWidth = L.lw * 5;
        c.globalAlpha = 0.055 * boost * breathe;
        c.stroke();
        c.lineWidth = L.lw * 2.3;
        c.globalAlpha = 0.14 * boost * breathe;
        c.stroke();

        c.globalCompositeOperation = 'source-over';
        c.lineWidth = L.lw;
        c.globalAlpha = 1;
        c.stroke();

        // Un destello suave viaja por la curva hacia su extremo activo
        const span = X - xs;
        if (span * L.sx > 80) {
          const phase = (this.t / (k === 0 ? 7.5 : 6.5) + k * 0.37) % 1;
          const lenX = (120 * L.sc) / L.sx;
          const xc = xs + span * phase;
          const xa = Math.max(xs, xc - lenX);
          const n = 16;
          c.beginPath();
          for (let i = 0; i <= n; i++) {
            const x = lerp(xa, xc, i / n);
            const px = this.sxp(x);
            const py = this.Y(fn(x));
            if (i === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.globalCompositeOperation = 'lighter';
          c.strokeStyle = k === 0 ? '#ff9ccb' : '#ffffff';
          c.lineWidth = L.lw * 1.25;
          c.globalAlpha = Math.sin(Math.PI * phase) * (this.reduced ? 0.12 : 0.3) * breathe;
          c.stroke();
        }
      }
    }

    /** Brillo extra que dejan el encuentro final y su resplandor. */
    finalGlow() {
      return this.wPrep;
    }

    /* --- extremos luminosos --- */

    drawHeads() {
      const L = this.layout;
      const c = this.ctx;
      const t = this.t;
      const a = smooth(INTRO_DELAY - 0.2, INTRO_DELAY + 0.9, t);
      if (a <= 0.01) return;

      const X = this.X;
      const hx = this.sxp(X);
      const yw = this.Y(f(X));
      const yp = this.Y(g(X));
      const calm = this.reduced ? 0.45 : 1;
      const boost = 1 + 0.28 * this.prep + 0.5 * this.wPrep;
      const grow = 1 + 0.3 * this.wPrep;

      const pw = 0.5 + 0.5 * Math.sin(t * 2.7) * calm + (1 - calm) * 0.2;
      const pp = 0.5 + 0.5 * Math.sin(t * 2.3 + 1.9) * calm + (1 - calm) * 0.2;

      c.globalCompositeOperation = 'lighter';
      this.glow(this.gPink, hx, yp, (17 + 7 * pp) * L.sc * grow, a * (0.55 + 0.35 * pp) * boost);
      this.glow(this.gWhite, hx, yw, (17 + 7 * pw) * L.sc * grow, a * (0.55 + 0.35 * pw) * boost);

      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = a;
      c.fillStyle = '#ff7ab6';
      c.beginPath();
      c.arc(hx, yp, 3.5 * L.sc * grow, 0, TAU);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(hx, yw, 3.5 * L.sc * grow, 0, TAU);
      c.fill();

      c.globalAlpha = a * 0.55;
      c.lineWidth = 1;
      c.strokeStyle = '#ffffff';
      c.beginPath();
      c.arc(hx, yw, (6.2 + 1.2 * pw) * L.sc * grow, 0, TAU);
      c.stroke();
      c.strokeStyle = '#ff7ab6';
      c.beginPath();
      c.arc(hx, yp, (6.2 + 1.2 * pp) * L.sc * grow, 0, TAU);
      c.stroke();

      this.headX = hx;
      this.headYW = yw;
      this.headYP = yp;
    }

    /* --- etiquetas matemáticas --- */

    drawLabels() {
      const L = this.layout;
      const c = this.ctx;
      const t = this.t;
      if (t < 2.6 || this.headX === undefined) return;
      const a = smooth(2.6, 4.2, t) * (1 - 0.4 * this.post);

      const upperIsWhite = this.headYW <= this.headYP;
      const tw = upperIsWhite ? this.headYW - 15 : this.headYW + 24;
      const tp = upperIsWhite ? this.headYP + 24 : this.headYP - 15;
      if (this.lblW === null) {
        this.lblW = tw;
        this.lblP = tp;
      }
      const k = 1 - Math.exp(-this.dt * 4);
      this.lblW += (tw - this.lblW) * k;
      this.lblP += (tp - this.lblP) * k;
      if (Math.abs(this.lblW - this.lblP) < 26) {
        const mid = (this.lblW + this.lblP) / 2;
        const dir = this.lblW <= this.lblP ? -1 : 1;
        this.lblW = mid + dir * 13;
        this.lblP = mid - dir * 13;
      }

      const maxLX = L.W - L.padR - Math.max(L.labelW, 40) - 8;
      const lx = Math.max(Math.min(this.headX + 15 * L.sc, maxLX), L.padL + 8);
      const yMin = L.padT + 16;
      const yMax = L.H - L.padB - 10;
      const calm = this.reduced ? 0.3 : 1;

      c.font = L.labelFont;
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
      c.globalCompositeOperation = 'source-over';

      c.shadowBlur = 10;
      c.shadowColor = 'rgba(247,245,242,0.45)';
      c.fillStyle = '#f7f5f2';
      c.globalAlpha = a * (0.82 + 0.14 * Math.sin(t * 1.1) * calm);
      c.fillText(LABEL_TEXT, lx, clamp(this.lblW, yMin, yMax));

      c.shadowColor = 'rgba(255,101,170,0.55)';
      c.fillStyle = '#ff65aa';
      c.globalAlpha = a * (0.82 + 0.14 * Math.sin(t * 1.3 + 1.7) * calm);
      c.fillText(LABEL_TEXT_2, lx, clamp(this.lblP, yMin, yMax));
      c.shadowBlur = 0;
      c.shadowColor = 'rgba(0,0,0,0)';
    }

    /* --- corazones: solo contorno, sin relleno --- */

    ring(cx, cy, size, q, alpha, lw, top, bot) {
      if (alpha <= 0.004 || size < 1 || q <= 0) return;
      if (alpha > 1) alpha = 1;
      const c = this.ctx;
      const h = size * HEART_ASPECT * 0.5;
      const gr = c.createLinearGradient(0, cy - h, 0, cy + h);
      gr.addColorStop(0, top);
      gr.addColorStop(1, bot);

      const full = q >= 0.999;
      let j0 = 0;
      let j1 = HEART_N;
      if (!full) {
        const half = Math.max(1, Math.floor((q * HEART_N) / 2));
        j0 = HEART_N / 2 - half;
        j1 = HEART_N / 2 + half;
      }
      c.beginPath();
      for (let j = j0; j <= j1; j++) {
        const x = cx + HEART_X[j] * size;
        const y = cy - HEART_Y[j] * size;
        if (j === j0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      if (full) c.closePath();

      c.strokeStyle = gr;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.lineWidth = lw * 5;
      c.globalAlpha = alpha * 0.07;
      c.stroke();
      c.lineWidth = lw * 2.4;
      c.globalAlpha = alpha * 0.2;
      c.stroke();
      c.lineWidth = lw;
      c.globalAlpha = alpha;
      c.stroke();
    }

    drawHearts() {
      const c = this.ctx;
      const L = this.layout;
      const E = this.emitters;
      if (E.length === 0 && !this.finalE) return;
      c.globalCompositeOperation = 'lighter';

      const unit = L.m;
      const lwScale = clamp(L.m / 390, 0.9, 1.5);

      for (let n = 0; n < E.length; n++) {
        const e = E[n];
        const age = this.t - e.t0;
        const cx = this.sxp(e.x);
        const cy = this.Y(e.y);

        // Destello en el punto exacto de intersección
        if (age < 1.2) {
          const fa = Math.pow(1 - age / 1.2, 2) * e.flash;
          this.glow(this.gFlash, cx, cy, unit * e.flashR * (1 + age * 1.4), fa * 0.8);
        }

        for (let k = 0; k < e.rings.length; k++) {
          const r = e.rings[k];
          const p = (age - r.delay) / r.dur;
          if (p <= 0 || p >= 1) continue;
          const size = unit * lerp(r.s0, r.s1, 1 - Math.pow(1 - p, 2.2));
          const q = easeOutCubic(clamp(p / 0.2, 0, 1));
          const alpha = r.alpha * smooth(0, 0.1, p) * (1 - smooth(0.26, 1, p));
          this.ring(cx, cy, size, q, alpha, r.lw * lwScale, r.top, r.bot);
        }
      }

      if (this.finalE) this.drawFinal(this.finalE, unit, lwScale);
      c.globalCompositeOperation = 'source-over';
    }

    drawFinal(e, unit, lwScale) {
      const L = this.layout;
      const c = this.ctx;
      const a = this.t - e.t0;
      if (a < 0) return;
      const cx = this.sxp(e.x);
      const cy = this.Y(e.y);
      const main = L.mainW;
      const maxDim = Math.max(L.W, L.H);

      // Destello blanco y rosa, unión de los dos puntos luminosos
      const ramp = a < 0.15 ? a / 0.15 : 1;
      const decay = Math.exp(-Math.max(0, a - 0.15) * 1.1);
      this.glow(
        this.gFlash, cx, cy,
        unit * (0.5 + 2.4 * easeOutCubic(clamp(a / 2.6, 0, 1))),
        0.55 * ramp * decay
      );
      this.glow(this.gFlash, cx, cy, unit * 0.2 * (1 + a), Math.exp(-a * 2.1) * ramp);

      if (a < 3) {
        const fw = maxDim * 0.9 * easeOutCubic(clamp(a / 1.4, 0, 1));
        c.save();
        c.translate(cx, cy);
        c.scale(fw, 1);
        c.globalAlpha = 0.8 * ramp * Math.exp(-a * 1.5);
        c.fillStyle = this.gFlare;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }

      // Latido lento (doble pulso suave)
      const beatBlend = smooth(4, 9, a);
      const ph = (a / 4.4) % 1;
      const beat =
        beatBlend *
        (Math.exp(-Math.pow((ph - 0.12) / 0.07, 2)) +
          0.55 * Math.exp(-Math.pow((ph - 0.33) / 0.08, 2)));
      const calm = this.reduced ? 0.5 : 1;

      // Resplandor tras el corazón principal
      this.glow(
        this.gSoft, cx, cy,
        main * (0.85 + 0.06 * beat * calm),
        smooth(0.5, 4, a) * (0.55 + 0.25 * beat * calm)
      );

      // Ondas iniciales: contornos concéntricos
      for (let k = 0; k < e.rings.length; k++) {
        const r = e.rings[k];
        const p = (a - r.delay) / r.dur;
        if (p <= 0 || p >= 1) continue;
        const size = main * lerp(r.s0, r.s1, 1 - Math.pow(1 - p, 2.4));
        const q = easeOutCubic(clamp(p / 0.16, 0, 1));
        const alpha = r.alpha * smooth(0, 0.08, p) * (1 - smooth(0.2, 1, p));
        this.ring(cx, cy, size, q, alpha, r.lw * lwScale * 1.1, r.top, r.bot);
      }

      // Ondas lentas que continúan indefinidamente
      const period = this.reduced ? 6.2 : 4.4;
      const life = this.reduced ? 15 : 13;
      const start = 9;
      if (a > start) {
        const u = (a - start) / period;
        const nHi = Math.floor(u);
        const nLo = Math.max(0, nHi - Math.ceil(life / period));
        for (let n = nLo; n <= nHi; n++) {
          const p = (a - start - n * period) / life;
          if (p <= 0 || p >= 1) continue;
          const size = main * (1.0 + 0.95 * easeOutCubic(p));
          const alpha = 0.42 * smooth(0, 0.12, p) * (1 - smooth(0.12, 1, p));
          const pinkish = n % 2 === 0;
          this.ring(
            cx, cy, size, 1, alpha, 1.3 * lwScale,
            pinkish ? '#ffd0e6' : '#ffffff',
            pinkish ? '#f04491' : '#ff65aa'
          );
        }
      }

      // Corazón principal (tres contornos, con pulso)
      for (let k = 0; k < FINAL_LAYERS.length; k++) {
        const ly = FINAL_LAYERS[k];
        const ap = a - ly.delay;
        if (ap <= 0) continue;
        const form = clamp(ap / 6, 0, 1);
        const pulse = 1 + 0.032 * beat * calm * (k === 0 ? 1 : 1.3);
        const size = main * ly.s * (0.15 + 0.85 * easeOutCubic(form)) * pulse;
        const q = easeOutCubic(clamp(ap / 3.2, 0, 1));
        const alpha = ly.alpha * smooth(0, 2, ap) * (0.9 + 0.1 * Math.min(1, beat) * calm);
        this.ring(cx, cy, size, q, alpha, ly.lw * lwScale, ly.top, ly.bot);
      }
    }
  }

  /* ---------------------------------------------------------
     Arranque
     --------------------------------------------------------- */

  function start() {
    const $ = (id) => document.getElementById(id);
    const stage = $('stage');
    const dom = {
      stage,
      canvas: $('plane'),
      message: $('message'),
      msgA: $('msgA'),
      msgB: $('msgB'),
      restart: $('restart'),
      probe: $('safeProbe'),
      ambBlue: stage.querySelector('.ambient--blue'),
      ambPink: stage.querySelector('.ambient--pink'),
      ambFinal: stage.querySelector('.ambient--final')
    };

    new MusicController($('music'), $('song'), $('toast'));
    new Experience(dom);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
