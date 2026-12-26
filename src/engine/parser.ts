export interface ParsedCommand {
  raw: string;
  command: string;
  args: string[];
  isSudo: boolean;
}

export function tokenizeCommandLine(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const tokens = tokenizeCommandLine(trimmed);
  if (tokens.length === 0) return null;

  if (tokens[0] === 'sudo') {
    if (tokens.length === 1) {
      return { raw: trimmed, command: 'sudo', args: [], isSudo: false };
    }
    return {
      raw: trimmed,
      command: tokens[1],
      args: tokens.slice(2),
      isSudo: true,
    };
  }

  return {
    raw: trimmed,
    command: tokens[0],
    args: tokens.slice(1),
    isSudo: false,
  };
}
