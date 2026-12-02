import {
  createElement,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';

export type ThemeMode = 'light' | 'dark';

export type SakugaWordName = 'don' | 'gogo' | 'kachi' | 'pon' | 'shu' | 'zuza';

export type SakugaIconName =
  | 'play'
  | 'star'
  | 'burst'
  | 'check'
  | 'bookmark'
  | 'spark'
  | 'slash'
  | 'plug'
  | 'sound'
  | 'dice'
  | 'chat'
  | 'schedule';

export interface SakugaButtonHandle {
  done: (hold?: number) => void;
  impact: () => void;
}

interface SakugaFXGlobal {
  version: number;
  paused: boolean;
  P: {
    fill: string;
    shade: string;
    line: string;
    accent: string;
    ink: string;
    sfx: [string, string];
  };
  at: (el: Element, fx?: number, fy?: number) => { x: number; y: number; w: number; h: number };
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

declare global {
  interface Window {
    SakugaFX?: SakugaFXGlobal;
  }
}

type SakugaButtonEl = HTMLElement & {
  disabled: boolean;
  done: (hold?: number) => void;
  impact: () => void;
};

type SakugaTabsEl = HTMLElement & {
  selected: number;
  value: string;
};

type SakugaSliderEl = HTMLElement & {
  value: string;
  valueAsNumber: number;
  disabled: boolean;
};

type SakugaCheckboxEl = HTMLElement & {
  checked: boolean;
  disabled: boolean;
};

type SakugaRatingEl = HTMLElement & {
  value: number;
  disabled: boolean;
};

type SakugaToggleEl = HTMLElement & {
  checked: boolean;
  disabled: boolean;
  flip: () => void;
};

type SakugaToastEl = HTMLElement & {
  show: (text?: string) => void;
  hide: () => void;
  open: boolean;
};

type SakugaProgressEl = HTMLElement & {
  set: (n: number, instant?: boolean) => void;
  reset: () => void;
  value: number;
};

// Synchronize the live Sakuga canvas palette with KuroStream's Manga palette:
// #F2C230 (yellow) · #F2921D (orange) · #F24F13 (vermilion) · Pure Manga Black Ink
let appliedThemeMode: ThemeMode | null = null;

export function setSakugaThemeMode(mode: ThemeMode): void {
  if (typeof window === 'undefined') return;
  const fx = window.SakugaFX;
  if (!fx?.P) return;
  appliedThemeMode = mode;
  if (mode === 'dark') {
    fx.P.fill = '#faf6ec';
    fx.P.shade = '#141416';
    fx.P.line = '#F2C230';
    fx.P.accent = '#F24F13';
    fx.P.ink = '#000000';
    fx.P.sfx = ['#000000', '#F2C230'];
  } else {
    fx.P.fill = '#ffffff';
    fx.P.shade = '#27272a';
    fx.P.line = '#000000';
    fx.P.accent = '#F24F13';
    fx.P.ink = '#000000';
    fx.P.sfx = ['#000000', '#F2C230'];
  }
}

export function initSakugaTheme(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const desired: ThemeMode = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  if (appliedThemeMode === desired) return;
  setSakugaThemeMode(desired);
}

// Trigger crisp anime micro-VFX at any DOM element (e.g. upvotes, random pick, language toggle).
export function fireSakugaSpark(
  target: Element | null,
  kind: 'kira' | 'burst' | 'slash' | 'pon' | 'kachi' = 'kira',
): void {
  if (!target || typeof window === 'undefined') return;
  initSakugaTheme();
  const fx = window.SakugaFX;
  if (!fx) return;
  const c = fx.at(target);
  if (kind === 'kira') {
    fx.kira(c.x + c.w * 0.35, c.y - c.h * 0.35, { r: 12, life: 0.65 });
    fx.ticks(c.x, c.y - c.h * 0.4, { n: 3, r: 6, len: 12, dir: -Math.PI / 2, life: 0.4 });
  } else if (kind === 'burst') {
    fx.burst(c.x, c.y, { r: 34, spikes: 11, life: 0.32 });
    fx.shards(c.x, c.y, { n: 6, speed: 170, size: 5, arc: 6.28, life: 0.65 });
  } else if (kind === 'slash') {
    fx.slash(c.x, c.y, { len: 92, ang: -0.45, thick: 10, life: 0.38 });
    fx.puff(c.x + 10, c.y, { size: 7, n: 3, life: 0.5 });
  } else if (kind === 'pon') {
    fx.ticks(c.x, c.y, { n: 6, r: 14, len: 14, dir: -Math.PI / 2, fan: 0.9, life: 0.45 });
    fx.sfx('pon', c.x + 8, c.y - 44, { size: 84, rot: 0.08, life: 0.75, col: fx.P.sfx[0], edge: fx.P.sfx[1] });
  } else if (kind === 'kachi') {
    fx.ring(c.x, c.y, { rx: 20, ry: 6, life: 0.42, w: 2.5 });
    fx.sfx('kachi', c.x + 12, c.y - 38, { size: 78, rot: -0.08, life: 0.7, ...fx.hollow() });
  }
}

// Global toast broadcaster wired to the mounted <sakuga-toast> element.
let activeToastEl: SakugaToastEl | null = null;
export function showSakugaToast(message: string): void {
  initSakugaTheme();
  activeToastEl?.show(message);
}

export function SakugaToastHost({ duration = 2.6 }: { duration?: number }) {
  const ref = useRef<SakugaToastEl | null>(null);

  useEffect(() => {
    initSakugaTheme();
    activeToastEl = ref.current;
    return () => {
      if (activeToastEl === ref.current) activeToastEl = null;
    };
  }, []);

  return createElement('sakuga-toast', {
    ref,
    duration: String(duration),
    className: 'ks-sakuga-toast-host',
  });
}

export function SakugaButton({
  children,
  variant = 'primary',
  compact = false,
  disabled = false,
  type = 'button',
  onClick,
  actionRef,
  className = '',
  style,
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary';
  compact?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  onClick?: () => void;
  actionRef?: RefObject<SakugaButtonHandle | null>;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<SakugaButtonEl | null>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    initSakugaTheme();
    const el = ref.current;
    if (!el) return;
    if (actionRef) {
      actionRef.current = {
        done: (hold = 1.8) => el.done?.(hold),
        impact: () => el.impact?.(),
      };
    }
    const handleClick = () => {
      if (el.disabled) return;
      onClickRef.current?.();
    };
    el.addEventListener('click', handleClick);
    return () => {
      el.removeEventListener('click', handleClick);
      if (actionRef) actionRef.current = null;
    };
  }, [actionRef]);

  useEffect(() => {
    if (ref.current) ref.current.disabled = disabled;
  }, [disabled]);

  return createElement(
    'sakuga-button',
    {
      ref,
      variant: variant === 'secondary' ? 'secondary' : undefined,
      type,
      disabled: disabled ? '' : undefined,
      className: `ks-sk-btn ${compact ? 'is-compact' : ''} ${className}`.trim(),
      style,
    },
    children,
  );
}

export function SakugaTabs({
  label,
  options,
  value,
  onChange,
  compact = false,
  className = '',
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string, index: number) => void;
  compact?: boolean;
  className?: string;
}) {
  const ref = useRef<SakugaTabsEl | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const selectedIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  useEffect(() => {
    initSakugaTheme();
    const el = ref.current;
    if (!el) return;
    const handleChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ index: number; value: string }>).detail;
      if (detail) onChangeRef.current(detail.value, detail.index);
    };
    el.addEventListener('change', handleChange);
    return () => el.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el && el.selected !== selectedIdx) {
      el.selected = selectedIdx;
    }
  }, [selectedIdx]);

  return createElement(
    'sakuga-tabs',
    {
      ref,
      label,
      selected: String(selectedIdx),
      className: `ks-sk-tabs ${compact ? 'is-compact' : ''} ${className}`.trim(),
    },
    options.map((opt) =>
      createElement('option', { key: opt.value, value: opt.value }, opt.label),
    ),
  );
}

export function SakugaSlider({
  label,
  min = 0,
  max = 100,
  step = 1,
  value,
  unit = '%',
  width = 128,
  onInput,
  onChange,
  className = '',
}: {
  label: string;
  min?: number;
  max?: number;
  step?: number;
  value: number;
  unit?: string;
  width?: number;
  onInput?: (val: number) => void;
  onChange?: (val: number) => void;
  className?: string;
}) {
  const ref = useRef<SakugaSliderEl | null>(null);
  const onInputRef = useRef(onInput);
  const onChangeRef = useRef(onChange);
  onInputRef.current = onInput;
  onChangeRef.current = onChange;

  useEffect(() => {
    initSakugaTheme();
    const el = ref.current;
    if (!el) return;
    const handleInput = () => onInputRef.current?.(el.valueAsNumber);
    const handleChange = () => onChangeRef.current?.(el.valueAsNumber);
    el.addEventListener('input', handleInput);
    el.addEventListener('change', handleChange);
    return () => {
      el.removeEventListener('input', handleInput);
      el.removeEventListener('change', handleChange);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el && el.valueAsNumber !== value) {
      el.value = String(value);
    }
  }, [value]);

  return createElement('sakuga-slider', {
    ref,
    label,
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
    unit,
    className: `ks-sk-slider ${className}`.trim(),
    style: { '--sk-slider-width': `${width}px` } as CSSProperties,
  });
}

export function SakugaCheckbox({
  checked,
  disabled = false,
  onChange,
  children,
  compact = false,
  className = '',
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  const ref = useRef<SakugaCheckboxEl | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    initSakugaTheme();
    const el = ref.current;
    if (!el) return;
    const handleChange = () => onChangeRef.current(el.checked);
    el.addEventListener('change', handleChange);
    return () => el.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.checked !== checked) el.checked = checked;
    el.disabled = disabled;
  }, [checked, disabled]);

  return createElement(
    'sakuga-checkbox',
    {
      ref,
      checked: checked ? '' : undefined,
      disabled: disabled ? '' : undefined,
      className: `ks-sk-checkbox ${compact ? 'is-compact' : ''} ${className}`.trim(),
    },
    children,
  );
}

export function SakugaRating({
  label,
  value,
  onChange,
  compact = false,
  className = '',
}: {
  label: string;
  value: number;
  onChange: (score: number) => void;
  compact?: boolean;
  className?: string;
}) {
  const ref = useRef<SakugaRatingEl | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    initSakugaTheme();
    const el = ref.current;
    if (!el) return;
    const handleChange = () => onChangeRef.current(el.value);
    el.addEventListener('change', handleChange);
    return () => el.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el && el.value !== value) {
      el.value = value;
    }
  }, [value]);

  return createElement('sakuga-rating', {
    ref,
    label,
    value: String(value),
    className: `ks-sk-rating ${compact ? 'is-compact' : ''} ${className}`.trim(),
  });
}

export function SakugaTooltip({
  text,
  label = 'Help',
  children = '?',
  className = '',
}: {
  text: string;
  label?: string;
  children?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    initSakugaTheme();
  }, []);

  return createElement(
    'sakuga-tooltip',
    {
      ref,
      text,
      label,
      className: `ks-sk-tooltip ${className}`.trim(),
    },
    children,
  );
}

export function SakugaToggle({
  label,
  checked,
  onChange,
  className = '',
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  const ref = useRef<SakugaToggleEl | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    initSakugaTheme();
    const el = ref.current;
    if (!el) return;
    const handleChange = () => onChangeRef.current(el.checked);
    el.addEventListener('change', handleChange);
    return () => el.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el && el.checked !== checked) el.checked = checked;
  }, [checked]);

  return createElement('sakuga-toggle', {
    ref,
    label,
    checked: checked ? '' : undefined,
    className: `ks-sk-toggle ${className}`.trim(),
  });
}

export function SakugaProgress({
  label = 'Loading',
  value,
  width = 320,
  className = '',
}: {
  label?: string;
  value: number;
  width?: number;
  className?: string;
}) {
  const ref = useRef<SakugaProgressEl | null>(null);

  useEffect(() => {
    initSakugaTheme();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.set !== 'function') return;
    if (value <= 0) el.reset?.();
    else el.set(Math.max(0, Math.min(1, value)));
  }, [value]);

  return createElement('sakuga-progress', {
    ref,
    label,
    value: String(Math.max(0, Math.min(1, value))),
    className: `ks-sk-progress ${className}`.trim(),
    style: { '--sk-progress-width': `${width}px` } as CSSProperties,
  });
}

// Hand-painted Japanese manga SFX word art from sakuga-vfx/art/words/*.webp,
// tinted via CSS mask-image to match KuroStream's OLED neon-lime aesthetic.
export function SakugaWordArt({
  word,
  width = 84,
  tone = 'lime',
  rotate = -7,
  opacity = 0.85,
  className = '',
  style,
}: {
  word: SakugaWordName;
  width?: number;
  tone?: 'lime' | 'white' | 'subtle';
  rotate?: number;
  opacity?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const src = `/sakuga-vfx/art/words/${word}.webp`;
  const aspectRatios: Record<SakugaWordName, number> = {
    don: 520 / 297,
    gogo: 520 / 288,
    kachi: 520 / 295,
    pon: 520 / 297,
    shu: 520 / 266,
    zuza: 520 / 287,
  };
  const height = Math.round(width / aspectRatios[word]);

  return (
    <span
      aria-hidden="true"
      className={`ks-word-art is-${tone} ${className}`.trim()}
      style={{
        width,
        height,
        opacity,
        transform: `rotate(${rotate}deg)`,
        WebkitMaskImage: `url(${src})`,
        maskImage: `url(${src})`,
        ...style,
      }}
    />
  );
}

// Hand-drawn cel-inked SVG icons matching Sakuga VFX's bold rounded line aesthetic.
export function SakugaIcon({
  name,
  size = 16,
  color = 'currentColor',
}: {
  name: SakugaIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 2.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    style: { flexShrink: 0, display: 'inline-block' },
  };

  switch (name) {
    case 'play':
      return (
        <svg {...common}>
          <path d="M6.5 4.8L20 12L6.5 19.2Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M3 7.5L4.4 6M3 16.5L4.4 18" />
        </svg>
      );
    case 'star':
      return (
        <svg {...common}>
          <path
            d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"
            fill="currentColor"
            fillOpacity="0.25"
          />
        </svg>
      );
    case 'burst':
      return (
        <svg {...common}>
          <path
            d="M12 2l2.2 5.4L20 5l-3.2 5.2L22 13l-5.8 1.5L18 20l-5.3-3.1L9.5 22l-.8-5.9L3 16.5l3.8-4.5L3 7.5l5.8.6z"
            fill="currentColor"
            fillOpacity="0.2"
          />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <path d="M3.5 12.5l5.2 5.2L20.5 5.8" strokeWidth={3.2} />
        </svg>
      );
    case 'bookmark':
      return (
        <svg {...common}>
          <path
            d="M6 3.5h12v17.2l-6-4.1-6 4.1z"
            fill="currentColor"
            fillOpacity="0.2"
          />
          <path d="M10 8.5h4" />
        </svg>
      );
    case 'spark':
      return (
        <svg {...common}>
          <path
            d="M12 2.5C12.7 8 16 11.3 21.5 12C16 12.7 12.7 16 12 21.5C11.3 16 8 12.7 2.5 12C8 11.3 11.3 8 12 2.5Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
        </svg>
      );
    case 'slash':
      return (
        <svg {...common}>
          <path d="M4 19.5C8.5 11.5 13 7 20.5 4C16.5 10.5 12 15.5 4 19.5Z" fill="currentColor" fillOpacity="0.25" />
          <path d="M16.5 15l3 3M5.5 6.5l2.5 2.5" />
        </svg>
      );
    case 'plug':
      return (
        <svg {...common}>
          <path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8zM12 17v4" fill="currentColor" fillOpacity="0.16" />
        </svg>
      );
    case 'sound':
      return (
        <svg {...common}>
          <path d="M4 9.5h4l5-4.5v14l-5-4.5H4z" fill="currentColor" fillOpacity="0.2" />
          <path d="M16.5 8.5c1.8 1.8 1.8 5.2 0 7M19.5 6c3 3 3 9 0 12" />
        </svg>
      );
    case 'dice':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="currentColor" fillOpacity="0.15" />
          <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" />
          <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...common}>
          <path
            d="M4 5.5h16v11h-9l-4.5 3.5v-3.5H4z"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d="M8.5 10.5h7" />
        </svg>
      );
    case 'schedule':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="currentColor" fillOpacity="0.14" />
          <path d="M8 2.8v4M16 2.8v4M3.5 10h17M9 14.5l2 2 4-3.8" />
        </svg>
      );
  }
}
