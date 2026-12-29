import { ServerId } from './types';

export type TerminalTinselPreset =
  | 'current'
  | 'other'
  | 'main'
  | 'lib'
  | 'cs30'
  | 'red'
  | 'green'
  | 'blue'
  | 'cyan'
  | 'purple'
  | 'silver'
  | 'gold';

export interface TinselPalette {
  id: string;
  label: string;
  cordDark: string;
  cordDash: string;
  under: [string, string, string, string, string];
  mid: [string, string, string, string, string, string];
  wisp: [string, string, string, string];
  starFills: string[];
  starStrokeDark: string;
  starStrokeLight: string;
  stemColor: string;
  glintColor: string;
}

export const GOLD_UNDER_COLORS = [
  '#471f08',
  '#5c290c',
  '#733510',
  '#8a4114',
  '#a14e19',
] as const;

export const GOLD_MID_COLORS = [
  '#b55d1c',
  '#c96e22',
  '#d98229',
  '#e59936',
  '#eeae4a',
  '#f5c266',
] as const;

export const GOLD_WISP_COLORS = [
  '#f7d082',
  '#fae0a6',
  '#fdedca',
  '#fff8e8',
] as const;

// Main portal warm amber-copper gold (H ~ 32 deg, complement to royal navy #294668)
const MAIN_GOLD_PALETTE: TinselPalette = {
  id: 'main',
  label: 'portal gold (main site)',
  cordDark: '#3f1b07',
  cordDash: '#e59936',
  under: ['#471f08', '#5c290c', '#733510', '#8a4114', '#a14e19'],
  mid: ['#b55d1c', '#c96e22', '#d98229', '#e59936', '#eeae4a', '#f5c266'],
  wisp: ['#f7d082', '#fae0a6', '#fdedca', '#fff8e8'],
  starFills: ['#f5c266', '#d98229', '#e59936', '#fae0a6', '#eeae4a', '#c96e22', '#fff4d6'],
  starStrokeDark: '#3d1906',
  starStrokeLight: '#612c0d',
  stemColor: '#a8551a',
  glintColor: 'rgba(255, 246, 228, 0.78)',
};

// LIB-WEB-01 golden-angle (215 + 137.5 = 352.5 deg) deep crimson / ruby-garnet palette
const LIB_CRIMSON_PALETTE: TinselPalette = {
  id: 'lib',
  label: 'ruby garnet (LIB-WEB-01 golden ratio)',
  cordDark: '#3b0712',
  cordDash: '#e11d48',
  under: ['#450713', '#5c0b1c', '#751126', '#8f1630', '#a81c3b'],
  mid: ['#be123c', '#d11c48', '#e11d48', '#f43f5e', '#fb7185', '#fda4af'],
  wisp: ['#fda4af', '#fecdd3', '#ffe4e6', '#fff1f2'],
  starFills: ['#fda4af', '#e11d48', '#f43f5e', '#fecdd3', '#fb7185', '#be123c', '#fff1f2'],
  starStrokeDark: '#450713',
  starStrokeLight: '#6b1025',
  stemColor: '#9f1239',
  glintColor: 'rgba(255, 241, 242, 0.82)',
};

// CS30 golden-angle (43 + 137.5 = 180.5 deg) ice-frost cyan palette
const CS30_CYAN_PALETTE: TinselPalette = {
  id: 'cs30',
  label: 'ice cyan (CS30 golden ratio)',
  cordDark: '#062c38',
  cordDash: '#22d3ee',
  under: ['#062834', '#083645', '#0b475a', '#0e5870', '#126b87'],
  mid: ['#0891b2', '#06a6c9', '#06b6d4', '#22d3ee', '#67e8f9', '#a5f3fc'],
  wisp: ['#a5f3fc', '#cffafe', '#e0f2fe', '#f0fdfa'],
  starFills: ['#67e8f9', '#06b6d4', '#22d3ee', '#cffafe', '#38bdf8', '#0891b2', '#f0fdfa'],
  starStrokeDark: '#062834',
  starStrokeLight: '#0e4a5c',
  stemColor: '#0e7490',
  glintColor: 'rgba(236, 254, 255, 0.85)',
};

const GREEN_PALETTE: TinselPalette = {
  id: 'green',
  label: 'pine emerald',
  cordDark: '#052e16',
  cordDash: '#22c55e',
  under: ['#052e16', '#093e1f', '#0d5029', '#116334', '#15803d'],
  mid: ['#16a34a', '#1db954', '#22c55e', '#4ade80', '#6ee7b7', '#86efac'],
  wisp: ['#bbf7d0', '#dcfce7', '#ecfdf5', '#f0fdf4'],
  starFills: ['#86efac', '#22c55e', '#4ade80', '#bbf7d0', '#34d399', '#16a34a', '#f0fdf4'],
  starStrokeDark: '#052e16',
  starStrokeLight: '#14532d',
  stemColor: '#15803d',
  glintColor: 'rgba(240, 253, 244, 0.82)',
};

const BLUE_PALETTE: TinselPalette = {
  id: 'blue',
  label: 'winter cobalt',
  cordDark: '#0f1f4a',
  cordDash: '#3b82f6',
  under: ['#0f1f4a', '#152b63', '#1a387d', '#1e4699', '#2555b5'],
  mid: ['#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#7dd3fc', '#93c5fd'],
  wisp: ['#bfdbfe', '#dbeafe', '#e0f2fe', '#eff6ff'],
  starFills: ['#93c5fd', '#3b82f6', '#60a5fa', '#bfdbfe', '#7dd3fc', '#2563eb', '#eff6ff'],
  starStrokeDark: '#0f1f4a',
  starStrokeLight: '#1e3a8a',
  stemColor: '#1d4ed8',
  glintColor: 'rgba(239, 246, 255, 0.84)',
};

const PURPLE_PALETTE: TinselPalette = {
  id: 'purple',
  label: 'amethyst violet',
  cordDark: '#260d4d',
  cordDash: '#a855f7',
  under: ['#260d4d', '#341466', '#431b80', '#54239c', '#6b21a8'],
  mid: ['#7e22ce', '#9333ea', '#a855f7', '#c084fc', '#d8b4fe', '#e9d5ff'],
  wisp: ['#e9d5ff', '#f3e8ff', '#fae8ff', '#faf5ff'],
  starFills: ['#d8b4fe', '#a855f7', '#c084fc', '#f3e8ff', '#e879f9', '#7e22ce', '#faf5ff'],
  starStrokeDark: '#260d4d',
  starStrokeLight: '#4c1d95',
  stemColor: '#7e22ce',
  glintColor: 'rgba(250, 245, 255, 0.84)',
};

const SILVER_PALETTE: TinselPalette = {
  id: 'silver',
  label: 'chrome silver',
  cordDark: '#1e293b',
  cordDash: '#cbd5e1',
  under: ['#1e293b', '#2b394e', '#394961', '#475569', '#5a6a80'],
  mid: ['#64748b', '#7b8ba1', '#94a3b8', '#cbd5e1', '#e2e8f0', '#f1f5f9'],
  wisp: ['#e2e8f0', '#f1f5f9', '#f8fafc', '#ffffff'],
  starFills: ['#e2e8f0', '#94a3b8', '#cbd5e1', '#f8fafc', '#f1f5f9', '#64748b', '#ffffff'],
  starStrokeDark: '#1e293b',
  starStrokeLight: '#334155',
  stemColor: '#475569',
  glintColor: 'rgba(255, 255, 255, 0.9)',
};

function hsl(h: number, s: number, l: number): string {
  const normH = ((h % 360) + 360) % 360;
  return `hsl(${Math.round(normH)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  let r: number;
  let g: number;
  let b: number;
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16) / 255;
    g = parseInt(clean[1] + clean[1], 16) / 255;
    b = parseInt(clean[2] + clean[2], 16) / 255;
  } else if (/^[0-9a-f]{6}$/i.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16) / 255;
    g = parseInt(clean.slice(2, 4), 16) / 255;
    b = parseInt(clean.slice(4, 6), 16) / 255;
  } else {
    return null;
  }
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l: l * 100 };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

export function buildPaletteFromHex(hex: string): TinselPalette {
  const parsed = hexToHsl(hex);
  if (!parsed) return MAIN_GOLD_PALETTE;
  const { h, s } = parsed;
  const sat = s < 12 ? 8 : Math.max(45, Math.min(90, s));
  const wispSat = s < 12 ? 10 : Math.min(92, sat + 6);
  const normalizedHex = hex.trim().startsWith('#') ? hex.trim().toLowerCase() : `#${hex.trim().toLowerCase()}`;
  return {
    id: normalizedHex,
    label: `custom (${normalizedHex})`,
    cordDark: hsl(h, sat * 0.75, 13),
    cordDash: hsl(h, sat, 56),
    under: [
      hsl(h, sat * 0.8, 15),
      hsl(h, sat * 0.82, 20),
      hsl(h, sat * 0.85, 25),
      hsl(h, sat * 0.88, 30),
      hsl(h, sat * 0.9, 36),
    ],
    mid: [
      hsl(h, sat, 41),
      hsl(h, sat, 47),
      hsl(h, sat, 53),
      hsl(h, sat, 60),
      hsl(h, wispSat, 67),
      hsl(h, wispSat, 74),
    ],
    wisp: [
      hsl(h, wispSat, 78),
      hsl(h, wispSat, 84),
      hsl(h, wispSat * 0.85, 90),
      hsl(h, wispSat * 0.65, 95),
    ],
    starFills: [
      hsl(h, wispSat, 74),
      hsl(h, sat, 53),
      hsl(h, sat, 60),
      hsl(h, wispSat, 84),
      hsl(h, wispSat, 67),
      hsl(h, sat, 47),
      hsl(h, wispSat * 0.65, 94),
    ],
    starStrokeDark: hsl(h, sat * 0.75, 14),
    starStrokeLight: hsl(h, sat * 0.85, 24),
    stemColor: hsl(h, sat * 0.9, 35),
    glintColor: 'rgba(255, 255, 255, 0.84)',
  };
}

export function resolveTerminalTinselPalette(
  colorMode: string | undefined,
  serverId: ServerId
): TinselPalette {
  const key = (colorMode || 'current').trim().toLowerCase();
  if (key === 'current' || key === 'auto' || key === 'default' || key === 'self') {
    return serverId === 'BKUW300PS345672' ? CS30_CYAN_PALETTE : LIB_CRIMSON_PALETTE;
  }
  if (key === 'other' || key === 'swap' || key === 'alt') {
    return serverId === 'BKUW300PS345672' ? LIB_CRIMSON_PALETTE : CS30_CYAN_PALETTE;
  }
  if (key === 'main' || key === 'home' || key === 'portal' || key === 'gold') {
    return {
      ...MAIN_GOLD_PALETTE,
      id: key === 'gold' ? 'gold' : 'main',
      label: key === 'gold' ? 'amber gold' : MAIN_GOLD_PALETTE.label,
    };
  }
  if (key === 'lib' || key === 'wcpl' || key === 'red' || key === 'crimson' || key === 'ruby') {
    return {
      ...LIB_CRIMSON_PALETTE,
      id: key,
      label: key === 'lib' || key === 'wcpl' ? LIB_CRIMSON_PALETTE.label : 'crimson ruby',
    };
  }
  if (key === 'cs30' || key === 'ecorp' || key === 'cyan' || key === 'ice') {
    return {
      ...CS30_CYAN_PALETTE,
      id: key,
      label: key === 'cs30' || key === 'ecorp' ? CS30_CYAN_PALETTE.label : 'ice cyan',
    };
  }
  if (key === 'green' || key === 'emerald') return GREEN_PALETTE;
  if (key === 'blue' || key === 'cobalt') return BLUE_PALETTE;
  if (key === 'purple' || key === 'violet') return PURPLE_PALETTE;
  if (key === 'silver' || key === 'white') return SILVER_PALETTE;
  if (key.startsWith('#') && hexToHsl(key)) {
    return buildPaletteFromHex(key);
  }
  return serverId === 'BKUW300PS345672' ? CS30_CYAN_PALETTE : LIB_CRIMSON_PALETTE;
}

export function remapStrandColor(
  baseColor: string,
  layer: 'under' | 'mid' | 'wisp',
  palette: TinselPalette
): string {
  if (layer === 'under') {
    const idx = GOLD_UNDER_COLORS.indexOf(baseColor as (typeof GOLD_UNDER_COLORS)[number]);
    return palette.under[idx >= 0 ? idx : 0];
  }
  if (layer === 'mid') {
    const idx = GOLD_MID_COLORS.indexOf(baseColor as (typeof GOLD_MID_COLORS)[number]);
    return palette.mid[idx >= 0 ? idx : 2];
  }
  const idx = GOLD_WISP_COLORS.indexOf(baseColor as (typeof GOLD_WISP_COLORS)[number]);
  return palette.wisp[idx >= 0 ? idx : 1];
}

export type TinselCommandAction =
  | { action: 'toggle' }
  | { action: 'on' }
  | { action: 'off' }
  | { action: 'set-color'; color: string }
  | { action: 'error'; message: string };

const COLOR_ALIASES: Record<string, string> = {
  main: 'main',
  home: 'main',
  portal: 'main',
  current: 'current',
  auto: 'current',
  default: 'current',
  self: 'current',
  other: 'other',
  swap: 'other',
  alt: 'other',
  lib: 'lib',
  wcpl: 'lib',
  cs30: 'cs30',
  ecorp: 'cs30',
  gold: 'gold',
  red: 'red',
  crimson: 'red',
  ruby: 'red',
  green: 'green',
  emerald: 'green',
  blue: 'blue',
  cobalt: 'blue',
  cyan: 'cyan',
  ice: 'cyan',
  purple: 'purple',
  violet: 'purple',
  silver: 'silver',
  white: 'silver',
};

export function parseTinselCommandArgs(args: string[]): TinselCommandAction {
  if (args.length === 0) {
    return { action: 'toggle' };
  }
  if (args.length > 1) {
    return {
      action: 'error',
      message: 'Usage: tinsel [main|current|other|red|green|blue|cyan|purple|silver|gold|#hex|off]',
    };
  }
  const raw = args[0].trim().toLowerCase();
  if (raw === 'off' || raw === 'disable' || raw === 'hide' || raw === '0') {
    return { action: 'off' };
  }
  if (raw === 'on' || raw === 'enable' || raw === 'show' || raw === '1') {
    return { action: 'on' };
  }
  if (raw in COLOR_ALIASES) {
    return { action: 'set-color', color: COLOR_ALIASES[raw] };
  }
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
    return { action: 'set-color', color: raw };
  }
  return {
    action: 'error',
    message: `tinsel: unknown color or option '${args[0]}'. Try: main, current, other, red, green, blue, cyan, purple, silver, gold, #hex, off.`,
  };
}
