export interface BagItem { id: number; quantity: number }
export interface RunwayActions {
  add(items: BagItem[]): Promise<void>;
  authorize(): Promise<boolean>;
  accountId: string | null;
}
export type RunwayElement = HTMLElement & { configureActions(actions: RunwayActions): void };
interface Variant { id: number; a: boolean; o: string[] }
type Card = HTMLElement & { _pk?: Picker };
type Picker = HTMLElement & { _card?: Card; _variants?: Variant[] };
interface BodyState {
  el: HTMLElement; hit: HTMLElement | null; a: number; look: number;
  x: number; v: number; g: number; prev: number; trip: boolean; from: number; blur: number; w: number;
}
interface CursorState { x: number; y: number; tx: number; ty: number; raf: number }
interface DragState {
  x: number; y: number; t: number; id: number; dx?: number;
  samples: Array<{ x: number; time: number }>;
}

function decodeRunwayImage(image: HTMLImageElement) {
  const reveal = () => image.decode().then(() => image.classList.add('is-decoded'))
    .catch(() => { if (image.naturalWidth) image.classList.add('is-decoded'); });
  if (image.complete && image.naturalWidth) reveal();
  else image.addEventListener('load', reveal, { once: true });
}

export function registerRunway() {
  if (customElements.get('runway-section')) return;

  // walk physics: [spring stiffness, follow delay per place in line (s)] — critically damped, never overshoots
  const FEEL: Record<string, [number, number]> = { soft: [400, 0.012], balanced: [900, 0.008], snappy: [1600, 0.004] };
  const ZOOM_DURATION = 240; // Matches the popup transform transition in runway.css.
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;

  /*  Three ways to present the looks
      ring    (desktop) — the queue stands on a slowly turning 3D ring, always facing camera;
                          sides softly blurred, the back more. The active look morphs in place.
      cinema  (desktop) — an edge-to-edge line, smallest left → tallest right. The line steps
                          right, the departing body ghosts back to the far end, the active
                          look morphs in place.
      scroll  (mobile)  — the section pins while the page scrolls; scrolling walks the line
                          one look per stop and scrubs the morph of the active look.          */

  class RunwaySection extends HTMLElement {
    private actions!: RunwayActions;
    private authorizing = false;
    private _ready!: boolean;
    private _bound!: boolean;
    private reduce!: boolean;
    private mobile!: boolean;
    private blurOn!: boolean;
    private motionBlur!: boolean;
    private still!: boolean;
    private playing!: boolean;
    private dragging!: boolean;
    private engaged!: boolean;
    private panelHover!: boolean;
    private visible!: boolean;
    private morph!: boolean;
    private suppress!: boolean;
    private zoomed!: boolean;
    private stage!: HTMLElement;
    private actorLayer!: HTMLElement;
    private piecesEl!: HTMLElement;
    private liveEl!: HTMLElement;
    private lb!: HTMLElement;
    private lbStage!: HTMLElement;
    private front!: HTMLElement;
    private _host!: HTMLElement | null;
    private lbModel!: HTMLElement | null;
    private heroes!: HTMLElement[];
    private base!: HTMLElement[];
    private panels!: HTMLElement[];
    private ticks!: HTMLElement[];
    private n!: number;
    private N!: number;
    private W!: number;
    private H!: number;
    private K!: number;
    private C!: number;
    private lag!: number;
    private speed!: number;
    private index!: number;
    private target!: number;
    private cur!: number;
    private vel!: number;
    private _vw!: number;
    private _vh!: number;
    private fs!: number;
    private unit!: number;
    private modelH!: number;
    private hx!: number;
    private hy!: number;
    private R!: number;
    private P!: number;
    private floor!: number;
    private horizon!: number;
    private cx!: number;
    private frameH!: number;
    private stick!: number;
    private stepPx!: number;
    private last!: number;
    private autoTimer!: number;
    private snapT!: number;
    private _zoomT!: number;
    private mode!: string;
    private io!: IntersectionObserver;
    private revealIO!: IntersectionObserver;
    private ro!: ResizeObserver;
    private _onResize!: () => void;
    private _onVis!: () => void;
    private raf!: number;
    private sim!: BodyState[];
    private drag!: DragState | null;
    private _cursor!: CursorState;
    private Cl!: { ax: number; ay: number; sx: number; sy: number; sr: number; ex: number; d: number };
    private L!: { ax: number; ay: number; g1: number; r: number; s0: number; sr: number; rise: number };

    configureActions(actions: RunwayActions) {
      if (this.actions?.accountId !== actions.accountId) {
        this.querySelectorAll<HTMLElement>('.is-added').forEach(card => {
          card.classList.remove('is-added', 'is-loading');
          const button = card.querySelector<HTMLElement>('[data-rw-add]');
          button?.setAttribute('aria-label', 'Add to bag: ' + card.dataset.title);
        });
        this.panels.forEach(panel => panel.classList.remove('is-complete'));
      }
      this.actions = actions;
    }

    connectedCallback() {
      if (this._ready) return;
      this._ready = true;
      this.querySelectorAll<HTMLElement>('[data-rw-clone]').forEach((x) => x.remove());   // re-attached in the editor
      this.stage = this.querySelector<HTMLElement>('[data-rw-stage]')!;
      this.actorLayer = this.querySelector<HTMLElement>('[data-rw-actors]')!;
      this.heroes = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-hero]'));
      this.base = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-model]'));
      this.n = this.heroes.length;
      if (!this.n || !this.stage) return;

      this.panels = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-panel]'));
      this.ticks = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-tick]'));
      this.piecesEl = this.querySelector<HTMLElement>('[data-rw-pieces]')!;
      this.liveEl = this.querySelector<HTMLElement>('[data-rw-live]')!;
      this.reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Skip the staged entrance when reduced motion is requested.
      this.classList.add('rw--js');
      if (this.reduce) this.classList.add('is-revealed');
      this.lb = this.querySelector<HTMLElement>('[data-rw-lb]')!;
      this.lbStage = this.querySelector<HTMLElement>('[data-rw-lb-stage]')!;

      const f = FEEL[this.dataset.feel ?? 'balanced'] || FEEL.balanced;
      this.K = f[0];
      this.C = 2 * Math.sqrt(f[0]);   // critical damping: arrives smoothly, no bounce
      this.lag = f[1];
      this.blurOn = this.dataset.blur === 'true';
      this.motionBlur = this.dataset.mblur === 'true';
      this.speed = parseInt(this.dataset.speed || '5000', 10);

      // bodies for the queue: originals + clones so the ring / line never runs out
      this.N = this.n * Math.ceil(8 / this.n);
      const els = [];
      for (let a = 0; a < this.N; a++) {
        let el = this.base[a % this.n];
        if (a >= this.n) {
          el = el.cloneNode(true) as HTMLElement;
          el.setAttribute('data-rw-clone', '');
          el.querySelectorAll<HTMLImageElement>('img').forEach((x) => x.setAttribute('loading', 'lazy'));
          this.actorLayer.appendChild(el);
        }
        els.push(el);
      }
      this.index = 0;
      this.target = 0;      // where the line is heading (continuous for drag / scroll)
      this.cur = 0;         // where the ring / scroll line is now
      this.vel = 0;
      const start = this.reduce ? 0 : 1.15;   // first view: the line walks in
      this.sim = els.map((el, a) => ({
        el, a, look: a % this.n, hit: el.querySelector<HTMLElement>('[data-rw-go]'),
        x: a + start, v: 0, g: a + start, prev: a, trip: false, from: 0, blur: -1, w: 0
      }));
      this.cur = -start;

      this.step = this.step.bind(this);
      this.onScroll = this.onScroll.bind(this);
      this.querySelectorAll<HTMLImageElement>('img[data-model-image]').forEach(decodeRunwayImage);
      this.measure();
      this.bind();
      this.setIndex(0, { silent: true });
      this.initPickers();
      this.heroes.forEach((h, i) => this.findFeet(h, i));

      this.io = new IntersectionObserver((entries) => {
        this.visible = entries[0].isIntersecting;
        if (this.visible) this.kick();
      }, { threshold: 0 });
      this.io.observe(this);

      // the intro plays once, when a good part of the section is on screen
      if (!this.classList.contains('is-revealed')) {
        this.revealIO = new IntersectionObserver((entries) => {
          if (!entries[0].isIntersecting) return;
          this.revealIO.disconnect();
          requestAnimationFrame(() => requestAnimationFrame(() => this.classList.add('is-revealed')));
        }, { threshold: 0, rootMargin: '0px 0px -22% 0px' });
        this.revealIO.observe(this);
      }

      if (this.dataset.autoplay === 'true' && !this.reduce && this.mode !== 'scroll') this.play(true);
    }

    disconnectedCallback() {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      clearTimeout(this.autoTimer);
      clearTimeout(this.snapT);
      this.ro && this.ro.disconnect();
      this.io && this.io.disconnect();
      this.revealIO && this.revealIO.disconnect();
      if (this._cursor) { cancelAnimationFrame(this._cursor.raf); this._cursor.raf = 0; }
      clearTimeout(this._zoomT);
      if (this._host) { this._host.querySelectorAll<Picker>('[data-rw-picker]').forEach((pk) => { pk.hidden = true; this.dock(pk); }); this._host.remove(); this._host = null; }
      window.removeEventListener('scroll', this.onScroll);
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('visibilitychange', this._onVis);
      this._ready = false;
    }

    /* Cut-outs often carry transparent space under the feet: measure it once so every
       model stands exactly on the floor and the contact shadow sits at the soles. */
    findFeet(hero: HTMLElement, look: number) {
      const url = hero.dataset.probe;
      if (!url) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = 48, h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          const d = ctx.getImageData(0, 0, w, h).data;
          let last = -1;
          for (let y = h - 1; y >= 0 && last < 0; y--) {
            for (let x = 0; x < w; x++) { if (d[(y * w + x) * 4 + 3] > 40) { last = y; break; } }
          }
          if (last < 0) return;
          const foot = clamp((h - 1 - last) / h, 0, 0.4).toFixed(4);
          hero.style.setProperty('--rw-foot', foot);
          this.sim.forEach((s) => { if (s.look === look) s.el.style.setProperty('--rw-foot', foot); });
        } catch (_) { /* cross-origin image: keep it as uploaded */ }
      };
      img.src = url;
    }

    /* ---------------- layout ---------------- */
    measure() {
      const mobile = window.matchMedia('(max-width: 749px)').matches;
      const wasScroll = this.mode === 'scroll';
      const style = mobile ? (this.dataset.mstyle || 'line') : this.dataset.style;
      this.mode = style === 'line' || style === 'cinema' ? 'cinema' : (style === 'classic' ? 'classic' : 'ring');
      this.mobile = mobile;
      if (!mobile && this._host) { this._host.querySelectorAll<Picker>('[data-rw-picker]').forEach((pk) => this.dock(pk)); this.syncPicking(); }   // desktop shows pickers inline
      this.classList.toggle('rw--scroll', this.mode === 'scroll');
      this.classList.toggle('rw--ring', this.mode === 'ring');
      this.classList.toggle('rw--cinema', this.mode === 'cinema');
      this.classList.toggle('rw--classic', this.mode === 'classic');
      this.morph = this.mode === 'cinema' || this.mode === 'scroll';   // only the line-up morphs
      this.classList.toggle('rw--morph', this.morph);

      if (this.mode === 'scroll') {
        // the section is as tall as the walk; its inner frame pins to the viewport
        const vh = window.innerHeight;
        this.stick = this.stickyTop();
        this.stepPx = Math.max(160, (vh * parseInt(this.dataset.step || '60', 10)) / 100);
        this.style.setProperty('--rw-stick', this.stick + 'px');
        // the pinned frame is exactly one screen tall
        this.frameH = vh - this.stick;
        this.style.setProperty('--rw-frame-h', Math.round(this.frameH) + 'px');
        this.style.height = Math.round(this.frameH + (this.n - 1) * this.stepPx) + 'px';
        if (!wasScroll) { this.cur = this.progress(); this.target = this.cur; }
      } else {
        this.style.height = '';
        if (wasScroll) { this.target = this.cur = Math.round(this.cur); }
        // header + announcement bar + this section fit inside one screen together
        // phones: the URL bar resizes the viewport while scrolling — keep the frame steady
        const vw = window.innerWidth, ih = window.innerHeight;
        if (!(mobile && this._vh && vw === this._vw && Math.abs(ih - this._vh) < 160)) { this._vw = vw; this._vh = ih; }
        const heightMode = (mobile ? this.dataset.mheightMode : this.dataset.heightMode) || 'original';
        const heightValue = Number(mobile ? this.dataset.mheightVh : this.dataset.heightVh) || 100;
        if (heightMode === 'custom') {
          // Only the runway receives the additional room; product sizes are independent.
          this.frameH = this._vh * clamp(heightValue, 50, 120) / 100;
        } else if (heightMode === 'fullscreen') {
          this.frameH = this._vh;
        } else {
          // Preserve the existing layout and header-fit behavior by default.
          this.frameH = Math.max(380, this._vh - (this.dataset.fit === 'true' ? this.headerHeight() : 0));
        }
        this.style.setProperty('--rw-frame-h', Math.round(this.frameH) + 'px');
      }

      const r = this.stage.getBoundingClientRect();
      this.W = r.width;
      this.H = r.height;
      this.fs = this.mode === 'ring' ? 1.08 : 1;   // ring: the active model stands a little taller
      // The models fill the stage left by the chosen frame height and product panel.
      const room = this.mode === 'ring' ? (this.H - 34 - 18) / this.fs
        : this.mode === 'classic' ? this.H - (this.mobile ? 24 : 36) - 18
          : this.H - (this.mobile ? 20 : 30) - 18;
      this.modelH = Math.max(200, Math.round(room));
      this.stage.style.setProperty('--rw-model-h', this.modelH + 'px');

      this.style.setProperty('--rw-fs', String(this.fs));
      if (this.mode === 'classic') {
        this.Cl = this.mobile
          ? { ax: 0.3, ay: 22, sx: 0.32, sy: 22, sr: 0.76, ex: 0.55, d: 4 }
          : { ax: 0.4, ay: 36, sx: 0.125, sy: 58, sr: 0.76, ex: 0.38, d: 5 };
        this.unit = Math.max(90, this.W * this.Cl.sx * 1.6);
        this.hx = this.W * this.Cl.ax; this.hy = this.Cl.ay;
      } else if (this.mode === 'ring') {
        this.cx = this.W * 0.5;
        this.R = this.W * (this.mobile ? 0.72 : 0.62);
        this.P = this.W * (this.mobile ? 1.9 : 1.65);
        this.floor = this.H - 34;                 // front feet (px from top)
        this.horizon = this.H * 0.36;             // perspective origin
        this.unit = Math.max(this.mobile ? 90 : 120, this.W * 0.3);
        this.hx = this.cx; this.hy = 34;
      } else {
        this.L = this.mobile
          ? { ax: 0.74, g1: 0.36, r: 0.95, s0: 0.34, sr: 0.55, ay: 20, rise: 2 }
          : { ax: 0.75, g1: 0.2, r: 0.86, s0: 0.3, sr: 0.6, ay: 30, rise: 3 };
        this.unit = Math.max(80, this.W * this.L.g1);
        this.hx = this.W * this.L.ax; this.hy = this.L.ay;
      }
      this.stage.style.setProperty('--rw-hx', this.hx.toFixed(1) + 'px');
      this.stage.style.setProperty('--rw-hy', this.hy + 'px');
      this.style.setProperty('--rw-ax', ((this.hx / (this.W || 1)) * 100).toFixed(2) + '%');
      this.sim.forEach((s) => { s.w = s.el.offsetWidth || s.w; s.blur = -1; });
      this.heroes.forEach((h) => { if (this.mode !== 'scroll') { const m = h.firstElementChild as HTMLElement; m.style.opacity = ''; m.style.filter = ''; m.style.transform = ''; } });
      this.renderAll();
      if (this.zoomed) this.layoutZoom();
    }

    // a shopper is working with the products: the look must not change under them
    engage() {
      this.engaged = true;
      if (this.playing) this.play(false);
    }

    /* ---------------- look popup ---------------- */
    // the front model opens on her own, larger, with the piece dots; the product panel stays as it is
    zoom(open: boolean) {
      if (!this.lb || !this.lbStage || open === !!this.zoomed) return;
      const hero = this.front || this.heroes[this.index];
      const src = hero && hero.querySelector<HTMLElement>('.rw__figure');
      if (!src) return;
      clearTimeout(this._zoomT);
      if (open) {
        this.engage();
        this.clearHot();
        const wrap = document.createElement('div');
        wrap.className = 'rw__lb-model';
        const shadow = hero.querySelector<HTMLElement>('.rw__morph > .rw__shadow');
        if (shadow) wrap.appendChild(shadow.cloneNode(true));
        const fig = src.cloneNode(true) as HTMLElement;
        fig.querySelectorAll<HTMLElement>('[data-rw-zoom]').forEach((x) => x.remove());
        fig.querySelectorAll<HTMLElement>('[data-rw-pin]').forEach((p) => { p.tabIndex = 0; p.classList.remove('is-hot'); });
        fig.querySelectorAll<HTMLElement>('[data-rw-pin]').forEach(pin => {
          const leader = document.createElement('span');
          leader.className = 'rw__pin-leader';
          leader.setAttribute('aria-hidden', 'true');
          leader.dataset.targetX = pin.style.left;
          leader.dataset.targetY = pin.style.top;
          fig.append(leader);
        });
        fig.querySelectorAll<HTMLImageElement>('img').forEach((im) => im.setAttribute('loading', 'eager'));
        fig.querySelectorAll<HTMLImageElement>('img[data-model-image]').forEach(decodeRunwayImage);
        wrap.appendChild(fig);
        wrap.style.setProperty('--rw-foot', getComputedStyle(hero).getPropertyValue('--rw-foot').trim() || '0');
        this.lbStage.replaceChildren(wrap);
        this.lbModel = wrap;
        const no = this.index + 1;
        const kicker = this.lb.querySelector<HTMLElement>('[data-rw-lb-kicker]');
        const name = this.lb.querySelector<HTMLElement>('[data-rw-lb-name]');
        if (kicker) kicker.textContent = `${this.lb.dataset.word || ''} ${no < 10 ? '0' : ''}${no}`.trim();
        if (name) name.textContent = hero.dataset.name || '';
        this.zoomed = true;
        this.layoutZoom();
        this.classList.add('rw--zoom');
        this.lb.setAttribute('aria-hidden', 'false');
        this.flip(wrap, src, true);
        const close = this.lb.querySelector<HTMLElement>('[data-rw-zoom-close]');
        close && close.focus({ preventScroll: true });
      } else {
        this.zoomed = false;
        this.clearHot();
        const hadFocus = this.lb.contains(document.activeElement);
        if (this.lbModel) this.flip(this.lbModel, src, false);
        this.classList.remove('rw--zoom');
        this.lb.setAttribute('aria-hidden', 'true');
        this._zoomT = window.setTimeout(() => { if (!this.zoomed) { this.lbStage.replaceChildren(); this.lbModel = null; } }, this.reduce ? 0 : ZOOM_DURATION);
        if (hadFocus) this.stage.focus({ preventScroll: true });
      }
    }

    // the popup model is as tall as the popup allows
    layoutZoom() {
      const wrap = this.lbModel;
      if (!wrap) return;
      const fig = wrap.querySelector<HTMLElement>('.rw__figure')!;
      const ar = parseFloat(fig.style.getPropertyValue('--rw-ar')) || 0.353;
      const r = this.lbStage.getBoundingClientRect();
      const labelGap = this.mobile ? 38 : 72;
      const h = Math.max(160, Math.min(r.height, (r.width - labelGap - 44) / ar));
      const modelWidth = h * ar;
      const labelX = modelWidth + labelGap;
      wrap.style.marginLeft = Math.max(0, (r.width - labelX - 22) * .25) + 'px';
      wrap.style.setProperty('--rw-model-h', Math.round(h) + 'px');
      const pins = fig.querySelectorAll<HTMLElement>('[data-rw-pin]');
      fig.querySelectorAll<HTMLElement>('.rw__pin-leader').forEach((leader, index) => {
        const x = parseFloat(leader.dataset.targetX || '50') / 100 * modelWidth;
        const y = leader.dataset.targetY || '50%';
        leader.style.left = x + 'px';
        leader.style.top = y;
        leader.style.width = Math.max(0, labelX - x - 22) + 'px';
        pins[index].style.left = labelX + 'px';
        pins[index].style.top = y;
      });
      fig.querySelectorAll<HTMLImageElement>('img').forEach((im) => { im.sizes = Math.round(h * ar) + 'px'; });
    }

    // FLIP: the popup model grows out of (and shrinks back into) the model on the runway
    flip(wrap: HTMLElement, src: HTMLElement, opening: boolean) {
      if (this.reduce) return;
      const fig = wrap.querySelector<HTMLElement>('.rw__figure');
      if (!fig) return;
      const a = src.getBoundingClientRect();
      const b = fig.getBoundingClientRect();
      if (!a.height || !b.height) return;
      const at = `translate3d(${(a.left - b.left).toFixed(1)}px,${(a.bottom - b.bottom).toFixed(1)}px,0) scale(${(a.height / b.height).toFixed(4)})`;
      wrap.style.transformOrigin = '0 100%';
      if (opening) {
        wrap.style.transition = 'none';
        wrap.style.transform = at;
        void wrap.offsetWidth;
        wrap.style.transition = '';
        wrap.style.transform = '';
      } else {
        wrap.style.transform = at;
      }
    }

    /* ---------------- variant pickers: inline on desktop, a bottom sheet on phones ----------------
       On phones the open picker is moved into a host at the end of <body>: a theme wrapper with a
       transform (or iOS scrolling) would otherwise trap a fixed sheet inside the section. */
    pickerOf(card: Card | null) { return card && (card._pk || card.querySelector<Picker>('[data-rw-picker]')); }

    sheetHost() {
      if (this._host && this._host.isConnected) return this._host;
      const host = document.createElement('div');
      host.className = 'rw-sheet-host';
      const scrim = document.createElement('button');
      scrim.type = 'button';
      scrim.className = 'rw__pick-scrim';
      scrim.tabIndex = -1;
      scrim.setAttribute('aria-hidden', 'true');
      scrim.setAttribute('data-rw-pick-close', '');
      host.appendChild(scrim);
      host.addEventListener('click', (e) => this.onClick(e));
      host.addEventListener('change', (e) => {
        if ((e.target as Element).matches('[data-rw-option]')) { this.onOptionChange((e.target as Element).closest<Picker>('[data-rw-picker]')); this.engage(); }
      });
      host.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closePickers(); });
      document.body.appendChild(host);
      this._host = host;
      return host;
    }

    // the sheet sits outside the section, so it takes the section's colours and type with it
    themeHost(host: HTMLElement) {
      const cs = getComputedStyle(this);
      ['--rw-panel', '--rw-text', '--rw-muted', '--rw-line', '--rw-accent', '--rw-on-accent', '--rw-btn-bg', '--rw-btn-fg', '--rw-btn-radius',
        '--rw-pill-radius', '--rw-bar-r', '--rw-thumb-radius', '--rw-pt-size', '--rw-price', '--rw-opt', '--rw-ease', '--rw-ease-sheet', '--rw-ease-spring']
        .forEach((v) => host.style.setProperty(v, cs.getPropertyValue(v)));
      host.style.fontFamily = cs.fontFamily;
      host.style.color = cs.color;
    }

    // move a picker back into its product card
    dock(pk: Picker) {
      if (pk && pk._card && pk.parentElement !== pk._card) pk._card.appendChild(pk);
    }

    openPicker(card: Card, open: boolean) {
      const pk = this.pickerOf(card);
      if (!pk) return;
      if (open && this.mobile) {
        this.closePickers(card);   // one sheet at a time
        const host = this.sheetHost();
        this.themeHost(host);
        host.appendChild(pk);
      }
      pk.hidden = !open;
      if (!open) this.dock(pk);
      card.classList.toggle('is-picking', open);
      const btn = card.querySelector<HTMLElement>('[data-rw-add]');
      btn && btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      this.syncPicking();
    }
    closePickers(except?: Card) {
      this.querySelectorAll<Card>('[data-rw-card].is-picking').forEach((c) => { if (c !== except) this.openPicker(c, false); });
      this.syncPicking();
    }
    syncPicking() {
      const host = this._host;
      const on = !!(this.mobile && host && host.querySelector<Picker>('[data-rw-picker]:not([hidden])'));
      this.classList.toggle('rw--picking', on);
      host && host.classList.toggle('is-open', on);
    }

    setStill(on: boolean) {
      if (this.still === on) return;
      this.still = on;
      this.classList.toggle('rw--still', on);
      if (!this.morph) this.renderAll();
    }

    headerHeight() {
      // the theme's header group (announcement bar + header) sits above the section on load
      let h = 0;
      document.querySelectorAll<HTMLElement>('.shopify-section-group-header-group, #shopify-section-header, #shopify-section-announcement-bar').forEach((el) => {
        if (el.contains(this)) return;
        const cs = getComputedStyle(el);
        if (cs.display !== 'none' && cs.position !== 'absolute') h += el.getBoundingClientRect().height;
      });
      return Math.round(h);
    }

    stickyTop() {
      let top = parseInt(this.dataset.offset || '0', 10);
      const hdr = document.querySelector<HTMLElement>('header-component, .header-wrapper, #header-group, .shopify-section-group-header-group');
      if (hdr) {
        const cs = getComputedStyle(hdr.closest('.shopify-section') || hdr);
        if (cs.position === 'sticky' || cs.position === 'fixed') top += Math.round(hdr.getBoundingClientRect().height);
      }
      return top;
    }

    progress() {
      const r = this.getBoundingClientRect();
      return clamp((this.stick - r.top) / this.stepPx, 0, this.n - 1);
    }

    wrapN(v: number) { const N = this.N; return ((v % N) + N) % N; }

    /* ---------------- placement ---------------- */
    put(s: BodyState, x: number, bottom: number, sc: number, o: number, blur: number, z: number) {
      const half = (s.w || 200) * sc * 0.5;
      if (x + half < -4 || x - half > this.W + 4) o = 0;
      const st = s.el.style;
      st.transform = `translate3d(${x.toFixed(2)}px,${(-bottom).toFixed(2)}px,0) translateX(-50%) scale(${sc.toFixed(4)})`;
      st.opacity = o.toFixed(3);
      st.zIndex = String(z);
      st.visibility = o < 0.01 ? 'hidden' : 'visible';
      st.pointerEvents = o < 0.5 ? 'none' : '';
      const bb = Math.round(blur * 10) / 10;
      if (bb !== s.blur) { st.filter = bb > 0.05 ? `blur(${bb}px)` : ''; s.blur = bb; }
    }

    placeRing(s: BodyState) {
      const step = TAU / this.N;
      let phi = ((s.a - this.cur) * step) % TAU;
      if (phi > Math.PI) phi -= TAU;
      if (phi < -Math.PI) phi += TAU;
      const z = this.R * (1 - Math.cos(phi));
      const sl = Math.abs(phi) / step;
      const p = (this.P / (this.P + z)) * (1 + (this.fs - 1) * clamp(1 - sl, 0, 1));
      const x = this.cx + this.R * Math.sin(phi) * (this.P / (this.P + z));
      const feet = this.horizon + (this.floor - this.horizon) * (this.P / (this.P + z));
      let blur = 0;
      if (this.blurOn) blur = sl <= 1 ? 1.8 * sl : Math.min(1.8 + (sl - 1) * 2, 6.5);   // soft beside the front, stronger behind
      // the front place belongs to the morphing hero; the back of the ring fades away
      let o = clamp((Math.cos(phi) + 0.55) / 0.3, 0, 1);
      if (this.still && sl < 0.02) o = 0;   // at rest the identical hero (with pins) takes this place
      this.put(s, x, this.H - feet, p, o, blur, Math.round(p * 1000));
    }

    placeClassic(s: BodyState) {
      const C = this.Cl, N = this.N;
      let k = s.x, e = -1;
      if (s.trip) {
        // the departing model walks out past the camera and rejoins the back (or the reverse)
        const goal = s.prev, fwd = goal > s.from;
        const u = clamp(Math.abs(s.x - s.from) / (Math.abs(goal - s.from) || 1), 0, 1);
        if (fwd) { if (u < 0.5) e = u * 2 * 1.4; else k = goal + (1 - u) * 2; }
        else { if (u < 0.5) k = s.from + u * 2; else e = (1 - u) * 2 * 1.4; }
      } else if (k < 0) e = Math.min(-k, 1.4);
      let x, b, sc, o, blur = 0, z;
      if (e >= 0) {
        x = this.W * (C.ax - C.ex * e); b = C.ay - 22 * e; sc = 1 + 0.14 * e;
        o = Math.max(0, 1 - e * 1.05); if (this.blurOn) blur = 4 * Math.min(e, 1); z = 1100;
      } else {
        x = this.W * (C.ax + C.sx * k); b = C.ay + C.sy * k; sc = Math.pow(C.sr, k);
        o = k <= C.d - 1 ? 1 - 0.13 * k : Math.max(0, (1 - 0.13 * (C.d - 1)) * (C.d - k));
        if (this.blurOn) blur = Math.min(k * 0.9, 3.2);
        if (this.still && Math.abs(k) < 0.02) o = 0;   // the matching hero carries the pins at rest
        z = 1000 - Math.round(k * 10);
      }
      this.put(s, x, b, sc, o, blur, z);
    }

    posLine(k: number) {
      const L = this.L;
      return {
        x: this.W * (L.ax - (L.g1 * (1 - Math.pow(L.r, k))) / (1 - L.r)),
        b: L.ay + L.rise * k,
        s: L.s0 + (1 - L.s0) * Math.pow(L.sr, k)
      };
    }

    placeLine(s: BodyState) {
      const k = clamp(s.x, -1.5, this.N);
      let o, blur = 0, z;
      let p;
      if (k >= 0) {
        p = this.posLine(k);
        o = clamp((k - 0.12) / 0.55, 0, 1);              // hands over to the morphing hero at the front
        if (this.blurOn) blur = Math.min(k * 0.55, 2.2);
        z = 1000 - Math.round(k * 10);
      } else {
        p = this.posLine(0);
        p.x += this.W * 0.3 * -k;
        o = 0; z = 1;
      }
      if (s.trip) {
        // returning to the far end: a ghost passing behind the others
        const dist = Math.abs(s.g - s.x), done = Math.abs(s.x - s.from);
        const ghost = clamp(Math.min(dist, done) / 0.55, 0, 1);
        o = o * (1 - 0.78 * ghost);
        blur += 3 * ghost;
        z = 5;
      }
      if (this.motionBlur && !this.mobile) blur += Math.min(Math.abs(s.v) * 0.45, 2);
      this.put(s, p.x, p.b, p.s, o, blur, z);
    }

    placeHeroes() {
      if (this.mode !== 'scroll') return;
      // scrubbed morph: each look's weight follows the scroll position
      this.heroes.forEach((h, i) => {
        const w = clamp(1 - Math.abs(this.cur - i), 0, 1);
        const m = h.firstElementChild as HTMLElement;
        m.style.opacity = w.toFixed(3);
        m.style.filter = w > 0.995 ? 'none' : `blur(${((1 - w) * 14).toFixed(2)}px) brightness(${(1 + (1 - w) * 0.25).toFixed(3)})`;
        m.style.transform = `scale(${(0.97 + 0.03 * w).toFixed(4)})`;
        m.style.visibility = w < 0.01 ? 'hidden' : 'visible';
      });
    }

    renderAll() {
      if (this.mode === 'ring') this.sim.forEach((s) => this.placeRing(s));
      else if (this.mode === 'scroll') {
        this.sim.forEach((s) => {
          if (s.a >= this.n) { this.put(s, -9999, 0, 1, 0, 0, 0); return; }
          s.x = s.a - this.cur; s.v = this.vel; s.trip = false;
          this.placeLine(s);
        });
        this.placeHeroes();
      } else if (this.mode === 'classic') this.sim.forEach((s) => this.placeClassic(s));
      else this.sim.forEach((s) => this.placeLine(s));
    }

    kick() {
      if (this.raf || !this.visible) return;
      this.last = 0;
      this.raf = requestAnimationFrame(this.step);
    }

    step(t: number) {
      const dt = this.last ? Math.min(0.034, (t - this.last) / 1000) : 1 / 60;
      this.last = t;
      let busy = false;
      let frontReady = true;
      const K = this.K, C = this.C, sub = 3, h = dt / sub;
      // Stop once the remaining movement is below a pixel at the current stage size.
      const positionTolerance = 0.75 / Math.max(this.W, this.modelH, 1);
      const velocityTolerance = positionTolerance * 60;

      if (this.mode === 'ring' || this.mode === 'scroll') {
        // one spring drives the whole ring / scroll line
        if (this.reduce) { this.cur = this.target; this.vel = 0; }
        else {
          const k2 = this.mode === 'scroll' ? K * 2.2 : K, c2 = 2 * Math.sqrt(k2);
          for (let j = 0; j < sub; j++) {
            const acc = -k2 * (this.cur - this.target) - c2 * this.vel;
            this.vel += acc * h;
            this.cur += this.vel * h;
          }
        }
        if (Math.abs(this.cur - this.target) > positionTolerance || Math.abs(this.vel) > velocityTolerance) busy = true;
        else { this.cur = this.target; this.vel = 0; }
        frontReady = !busy;
        this.renderAll();
      } else {
        const N = this.N;
        for (const s of this.sim) {
          const goal = this.wrapN(s.a - this.target);
          if (Math.abs(goal - s.prev) > N / 2) { s.trip = true; s.from = s.x; }
          s.prev = goal;
          if (this.reduce) { s.x = s.g = goal; s.v = 0; s.trip = false; this.mode === 'classic' ? this.placeClassic(s) : this.placeLine(s); continue; }
          const tau = this.dragging ? 0.016 : s.trip ? 0.04 : 0.016 + this.lag * Math.min(goal, 4);
          s.g += (goal - s.g) * (1 - Math.exp(-dt / tau));
          for (let j = 0; j < sub; j++) {
            const acc = -K * (s.x - s.g) - C * s.v;
            s.v += acc * h;
            s.x += s.v * h;
          }
          if (s.trip && Math.abs(s.x - goal) < 0.02) s.trip = false;
          const unsettled = Math.abs(s.x - goal) > positionTolerance || Math.abs(s.v) > velocityTolerance || Math.abs(s.g - goal) > positionTolerance;
          if (unsettled) busy = true;
          else { s.x = s.g = goal; s.v = 0; s.trip = false; }
          if (goal === 0 && unsettled) frontReady = false;
          this.mode === 'classic' ? this.placeClassic(s) : this.placeLine(s);
        }
      }
      const moving = busy || this.dragging;
      // Background models may finish following without delaying the active hero.
      this.setStill(frontReady && !this.dragging);
      if (moving && this.visible && !document.hidden) this.raf = requestAnimationFrame(this.step);
      else { this.raf = 0; if (!moving) this.setStill(true); }
    }

    /* ---------------- scroll mode ---------------- */
    onScroll() {
      if (this.mode !== 'scroll') return;
      const p = this.progress();
      this.target = p;
      const i = clamp(Math.round(p), 0, this.n - 1);
      if (i !== this.index) this.setIndex(i);
      this.kick();
      clearTimeout(this.snapT);
      if (this.dataset.snap === 'true') {
        this.snapT = window.setTimeout(() => {
          const r = this.getBoundingClientRect();
          if (r.top > this.stick + 2 || r.bottom < window.innerHeight - 2) return;  // only while pinned
          const q = this.progress();
          const d = (Math.round(q) - q) * this.stepPx;
          if (Math.abs(d) > 3) window.scrollBy({ top: d, behavior: 'smooth' });
        }, 160);
      }
    }

    scrollToLook(i: number) {
      const r = this.getBoundingClientRect();
      const top = window.scrollY + r.top - this.stick + clamp(i, 0, this.n - 1) * this.stepPx;
      window.scrollTo({ top: Math.round(top), behavior: this.reduce ? 'auto' : 'smooth' });
    }

    /* ---------------- state ---------------- */
    mod(i: number) { const n = this.n; return ((i % n) + n) % n; }
    moveTo(T: number) {
      if (this.mode === 'scroll') return this.scrollToLook(this.mod(Math.round(T)));
      this.target = T;
      this.setStill(false);
      this.setIndex(this.mod(Math.round(T)));
    }
    go(i: number) {
      if (this.mode === 'scroll') return this.scrollToLook(i);
      let d = this.mod(i - this.index);   // shortest way round the loop
      if (d > this.n / 2) d -= this.n;
      this.moveTo(Math.round(this.target) + d);
    }
    next() {
      if (this.mode === 'scroll') return this.scrollToLook(this.index + 1);
      this.moveTo(Math.round(this.target) + 1);
    }
    prev() {
      if (this.mode === 'scroll') return this.scrollToLook(this.index - 1);
      this.moveTo(Math.round(this.target) - 1);
    }

    rankOf(s: BodyState) {
      if (this.mode === 'ring') {
        let k = this.wrapN(s.a - Math.round(this.target));
        if (k > this.N / 2) k -= this.N;
        return k;
      }
      return this.wrapN(s.a - Math.round(this.target));
    }

    // restart a one-shot CSS animation keyed on a class
    replay(el: HTMLElement, cls: string) {
      if (!el) return;
      el.classList.add(cls);
      el.getAnimations({ subtree: true }).forEach((animation) => {
        const target = (animation.effect as KeyframeEffect | null)?.target;
        if (animation instanceof CSSAnimation && (target === el || target instanceof Element && target.parentElement === el)) animation.currentTime = 0;
      });
    }

    setIndex(i: number, opts: { silent?: boolean } = {}) {
      const changed = i !== this.index || opts.silent;
      const was = this.index;
      this.index = i;
      this.kick();
      // queue bodies near the front stay reachable from the keyboard
      this.sim.forEach((s) => {
        const k = this.rankOf(s);
        const near = k !== 0 && Math.abs(k) <= (this.mode === 'ring' ? 2 : 3) && this.mode !== 'scroll';
        if (s.hit) { s.hit.tabIndex = near ? 0 : -1; s.hit.setAttribute('aria-hidden', near ? 'false' : 'true'); }
        if (near) s.el.removeAttribute('aria-hidden'); else s.el.setAttribute('aria-hidden', 'true');
      });
      if (!changed) return;
      if (this.zoomed && !opts.silent) this.zoom(false);
      if (this.mobile && !opts.silent) this.closePickers();
      this.style.setProperty('--rw-progress', ((i + 1) / this.n).toFixed(3));

      // morph: the old look dissolves, the new one resolves in the same place
      this.heroes.forEach((h, j) => {
        h.classList.toggle('is-on', j === i);
        h.classList.toggle('was', j === was && j !== i && !opts.silent);
        h.setAttribute('aria-hidden', j === i ? 'false' : 'true');
        const z = h.querySelector<HTMLElement>('[data-rw-zoom]');
        if (z) z.tabIndex = j === i ? 0 : -1;
        if (!this.lb) h.querySelectorAll<HTMLElement>('[data-rw-pin]').forEach((p) => { p.tabIndex = j === i ? 0 : -1; });
      });
      this.front = this.heroes[i];
      if (!opts.silent && !this.reduce) this.replay(this.stage, 'is-sweep');

      if (this.liveEl && !opts.silent) this.liveEl.textContent = this.heroes[i].dataset.label || '';
      this.ticks.forEach((t, j) => {
        t.setAttribute('aria-current', j === i ? 'true' : 'false');
        t.classList.toggle('is-past', j < i);
      });
      this.panels.forEach((p, j) => {
        const on = j === i;
        p.hidden = !on;
        p.classList.toggle('is-in', on && !opts.silent);
      });
      const active = this.panels[i];
      if (this.piecesEl && active) {
        const tpl = active.querySelector<HTMLElement>('[data-rw-pieces-text]');
        this.piecesEl.textContent = tpl ? tpl.textContent?.trim() || '' : '';
        if (!opts.silent) this.replay(this.piecesEl, 'is-swap');
      }
      this.clearHot();
      this.restartAutoBar();
    }

    /* ---------------- pin <-> product ---------------- */
    hot(n: string, scroll: boolean) {
      this.clearHot();
      const m = this.zoomed ? this.lb : this.front;
      const panel = this.panels[this.index];
      if (!panel) return;
      const pin = m && m.querySelector<HTMLElement>(`[data-rw-pin="${n}"]`);
      const card = panel.querySelector<Card>(`[data-rw-card="${n}"]`);
      pin && pin.classList.add('is-hot');
      if (card) {
        card.classList.add('is-hot');
        if (scroll) this.reveal(card);
      }
    }
    reveal(card: Card) {
      const list = card.parentElement!;
      const behavior = this.reduce ? 'auto' : 'smooth';
      if (list.scrollWidth > list.clientWidth + 2) {
        const lr = list.getBoundingClientRect(), cr = card.getBoundingClientRect();
        list.scrollTo({ left: list.scrollLeft + (cr.left - lr.left) - 20, behavior });
      } else if (list.scrollHeight > list.clientHeight + 2 && getComputedStyle(list).overflowY !== 'visible') {
        list.scrollTo({ top: card.offsetTop - list.offsetTop - 12, behavior });
      } else if (this.mode !== 'scroll') {
        const r = card.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight - 140) window.scrollBy({ top: r.top - window.innerHeight * 0.3, behavior });
      }
    }
    clearHot() { this.querySelectorAll<HTMLElement>('.is-hot').forEach((el) => el.classList.remove('is-hot')); }

    /* ---------------- autoplay ---------------- */
    play(on: boolean) {
      if (this.mode === 'scroll') on = false;
      this.playing = on;
      this.classList.toggle('is-playing', on);
      const btn = this.querySelector<HTMLElement>('[data-rw-auto]');
      if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      this.restartAutoBar();
    }
    schedule() {
      clearTimeout(this.autoTimer);
      if (!this.playing) return;
      this.autoTimer = window.setTimeout(() => {
        if (this.playing && this.visible && !this.dragging && !document.hidden && !this.panelHover && !this.zoomed && !this.engaged) this.next();
        else this.restartAutoBar();
      }, this.speed);
    }
    restartAutoBar() {
      const t = this.ticks[this.index];
      this.ticks.forEach((x) => x.classList.toggle('is-run', this.playing && x === t));
      if (this.playing && t) t.getAnimations({ subtree: true }).forEach((animation) => {
        if (animation instanceof CSSAnimation && animation.animationName === 'rw-fill') animation.currentTime = 0;
      });
      this.schedule();
    }

    /* ---------------- custom cursor (desktop) ---------------- */
    initCursor() {
      const c = this.querySelector<HTMLElement>('[data-rw-cursor]');
      if (!c) return;
      if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) { c.remove(); return; }
      this.classList.add('rw--cursor');
      const st = this._cursor = { x: 0, y: 0, tx: 0, ty: 0, raf: 0 };
      const loop = () => {
        const k = this.reduce ? 1 : 0.18;   // inertia: the ring trails the pointer a little
        st.x += (st.tx - st.x) * k;
        st.y += (st.ty - st.y) * k;
        c.style.transform = `translate3d(${st.x.toFixed(1)}px,${st.y.toFixed(1)}px,0)`;
        st.raf = Math.abs(st.tx - st.x) + Math.abs(st.ty - st.y) > 0.2 ? requestAnimationFrame(loop) : 0;
      };
      this.stage.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        const r = this.stage.getBoundingClientRect();
        st.tx = e.clientX - r.left;
        st.ty = e.clientY - r.top;
        if (!c.classList.contains('is-on')) { st.x = st.tx; st.y = st.ty; c.classList.add('is-on'); }
        const view = !this.dragging && !!(e.target as Element).closest('.rw__zoom');
        c.classList.toggle('is-view', view);
        c.classList.toggle('is-link', !this.dragging && !view && !!(e.target as Element).closest('.rw__pin, .rw__hit'));
        if (!st.raf) st.raf = requestAnimationFrame(loop);
      });
      this.stage.addEventListener('pointerleave', () => c.classList.remove('is-on', 'is-link', 'is-view'));
    }

    /* ---------------- input ---------------- */
    bind() {
      let rt: number;
      this._onResize = () => { clearTimeout(rt); rt = window.setTimeout(() => { this.measure(); this.onScroll(); }, 120); };
      window.addEventListener('resize', this._onResize);
      this.ro = new ResizeObserver(() => { this.measure(); });
      this.ro.observe(this.stage);
      window.addEventListener('scroll', this.onScroll, { passive: true });

      this._onVis = () => { if (!document.hidden) this.kick(); };
      document.addEventListener('visibilitychange', this._onVis);
      if (this._bound) return;   // element listeners survive a detach / re-attach
      this._bound = true;

      this.addEventListener('click', (e) => this.onClick(e));
      this.addEventListener('change', (e) => {
        if ((e.target as Element).matches('[data-rw-option]')) this.onOptionChange((e.target as Element).closest<Picker>('[data-rw-picker]'));
      });
      // Esc closes the size sheet first, then the look popup
      this.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (this.classList.contains('rw--picking')) {
          const c = this.querySelector<Card>('[data-rw-card].is-picking');
          this.closePickers();
          const b = c && c.querySelector<HTMLElement>('[data-rw-add]');
          b && b.focus({ preventScroll: true });
        } else if (this.zoomed) this.zoom(false);
      });

      this.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        const card = (e.target as Element).closest<Card>('[data-rw-card]');
        if (card && this.contains(card)) this.hot(card.dataset.rwCard!, false);
      });
      this.addEventListener('pointerout', (e) => {
        const card = (e.target as Element).closest<Card>('[data-rw-card]');
        if (card && !card.contains(e.relatedTarget as Node | null)) this.clearHot();
      });

      this.stage.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); this.next(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); }
      });

      // product interaction pauses autoplay (desktop hover pauses it temporarily)
      const panelBox = this.querySelector<HTMLElement>('.rw__panel');
      if (panelBox) {
        panelBox.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.panelHover = true; });
        panelBox.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.panelHover = false; this.restartAutoBar(); } });
        panelBox.addEventListener('click', (e) => { if ((e.target as Element).closest('button, a, input, select, label')) this.engage(); });
        panelBox.addEventListener('change', () => this.engage());
      }

      // horizontal trackpad swipe
      let acc = 0, lock = 0;
      this.stage.addEventListener('wheel', (e) => {
        if (this.mode === 'scroll' || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        e.preventDefault();
        const now = performance.now();
        if (now < lock) return;
        acc += e.deltaX;
        if (Math.abs(acc) > 45) { ((acc < 0) === (this.mode === 'cinema')) ? this.next() : this.prev(); acc = 0; lock = now + 520; }
      }, { passive: false });

      // drag / swipe with momentum
      this.stage.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.drag = { x: e.clientX, y: e.clientY, t: this.target, id: e.pointerId, samples: [{ x: e.clientX, time: e.timeStamp }] };
      });
      this.stage.addEventListener('pointermove', (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.id) return;
        if (e.pointerType === 'mouse' && !(e.buttons & 1)) { end(e); return; }
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!this.dragging) {
          if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            this.dragging = true;
            this.classList.add('is-dragging');
            try { this.stage.setPointerCapture(e.pointerId); } catch (_) { }
          } else if (Math.abs(dy) > 10) { this.drag = null; return; }
          else return;
        }
        d.samples.push({ x: e.clientX, time: e.timeStamp });
        if (d.samples.length > 6) d.samples.shift();
        d.dx = dx;
        if (this.mode === 'scroll') return;
        // ring: drag left turns the ring to the next look; cinema: drag right walks the line right
        this.target = this.mode === 'cinema' ? d.t + dx / this.unit : d.t - dx / this.unit;
        this.kick();
      });
      const end = (e: PointerEvent) => {
        const d = this.drag;
        if (!d || (e.pointerId !== undefined && e.pointerId !== d.id)) return;
        this.drag = null;
        if (!this.dragging) return;
        this.dragging = false;
        this.classList.remove('is-dragging');
        this.suppress = true;
        window.setTimeout(() => { this.suppress = false; }, 60);
        const a = d.samples[0], z = d.samples[d.samples.length - 1];
        const vx = z.time > a.time ? (z.x - a.x) / (z.time - a.time) : 0;
        if (this.mode === 'scroll') {
          if (Math.abs(d.dx || 0) > 40) ((d.dx ?? 0) < 0 ? this.next() : this.prev());
          return;
        }
        const sign = this.mode === 'cinema' ? 1 : -1;
        const from = Math.round(d.t);
        if (this.mobile) {
          // phones: one swipe = one look
          if (Math.abs(d.dx || 0) > 30 || Math.abs(vx) > 0.3) this.moveTo(from + sign * ((d.dx || vx) > 0 ? 1 : -1));
          else this.moveTo(from);
          return;
        }
        let i = Math.round(this.target + (sign * vx * 160) / this.unit);
        if (i === from && Math.abs(vx) > 0.3) i += sign * (vx > 0 ? 1 : -1);
        i = clamp(i, from - 2, from + 2);
        this.moveTo(i);
      };
      this.stage.addEventListener('pointerup', end);
      this.stage.addEventListener('pointercancel', end);
      this.stage.addEventListener('click', (e) => { if (this.suppress) { e.preventDefault(); e.stopPropagation(); } }, true);

      this.initCursor();
    }

    onClick(e: MouseEvent) {
      const t = e.target as Element;
      let el: HTMLElement | null;
      if ((el = t.closest<HTMLElement>('[data-rw-pick-close]'))) return this.closePickers();
      if ((el = t.closest<HTMLElement>('[data-rw-zoom-close]'))) return this.zoom(false);
      if (this.lb && (t === this.lb || t === this.lbStage)) return this.zoom(false);   // tap beside the model
      if ((el = t.closest<HTMLElement>('[data-rw-zoom]'))) return this.zoom(true);
      if ((el = t.closest<HTMLElement>('[data-rw-next]'))) return this.next();
      if ((el = t.closest<HTMLElement>('[data-rw-prev]'))) return this.prev();
      if ((el = t.closest<HTMLElement>('[data-rw-tick]'))) return this.go(parseInt(el.dataset.rwTick!, 10));
      if ((el = t.closest<HTMLElement>('[data-rw-auto]'))) { if (!this.playing) this.engaged = false; return this.play(!this.playing); }
      if ((el = t.closest<HTMLElement>('[data-rw-pin]'))) { this.engage(); return this.hot(el.dataset.rwPin!, true); }
      if ((el = t.closest<HTMLElement>('[data-rw-go]'))) {
        // tapping a model in the queue brings her to the front
        const s = this.sim.find((x) => x.el.contains(el));
        const k = s ? this.rankOf(s) : 0;
        if (k && Math.abs(k) < this.N / 2) this.moveTo(Math.round(this.target) + k);
        else if (!k) this.zoom(true);   // the front model opens in the popup
        return;
      }
      if ((el = t.closest<HTMLElement>('[data-rw-confirm]'))) {
        const pk = el.closest<Picker>('[data-rw-picker]');
        const card = (pk && pk._card) || el.closest<Card>('[data-rw-card]');
        return this.withAuthentication(() => this.onConfirm(card));
      }
      if ((el = t.closest<HTMLElement>('[data-rw-add]'))) {
        const card = el.closest<Card>('[data-rw-card]');
        return this.withAuthentication(() => this.onAdd(card));
      }
      if ((el = t.closest<HTMLElement>('[data-rw-all]'))) {
        const panel = el.closest<HTMLElement>('[data-rw-panel]');
        const button = el;
        return this.withAuthentication(() => this.addFullLook(panel, button));
      }
    }

    /* ---------------- variant pickers ---------------- */
    initPickers() {
      this.querySelectorAll<Picker>('[data-rw-picker]').forEach((pk) => {
        try { pk._variants = JSON.parse(pk.querySelector<HTMLElement>('[data-rw-variants]')?.textContent || '[]'); } catch (_) { pk._variants = []; }
        pk._card = pk.closest<Card>('[data-rw-card]') ?? undefined;
        if (pk._card) pk._card._pk = pk;
        this.onOptionChange(pk, true);
      });
    }
    selected(pk: Picker) {
      const groups: Record<string, string> = {};
      pk.querySelectorAll<HTMLInputElement>('[data-rw-option]').forEach((inp) => {
        const g = inp.dataset.rwOption!;
        if (inp.tagName === 'SELECT') groups[g] = inp.value;
        else if (inp.checked) groups[g] = inp.value;
      });
      return Object.keys(groups).sort().map((k) => groups[k]);
    }
    onOptionChange(pk: Picker | null, initial = false) {
      if (!pk) return;
      const card = pk._card || pk.closest<Card>('[data-rw-card]');
      if (!card) return;
      const sel = this.selected(pk);
      const vs = pk._variants || [];
      const match = vs.find((v) => v.o.every((o, i) => o === sel[i]));
      // availability of each value given the other current selections (theme-style strike-through)
      pk.querySelectorAll<HTMLInputElement>('input[data-rw-option]').forEach((inp) => {
        const g = parseInt(inp.dataset.rwOption!, 10);
        const ok = vs.some((v) => v.a && v.o[g] === inp.value && v.o.every((o, i) => i === g || o === sel[i]));
        inp.closest('.rw__pill')!.classList.toggle('is-unavailable', !ok);
      });
      pk.querySelectorAll<HTMLSelectElement>('select[data-rw-option]').forEach((sl) => {
        const g = parseInt(sl.dataset.rwOption!, 10);
        Array.from(sl.options).forEach((op) => {
          const ok = vs.some((v) => v.a && v.o[g] === op.value && v.o.every((o, i) => i === g || o === sel[i]));
          op.textContent = op.value + (ok ? '' : ' — ' + (this.dataset.msgSoldout || 'Sold out'));
        });
      });
      pk.querySelectorAll<HTMLElement>('[data-rw-swatch-name]').forEach((el) => {
        const fs = el.closest('fieldset');
        const c = fs && fs.querySelector<HTMLInputElement>('input:checked');
        if (c) el.textContent = c.value;
      });
      const btn = pk.querySelector<HTMLButtonElement>('[data-rw-confirm]');
      const label = pk.querySelector<HTMLElement>('[data-rw-confirm-label]');
      const ok = !!(match && match.a);
      if (btn) btn.disabled = !ok;
      if (label) label.textContent = ok ? (label.dataset.add || 'Add') : (this.dataset.msgSoldout || 'Sold out');
      card.dataset.selected = ok ? String(match!.id) : '';
      if (!initial) card.dataset.touched = '1';
    }

    /* ---------------- cart ---------------- */
    msg(panel: HTMLElement | null, text: string) { const m = panel && panel.querySelector<HTMLElement>('[data-rw-msg]'); if (m) m.textContent = text || ''; }

    // a light haptic tick on phones that support it
    buzz() {
      if (!this.mobile || this.reduce || typeof navigator.vibrate !== 'function') return;
      try { navigator.vibrate(12); } catch (_) { }
    }

    async withAuthentication(action: () => void | Promise<void>) {
      if (this.authorizing || !this.actions) return;
      this.authorizing = true;
      this.engage();
      try {
        if (await this.actions.authorize() && this.isConnected) await action();
      } catch (error) {
        this.msg(this.panels[this.index], error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
      } finally {
        this.authorizing = false;
      }
    }

    async cartAdd(items: BagItem[]) {
      await this.actions.add(items);
      return { items };
    }

    onAdd(card: Card | null) {
      if (!card || card.classList.contains('is-added') || card.classList.contains('is-loading')) return;
      const id = card.dataset.variantId;
      if (id) return this.addCard(card, id);
      const pk = this.pickerOf(card);
      if (!pk) return;
      const open = pk.hidden;
      this.openPicker(card, open);
      if (open) {
        const first = pk.querySelector<HTMLInputElement>('input:checked, select');
        first && first.focus({ preventScroll: true });
        if (!this.mobile) this.reveal(card);
      }
    }

    onConfirm(card: Card | null) {
      if (!card || !card.dataset.selected) return;
      card.dataset.touched = '1';
      return this.addCard(card, card.dataset.selected);
    }

    async addCard(card: Card, id: string) {
      const panel = card.closest<HTMLElement>('[data-rw-panel]');
      card.classList.add('is-loading');
      this.msg(panel, '');
      try {
        await this.cartAdd([{ id: Number(id), quantity: 1 }]);
        this.markAdded(card);
        this.buzz();
        this.checkComplete(panel);
      } catch (err) {
        card.classList.remove('is-loading');
        this.msg(panel, err instanceof Error ? err.message : (this.dataset.msgError || 'Couldn’t add to bag. Please try again.'));
      }
    }

    markAdded(card: Card) {
      card.classList.remove('is-loading', 'is-picking');
      card.classList.add('is-added');
      const pk = this.pickerOf(card);
      if (pk) { pk.hidden = true; this.dock(pk); }
      const btn = card.querySelector<HTMLElement>('[data-rw-add]');
      if (btn) { btn.setAttribute('aria-label', btn.dataset.addedLabel || btn.getAttribute('aria-label') || 'Added'); btn.removeAttribute('aria-expanded'); }
      this.syncPicking();
    }

    async addFullLook(panel: HTMLElement | null, btn: HTMLElement | null) {
      if (!panel) return;
      const cta = btn || panel.querySelector<HTMLElement>('[data-rw-all]');
      if (panel.classList.contains('is-complete') || (cta && cta.classList.contains('is-loading'))) return;
      const cards = Array.from(panel.querySelectorAll<Card>('[data-rw-card]:not([data-placeholder])'))
        .filter((c) => !c.classList.contains('is-added') && !c.classList.contains('is-soldout'));
      const items: BagItem[] = [], ready: Card[] = [], pending: Card[] = [];
      cards.forEach((c) => {
        // never guess a size: multi-option pieces need the shopper's own choice
        const id = c.dataset.variantId || (c.dataset.touched ? c.dataset.selected : '');
        if (id) { items.push({ id: Number(id), quantity: 1 }); ready.push(c); } else pending.push(c);
      });
      this.msg(panel, '');
      if (items.length) {
        cta && cta.classList.add('is-loading');
        ready.forEach((c) => c.classList.add('is-loading'));
        try { await this.cartAdd(items); ready.forEach((c) => this.markAdded(c)); this.buzz(); }
        catch (err) { ready.forEach((c) => c.classList.remove('is-loading')); this.msg(panel, err instanceof Error ? err.message : (this.dataset.msgError || 'Couldn’t add to bag. Please try again.')); }
        cta && cta.classList.remove('is-loading');
      }
      if (pending.length) {
        // phones show one size sheet at a time; the message lists every piece still to choose
        (this.mobile ? pending.slice(0, 1) : pending).forEach((c) => this.openPicker(c, true));
        this.msg(panel, (this.dataset.msgChoose || 'Choose your options for: [items]').replace('[items]', pending.map((c) => c.dataset.title).join(', ')));
        this.reveal(pending[0]);
      }
      this.checkComplete(panel);
    }

    checkComplete(panel: HTMLElement | null) {
      if (!panel) return;
      const cards = Array.from(panel.querySelectorAll<Card>('[data-rw-card]:not([data-placeholder])')).filter((c) => !c.classList.contains('is-soldout'));
      if (cards.length < 2 || !cards.every((c) => c.classList.contains('is-added'))) return;
      panel.classList.add('is-complete');
      this.msg(panel, '');

    }
  }

  customElements.define('runway-section', RunwaySection);
}
