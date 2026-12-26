export interface AnsiStyle {
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface AnsiSegment {
  text: string;
  style: AnsiStyle;
}

const ANSI_FG_COLORS: Record<number, string> = {
  30: '#1e293b',
  31: '#ef4444',
  32: '#22c55e',
  33: '#eab308',
  34: '#60a5fa',
  35: '#c084fc',
  36: '#22d3ee',
  37: '#e2e8f0',
  90: '#94a3b8',
  91: '#f87171',
  92: '#4ade80',
  93: '#facc15',
  94: '#93c5fd',
  95: '#e879f9',
  96: '#67e8f9',
  97: '#ffffff',
};

const ANSI_BG_COLORS: Record<number, string> = {
  40: '#0f172a',
  41: '#991b1b',
  42: '#166534',
  43: '#854d0e',
  44: '#1e40af',
  45: '#6b21a8',
  46: '#155e75',
  47: '#cbd5e1',
  100: '#334155',
  101: '#dc2626',
  102: '#16a34a',
  103: '#ca8a04',
  104: '#2563eb',
  105: '#9333ea',
  106: '#0891b2',
  107: '#f8fafc',
};

// eslint-disable-next-line no-control-regex
const ANSI_SGR_RE = /\x1b\[([0-9;]*)m/g;

/**
 * Parses ANSI SGR escape sequences for a single line.
 * Each line starts with a clean default style so styles NEVER leak across lines or into prompts.
 */
export function parseAnsiSegments(text: string): AnsiSegment[] {
  if (!text.includes('\x1b[')) {
    return [{ text, style: {} }];
  }

  const segments: AnsiSegment[] = [];
  let currentStyle: AnsiStyle = {};
  let lastIndex = 0;
  ANSI_SGR_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = ANSI_SGR_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        style: { ...currentStyle },
      });
    }

    const rawCodes = match[1];
    const codes = rawCodes === '' ? [0] : rawCodes.split(';').map((c) => Number(c || 0));

    for (const code of codes) {
      if (code === 0) {
        currentStyle = {};
      } else if (code === 1) {
        currentStyle.bold = true;
      } else if (code === 2) {
        currentStyle.dim = true;
      } else if (code === 3) {
        currentStyle.italic = true;
      } else if (code === 4) {
        currentStyle.underline = true;
      } else if (code === 22) {
        currentStyle.bold = false;
        currentStyle.dim = false;
      } else if (code === 23) {
        currentStyle.italic = false;
      } else if (code === 24) {
        currentStyle.underline = false;
      } else if (code === 39) {
        delete currentStyle.fg;
      } else if (code === 49) {
        delete currentStyle.bg;
      } else if (ANSI_FG_COLORS[code]) {
        currentStyle.fg = ANSI_FG_COLORS[code];
      } else if (ANSI_BG_COLORS[code]) {
        currentStyle.bg = ANSI_BG_COLORS[code];
      }
    }

    lastIndex = ANSI_SGR_RE.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      text: text.slice(lastIndex),
      style: { ...currentStyle },
    });
  }

  return segments.length > 0 ? segments : [{ text: '', style: {} }];
}

export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}
