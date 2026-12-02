import { initSakugaTheme, type SakugaWordName } from '../components/SakugaControls';

/**
 * ============================================================================
 * KURO:STREAM — Global Sakuga VFX Choreography Director
 * ============================================================================
 * Attaches key-animator beats (anticipation squash, 1-frame impact invert,
 * volume-preserving spring overshoot, follow-through puffs/shards/slashes/rings,
 * and manga SFX lettering) to every interactive element type in KuroStream,
 * driven by window.SakugaFX's single canvas and shared clock.
 *
 * Respects prefers-reduced-motion (`SakugaFX.calm`) and the global VFX toggle
 * (`SakugaFX.paused`), and automatically skips native `<sakuga-*>` elements so
 * nothing ever double-fires.
 */

export type SakugaRole =
  | 'brand'
  | 'card'
  | 'row'
  | 'episode'
  | 'sidebar'
  | 'primary'
  | 'secondary'
  | 'icon'
  | 'tab'
  | 'upvote'
  | 'dice'
  | 'frost'
  | 'theme'
  | 'slash'
  | 'kachi'
  | 'play'
  | 'seek-back'
  | 'seek-fwd'
  | 'send'
  | 'hero-prev'
  | 'hero-next'
  | 'hero-dot'
  | 'search-trigger'
  | 'chat-bar';

interface SpringInstance {
  x: number;
  v: number;
  to: number;
  k: number;
  d: number;
  step: (dt: number) => number;
}

interface SakugaFXRuntime {
  paused: boolean;
  calm: boolean;
  Spring: new (x?: number, k?: number, d?: number) => SpringInstance;
  later: (ms: number, fn: () => void) => void;
  at: (el: Element, fx?: number, fy?: number) => { x: number; y: number; w: number; h: number };
  rnd: (a?: number, b?: number) => number;
  puff: (x: number, y: number, opts?: Record<string, unknown>) => void;
  burst: (x: number, y: number, opts?: Record<string, unknown>) => void;
  shards: (x: number, y: number, opts?: Record<string, unknown>) => void;
  ring: (x: number, y: number, opts?: Record<string, unknown>) => void;
  splash: (x: number, y: number, opts?: Record<string, unknown>) => void;
  slash: (x: number, y: number, opts?: Record<string, unknown>) => void;
  lines: (x: number, y: number, opts?: Record<string, unknown>) => void;
  ticks: (x: number, y: number, opts?: Record<string, unknown>) => void;
  donut: (x: number, y: number, opts?: Record<string, unknown>) => void;
  wob: (x: number, y: number, opts?: Record<string, unknown>) => void;
  kira: (x: number, y: number, opts?: Record<string, unknown>) => void;
  sfx: (name: SakugaWordName, x: number, y: number, opts?: Record<string, unknown>) => void;
  hollow: () => Record<string, unknown>;
  dotted: () => Record<string, unknown>;
}

interface ElementSpringState {
  sy: SpringInstance;
  pop: SpringInstance;
  tx: SpringInstance;
  rot: SpringInstance;
  wide: number;
}

const NATIVE_SAKUGA_SELECTOR =
  'sakuga-button,sakuga-tabs,sakuga-slider,sakuga-checkbox,sakuga-rating,sakuga-tooltip,sakuga-toggle,sakuga-toast,sakuga-input,sakuga-radio,sakuga-progress';

const INTERACTIVE_SELECTOR = [
  '[data-sakuga]',
  'button',
  'a.btn-dark-outline',
  '.chat-bar',
].join(',');

const activeSprings = new Map<HTMLElement, ElementSpringState>();
let springRaf = 0;
let lastMs = 0;
let installed = false;

function getFx(): SakugaFXRuntime | null {
  if (typeof window === 'undefined') return null;
  initSakugaTheme();
  const fx = window.SakugaFX as unknown as SakugaFXRuntime | undefined;
  return fx && typeof fx.Spring === 'function' ? fx : null;
}

function canAnimate(fx: SakugaFXRuntime | null): fx is SakugaFXRuntime {
  return Boolean(fx && !fx.paused && !fx.calm);
}

function ensureSpringState(el: HTMLElement, fx: SakugaFXRuntime, wide = 0.42): ElementSpringState {
  let st = activeSprings.get(el);
  if (!st) {
    st = {
      sy: new fx.Spring(1, 520, 15),
      pop: new fx.Spring(1, 340, 13),
      tx: new fx.Spring(0, 440, 16),
      rot: new fx.Spring(0, 300, 11),
      wide,
    };
    activeSprings.set(el, st);
  } else {
    st.wide = wide;
  }
  startSpringLoop();
  return st;
}

function startSpringLoop(): void {
  if (springRaf) return;
  lastMs = performance.now();
  const step = (ms: number) => {
    const dt = Math.min(0.034, Math.max(0.001, (ms - lastMs) / 1000));
    lastMs = ms;

    for (const [el, st] of activeSprings) {
      if (!el.isConnected) {
        activeSprings.delete(el);
        continue;
      }
      const y = st.sy.step(dt);
      const p = st.pop.step(dt);
      const x = st.tx.step(dt);
      const r = st.rot.step(dt);

      const still =
        Math.abs(y - 1) < 0.0015 &&
        Math.abs(st.sy.v) < 0.015 &&
        Math.abs(p - 1) < 0.0015 &&
        Math.abs(st.pop.v) < 0.015 &&
        Math.abs(x) < 0.15 &&
        Math.abs(st.tx.v) < 0.4 &&
        Math.abs(r) < 0.04 &&
        Math.abs(st.rot.v) < 0.1;

      if (still) {
        el.style.scale = '';
        el.style.translate = '';
        el.style.rotate = '';
        activeSprings.delete(el);
      } else {
        const sx = (1 + (1 - y) * st.wide) * p;
        const sy = y * p;
        el.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
        el.style.translate = Math.abs(x) > 0.05 ? `${x.toFixed(2)}px 0px` : '';
        el.style.rotate = Math.abs(r) > 0.02 ? `${r.toFixed(2)}deg` : '';
      }
    }

    if (activeSprings.size > 0) {
      springRaf = requestAnimationFrame(step);
    } else {
      springRaf = 0;
    }
  };
  springRaf = requestAnimationFrame(step);
}

function flashImpact(el: HTMLElement, fx: SakugaFXRuntime, ms = 140): void {
  el.classList.add('sakuga-impact-frame');
  fx.later(ms, () => el.classList.remove('sakuga-impact-frame'));
}

export function classifySakugaRole(el: HTMLElement): SakugaRole {
  const explicit = el.dataset.sakuga as SakugaRole | undefined;
  if (explicit) return explicit;

  const cl = el.classList;
  if (cl.contains('brand-wordmark')) return 'brand';
  if (cl.contains('anime-card') || cl.contains('mosaic-tile')) return 'card';
  if (cl.contains('ep-detail-row') || cl.contains('ep-tile')) return 'episode';
  if (
    cl.contains('trend-row') ||
    cl.contains('sched-row') ||
    cl.contains('cmd-row') ||
    cl.contains('rel-card') ||
    cl.contains('splash-drop-item')
  ) {
    return 'row';
  }
  if (cl.contains('sb-btn')) return 'sidebar';
  if (cl.contains('hero-dot')) return 'hero-dot';
  if (cl.contains('hdr-search-trigger')) return 'search-trigger';
  if (cl.contains('chat-bar')) return 'chat-bar';
  if (cl.contains('btn-lime-solid') || cl.contains('signin-btn') || cl.contains('splash-filter-btn')) {
    return 'primary';
  }
  if (cl.contains('pill-tab') || cl.contains('hud-tab') || cl.contains('day-btn') || cl.contains('lang-btn')) {
    return 'tab';
  }
  if (cl.contains('icon-btn')) return 'icon';
  return 'secondary';
}

function isDisabled(el: HTMLElement): boolean {
  return (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
}

function isInsideNativeSakuga(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return Boolean(target.closest(NATIVE_SAKUGA_SELECTOR));
}

function playAnticipation(el: HTMLElement, role: SakugaRole, fx: SakugaFXRuntime): void {
  const c = fx.at(el);
  if (role === 'row' || role === 'episode') {
    const st = ensureSpringState(el, fx, 0.25);
    st.tx.to = -5;
    st.sy.to = 0.94;
    return;
  }
  if (role === 'card') {
    const st = ensureSpringState(el, fx, 0.34);
    st.sy.to = 0.9;
    st.rot.to = -1.6;
    fx.wob(c.x - c.w / 2 - 5, c.y, { dir: -1, r: 9, life: 0.25 });
    fx.wob(c.x + c.w / 2 + 5, c.y, { dir: 1, r: 9, life: 0.25 });
    return;
  }
  if (role === 'primary' || role === 'brand' || role === 'play') {
    const st = ensureSpringState(el, fx, 0.45);
    st.sy.to = 0.68;
    fx.ticks(c.x, c.y - c.h / 2 - 5, { dir: -Math.PI / 2, n: 3, r: 3, len: 11, fan: 0.48, life: 0.28 });
    return;
  }
  const st = ensureSpringState(el, fx, 0.35);
  st.sy.to = 0.82;
}

function releaseAnticipation(el: HTMLElement): void {
  const st = activeSprings.get(el);
  if (!st) return;
  st.sy.to = 1;
  st.tx.to = 0;
  st.rot.to = 0;
}

function playClickChoreography(el: HTMLElement, role: SakugaRole, fx: SakugaFXRuntime): void {
  const c = fx.at(el);
  const st = ensureSpringState(el, fx, 0.4);
  st.sy.to = 1;
  st.tx.to = 0;
  st.rot.to = 0;

  switch (role) {
    case 'brand': {
      st.pop.x = 1.2;
      st.rot.x = -5;
      fx.burst(c.x, c.y, { r: 62, spikes: 15, life: 0.42 });
      fx.shards(c.x, c.y, { n: 8, speed: 220, size: 7, arc: 6.28, grav: 280, life: 0.85 });
      fx.sfx('don', c.x + 14, c.y + 42, { size: 118, rot: -0.1, life: 0.9 });
      fx.later(160, () => fx.donut(c.x + 28, c.y - 16, { r: 18, vx: 26, vy: -38, life: 0.95 }));
      break;
    }

    case 'card': {
      st.pop.x = 1.07;
      st.rot.x = -3.2;
      fx.slash(c.x, c.y, { len: Math.min(150, c.w * 0.95), ang: -0.52, thick: 12, life: 0.38 });
      fx.shards(c.x, c.y, { n: 5, speed: 180, size: 5.5, arc: 6.28, grav: 320, life: 0.7 });
      fx.puff(c.x - c.w * 0.35, c.y + c.h * 0.35, { size: 9, n: 4, vx: -28, vy: -12, life: 0.6 });
      fx.sfx('shu', c.x + 12, c.y - c.h * 0.38, { size: 92, rot: -0.14, life: 0.72, ...fx.hollow() });
      break;
    }

    case 'row': {
      st.tx.x = 10;
      st.sy.x = 0.92;
      fx.lines(c.x - c.w / 2 + 8, c.y, { n: 6, dir: Math.PI, len: 52, spread: 14, life: 0.32 });
      fx.puff(c.x - c.w / 2 + 6, c.y + 8, { size: 8, n: 4, vx: -26, vy: -10, life: 0.58 });
      fx.ticks(c.x + c.w / 2 - 8, c.y - c.h / 2 - 4, { dir: -0.8, n: 3, r: 4, len: 12, life: 0.38 });
      fx.sfx('zuza', c.x, c.y - c.h / 2 - 22, { size: 88, rot: -0.09, life: 0.72, ...fx.dotted() });
      break;
    }

    case 'episode': {
      st.pop.x = 1.08;
      st.tx.x = 6;
      fx.ring(c.x - c.w / 2 + 24, c.y, { rx: 22, ry: 9, life: 0.42, w: 3 });
      fx.ticks(c.x + c.w / 2 - 12, c.y - 8, { dir: -0.7, n: 3, r: 4, len: 13, life: 0.4 });
      fx.sfx('kachi', c.x + 10, c.y - c.h / 2 - 18, { size: 76, rot: -0.08, life: 0.65, ...fx.hollow() });
      break;
    }

    case 'sidebar': {
      st.pop.x = 1.24;
      st.rot.x = -7;
      fx.ring(c.x, c.y, { rx: 20, ry: 20, life: 0.38, w: 3 });
      fx.ticks(c.x + c.w / 2 + 4, c.y, { dir: 0, n: 3, r: 5, len: 13, fan: 0.55, life: 0.4 });
      fx.later(100, () => fx.puff(c.x + 10, c.y - 14, { size: 5.5, n: 3, vx: 18, vy: -14, life: 0.48 }));
      break;
    }

    case 'primary': {
      st.pop.x = 1.2;
      st.rot.x = -4;
      flashImpact(el, fx, 145);
      fx.burst(c.x, c.y, { r: 54, spikes: 13, life: 0.36 });
      fx.shards(c.x, c.y, { n: 7, speed: 210, size: 6.5, arc: 6.28, grav: 300, life: 0.78 });
      for (const [dx, dy] of [[-1, -0.7], [1, -0.7], [-1, 0.7], [1, 0.7]]) {
        fx.puff(c.x + dx * (c.w / 2 + 4), c.y + dy * 14, {
          size: fx.rnd(7, 10),
          n: 4,
          vx: dx * 34,
          vy: dy * 20 - 6,
          life: 0.65,
        });
      }
      fx.sfx('don', c.x + 6, c.y - c.h / 2 - 36, { size: 112, rot: -0.1, life: 0.82 });
      fx.later(155, () => {
        fx.wob(c.x - c.w / 2 - 7, c.y, { dir: -1, r: 10, life: 0.32 });
        fx.wob(c.x + c.w / 2 + 7, c.y, { dir: 1, r: 10, life: 0.32 });
      });
      break;
    }

    case 'play': {
      st.pop.x = 1.22;
      st.rot.x = -4;
      flashImpact(el, fx, 130);
      fx.burst(c.x, c.y, { r: 44, spikes: 11, life: 0.34 });
      fx.ring(c.x, c.y, { rx: 28, ry: 12, life: 0.42, w: 3.2 });
      fx.sfx('don', c.x + 8, c.y - 42, { size: 96, rot: -0.1, life: 0.75 });
      break;
    }

    case 'seek-back': {
      st.tx.x = -8;
      st.rot.x = -12;
      fx.slash(c.x - 16, c.y, { len: 74, ang: Math.PI, thick: 9, life: 0.34 });
      fx.lines(c.x + 12, c.y, { n: 5, dir: Math.PI, len: 38, spread: 10, life: 0.28 });
      fx.sfx('shu', c.x - 18, c.y - 34, { size: 74, rot: -0.14, life: 0.6, ...fx.hollow() });
      break;
    }

    case 'seek-fwd': {
      st.tx.x = 8;
      st.rot.x = 12;
      fx.slash(c.x + 16, c.y, { len: 74, ang: 0, thick: 9, life: 0.34 });
      fx.lines(c.x - 12, c.y, { n: 5, dir: 0, len: 38, spread: 10, life: 0.28 });
      fx.sfx('shu', c.x + 18, c.y - 34, { size: 74, rot: 0.12, life: 0.6, ...fx.hollow() });
      break;
    }

    case 'hero-prev':
    case 'hero-next': {
      const dir = role === 'hero-next' ? 1 : -1;
      st.tx.x = dir * 9;
      st.pop.x = 1.18;
      fx.slash(c.x + dir * 18, c.y, { len: 86, ang: dir > 0 ? 0 : Math.PI, thick: 10, life: 0.34 });
      fx.lines(c.x - dir * 10, c.y, { n: 6, dir: dir > 0 ? 0 : Math.PI, len: 46, spread: 14, life: 0.3 });
      fx.sfx('shu', c.x + dir * 12, c.y - 36, { size: 80, rot: dir * 0.1, life: 0.65, ...fx.hollow() });
      break;
    }

    case 'hero-dot': {
      st.pop.x = 1.35;
      fx.kira(c.x, c.y - 10, { r: 9, life: 0.45 });
      fx.ring(c.x, c.y, { rx: 14, ry: 6, life: 0.32, w: 2 });
      break;
    }

    case 'dice': {
      st.pop.x = 1.26;
      st.rot.x = -18;
      fx.burst(c.x, c.y, { r: 36, spikes: 11, life: 0.35 });
      fx.shards(c.x, c.y, { n: 6, speed: 165, size: 5, arc: 6.28, grav: 240, life: 0.68 });
      fx.sfx('pon', c.x + 28, c.y - 34, { size: 84, rot: 0.08, life: 0.75, ...fx.hollow() });
      break;
    }

    case 'frost': {
      st.pop.x = 1.22;
      st.rot.x = 10;
      fx.splash(c.x, c.y + 4, { w: 32, h: 22, life: 0.6 });
      fx.kira(c.x - 14, c.y - 18, { r: 10, life: 0.55 });
      fx.kira(c.x + 16, c.y - 12, { r: 8, life: 0.5 });
      break;
    }

    case 'theme': {
      st.pop.x = 1.26;
      st.rot.x = -22;
      flashImpact(el, fx, 110);
      fx.burst(c.x, c.y, { r: 34, spikes: 11, life: 0.34 });
      fx.ring(c.x, c.y, { rx: 24, ry: 24, life: 0.42, w: 3 });
      fx.kira(c.x - 16, c.y - 16, { r: 10, life: 0.56 });
      fx.kira(c.x + 18, c.y - 10, { r: 8, life: 0.52 });
      fx.sfx('kachi', c.x + 10, c.y - 38, { size: 78, rot: -0.08, life: 0.68, ...fx.hollow() });
      break;
    }

    case 'slash': {
      st.pop.x = 1.15;
      st.rot.x = -4;
      fx.slash(c.x, c.y, { len: 104, ang: -0.42, thick: 11, life: 0.38 });
      fx.puff(c.x + 12, c.y + 4, { size: 7, n: 3, life: 0.5 });
      break;
    }

    case 'kachi': {
      st.pop.x = 1.16;
      fx.ring(c.x, c.y, { rx: 18, ry: 6, life: 0.38, w: 2.5 });
      fx.ticks(c.x, c.y - c.h / 2 - 4, { dir: -Math.PI / 2, n: 3, r: 4, len: 11, life: 0.36 });
      fx.sfx('kachi', c.x + 10, c.y - 34, { size: 74, rot: -0.08, life: 0.65, ...fx.hollow() });
      break;
    }

    case 'upvote': {
      st.pop.x = 1.32;
      st.rot.x = -8;
      fx.kira(c.x, c.y - 14, { r: 12, life: 0.62 });
      fx.ticks(c.x, c.y - 10, { dir: -Math.PI / 2, n: 5, r: 8, len: 13, fan: 0.55, life: 0.42 });
      fx.sfx('pon', c.x + 14, c.y - 38, { size: 72, rot: 0.08, life: 0.68, ...fx.hollow() });
      break;
    }

    case 'send': {
      st.tx.x = 8;
      st.pop.x = 1.18;
      fx.slash(c.x + 10, c.y, { len: 80, ang: -0.25, thick: 9, life: 0.34 });
      fx.kira(c.x + 12, c.y - 12, { r: 10, life: 0.5 });
      fx.sfx('shu', c.x, c.y - 34, { size: 72, rot: -0.1, life: 0.6, ...fx.hollow() });
      break;
    }

    case 'search-trigger': {
      st.pop.x = 1.07;
      fx.ticks(c.x + c.w / 2 - 8, c.y - c.h / 2 - 4, { dir: -0.8, n: 3, r: 4, len: 14, life: 0.42 });
      fx.lines(c.x - c.w / 2, c.y, { n: 4, dir: Math.PI, len: 36, spread: 10, life: 0.28 });
      break;
    }

    case 'chat-bar': {
      fx.puff(c.x - 40, c.y - 10, { size: 7, n: 3, vx: -18, vy: -14, life: 0.5 });
      fx.puff(c.x + 40, c.y - 10, { size: 7, n: 3, vx: 18, vy: -14, life: 0.5 });
      fx.ticks(c.x, c.y - 12, { dir: -Math.PI / 2, n: 3, r: 4, len: 12, life: 0.38 });
      break;
    }

    case 'tab': {
      st.pop.x = 1.14;
      st.sy.x = 0.84;
      fx.ticks(c.x, c.y - c.h / 2 - 6, { dir: -Math.PI / 2, n: 3, r: 4, len: 12, fan: 0.48, life: 0.4 });
      fx.puff(c.x - c.w / 2 - 4, c.y + 4, { size: 6.5, n: 3, vx: -16, vy: -10, life: 0.5 });
      break;
    }

    case 'icon': {
      st.pop.x = 1.24;
      st.rot.x = -8;
      fx.ring(c.x, c.y, { rx: 18, ry: 18, life: 0.35, w: 2.4 });
      fx.kira(c.x + 12, c.y - 12, { r: 9, life: 0.5 });
      break;
    }

    case 'secondary':
    default: {
      st.pop.x = 1.12;
      st.sy.x = 0.86;
      const topRight = fx.at(el, 1, 0);
      fx.ticks(topRight.x - 6, topRight.y - 4, { dir: -1.0, n: 3, r: 4, len: 14, fan: 0.38, life: 0.44 });
      fx.puff(c.x - c.w / 2 - 4, c.y + 4, { size: 6, n: 3, vx: -14, vy: -8, life: 0.45 });
      break;
    }
  }
}

export function installSakugaDirector(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;

  let pressedEl: HTMLElement | null = null;
  let lastHoverAt = 0;
  let lastScrubVal = 0;
  let lastScrubAt = 0;
  let lastScrubSfxAt = 0;
  let measureCtx: CanvasRenderingContext2D | null = null;

  const getMeasureCtx = () => {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    return measureCtx;
  };

  // 1. Pointerdown: anticipation squash on every interactive element
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (isInsideNativeSakuga(e.target)) return;
      const el = (e.target as Element).closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!el || isDisabled(el)) return;
      const fx = getFx();
      if (!canAnimate(fx)) return;
      pressedEl = el;
      playAnticipation(el, classifySakugaRole(el), fx);
    },
    true,
  );

  // Release anticipation cleanly on pointerup / cancel
  for (const evt of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(
      evt,
      () => {
        if (pressedEl) {
          releaseAnticipation(pressedEl);
          pressedEl = null;
        }
      },
      true,
    );
  }

  // 2. Click: bespoke multi-beat Sakuga choreography per element role
  document.addEventListener(
    'click',
    (e) => {
      if (isInsideNativeSakuga(e.target)) return;
      const el = (e.target as Element).closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!el || isDisabled(el)) return;
      const fx = getFx();
      if (!canAnimate(fx)) return;
      playClickChoreography(el, classifySakugaRole(el), fx);
    },
    true,
  );

  // 3. Hover micro-glint + speedline pop on anime cover cards & mosaic tiles
  document.addEventListener(
    'pointerenter',
    (e) => {
      if (e.pointerType !== 'mouse' || isInsideNativeSakuga(e.target)) return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.classList.contains('anime-card') && !target.classList.contains('mosaic-tile')) return;
      const now = performance.now();
      if (now - lastHoverAt < 90) return;
      lastHoverAt = now;
      const fx = getFx();
      if (!canAnimate(fx)) return;
      const st = ensureSpringState(target, fx, 0.2);
      st.pop.x = 1.035;
      const tr = fx.at(target, 0.88, 0.1);
      fx.kira(tr.x, tr.y, { r: 8.5, life: 0.45 });
      const left = fx.at(target, 0, 0.5);
      fx.lines(left.x - 4, left.y, { n: 3, dir: Math.PI, len: 24, spread: 18, life: 0.24 });
    },
    true,
  );

  // 4. Text Inputs: focus wedges + caret-tracked dust puffs & chips on every keystroke
  document.addEventListener(
    'focusin',
    (e) => {
      if (isInsideNativeSakuga(e.target)) return;
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.type === 'range' || target.type === 'checkbox' || target.type === 'radio' || target.type === 'file') {
        return;
      }
      const fx = getFx();
      if (!canAnimate(fx)) return;
      const st = ensureSpringState(target, fx, 0.15);
      st.pop.x = 1.03;
      const c = fx.at(target, 1, 0);
      fx.ticks(c.x - 8, c.y - 4, { dir: -1.05, n: 3, r: 4, len: 13, fan: 0.36, life: 0.44 });
    },
    true,
  );

  document.addEventListener(
    'input',
    (e) => {
      if (isInsideNativeSakuga(e.target)) return;
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      const fx = getFx();
      if (!canAnimate(fx)) return;

      // Timeline video scrubber: fast drag kicks up cumulus clouds + シュッ
      if (target.type === 'range') {
        const now = performance.now();
        const max = Number(target.max) || 100;
        const min = Number(target.min) || 0;
        const frac = max > min ? (Number(target.value) - min) / (max - min) : 0;
        const dt = Math.max(0.016, (now - lastScrubAt) / 1000);
        const speed = Math.abs(frac - lastScrubVal) / dt;
        const dir = frac >= lastScrubVal ? 1 : -1;
        lastScrubVal = frac;
        lastScrubAt = now;
        if (speed > 0.35) {
          const c = fx.at(target, frac, 0.5);
          fx.puff(c.x - dir * 14, c.y - 6, {
            size: fx.rnd(5, 9),
            n: 4,
            vx: -dir * fx.rnd(22, 54),
            vy: -fx.rnd(16, 36),
            life: 0.65,
          });
          fx.lines(c.x - dir * 10, c.y, { n: 2, dir: dir > 0 ? Math.PI : 0, len: 38, spread: 4, life: 0.24 });
          if (speed > 1.4 && now - lastScrubSfxAt > 900) {
            lastScrubSfxAt = now;
            fx.sfx('shu', c.x, c.y - 44, { size: 84, rot: -0.14, life: 0.65, ...fx.hollow() });
          }
        }
        return;
      }

      if (target.type === 'checkbox' || target.type === 'radio' || target.type === 'file') return;

      // Keystroke caret dust puffs + crystal chips
      const st = ensureSpringState(target, fx, 0.12);
      st.sy.x = 0.975;
      const ctx = getMeasureCtx();
      const cs = getComputedStyle(target);
      let textW = 0;
      if (ctx) {
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const caret = target.selectionStart ?? target.value.length;
        const shown = target.type === 'password' ? '•'.repeat(caret) : target.value.slice(0, caret);
        textW = ctx.measureText(shown).width;
      }
      const c = fx.at(target, 0, 0.5);
      const x = c.x + 14 + Math.min(Math.max(0, c.w - 30), textW);
      fx.puff(x, c.y + 8, { size: fx.rnd(3.5, 5.5), n: 2, vx: fx.rnd(-10, 10), vy: -20, life: 0.38 });
      if (Math.random() < 0.32) {
        fx.shards(x, c.y + 4, { n: 2, speed: 100, size: 2.8, life: 0.45 });
      }
    },
    true,
  );

  // 5. Select dropdown changes & timeline scrub release
  document.addEventListener(
    'change',
    (e) => {
      if (isInsideNativeSakuga(e.target)) return;
      const target = e.target;
      const fx = getFx();
      if (!canAnimate(fx)) return;

      if (target instanceof HTMLSelectElement) {
        const st = ensureSpringState(target, fx, 0.25);
        st.pop.x = 1.12;
        const c = fx.at(target);
        fx.ring(c.x, c.y, { rx: 24, ry: 8, life: 0.38, w: 2.4 });
        fx.ticks(c.x + c.w / 2 - 4, c.y - c.h / 2 - 4, { dir: -0.9, n: 3, r: 4, len: 12, life: 0.38 });
        fx.sfx('kachi', c.x + 8, c.y - 32, { size: 70, rot: -0.08, life: 0.6, ...fx.hollow() });
      } else if (target instanceof HTMLInputElement && target.type === 'range') {
        const max = Number(target.max) || 100;
        const min = Number(target.min) || 0;
        const frac = max > min ? (Number(target.value) - min) / (max - min) : 0;
        const c = fx.at(target, frac, 0.5);
        fx.slash(c.x + 18, c.y, { len: 90, ang: 0, thick: 9, life: 0.34 });
        fx.burst(c.x, c.y, { r: 22, spikes: 9, life: 0.28 });
      }
    },
    true,
  );
}
