export type SudoMode = 'exec' | 'list' | 'shell' | 'invalidate' | 'validate' | 'help';

export interface ParsedCommand {
  raw: string;
  command: string;
  args: string[];
  isSudo: boolean;
  sudoMode?: SudoMode;
  sudoAsUser?: string;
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

/** Strips unquoted stderr redirections like `2>/dev/null` or `2>&1` from tokenized args. */
function stripStderrRedirects(raw: string, tokens: string[]): string[] {
  if (!raw.includes('2>')) return tokens;
  const cleaned: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '2>/dev/null' || tok === '2>&1') {
      continue;
    }
    if (tok === '2>' && tokens[i + 1] === '/dev/null') {
      i += 1;
      continue;
    }
    cleaned.push(tok);
  }
  return cleaned;
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const rawTokens = tokenizeCommandLine(trimmed);
  const tokens = stripStderrRedirects(trimmed, rawTokens);
  if (tokens.length === 0) return null;

  if (tokens[0] === 'sudo') {
    if (tokens.length === 1) {
      return { raw: trimmed, command: 'sudo', args: [], isSudo: false };
    }

    let idx = 1;
    let sudoAsUser: string | undefined;
    let sudoMode: SudoMode = 'exec';

    while (idx < tokens.length) {
      const tok = tokens[idx];
      if (tok === '--') {
        idx += 1;
        break;
      }
      if (tok === '-h' || tok === '--help') {
        return {
          raw: trimmed,
          command: 'sudo',
          args: ['--help'],
          isSudo: false,
          sudoMode: 'help',
        };
      }
      if (tok === '-l' || tok === '--list') {
        sudoMode = 'list';
        idx += 1;
        continue;
      }
      if (tok === '-i' || tok === '--login' || tok === '-s' || tok === '--shell') {
        sudoMode = 'shell';
        idx += 1;
        continue;
      }
      if (tok === '-k' || tok === '-K' || tok === '--reset-timestamp' || tok === '--remove-timestamp') {
        return {
          raw: trimmed,
          command: 'sudo',
          args: [tok],
          isSudo: false,
          sudoMode: 'invalidate',
        };
      }
      if (tok === '-v' || tok === '--validate') {
        sudoMode = 'validate';
        idx += 1;
        continue;
      }
      if (tok === '-u' || tok === '--user') {
        sudoAsUser = tokens[idx + 1] ?? 'root';
        idx += 2;
        continue;
      }
      if (tok.startsWith('-u') && tok.length > 2) {
        sudoAsUser = tok.slice(2);
        idx += 1;
        continue;
      }
      if (tok.startsWith('--user=')) {
        sudoAsUser = tok.slice('--user='.length) || 'root';
        idx += 1;
        continue;
      }
      if (tok === '-n' || tok === '-E' || tok === '-H') {
        idx += 1;
        continue;
      }
      break;
    }

    if (sudoMode === 'list' || sudoMode === 'shell' || sudoMode === 'validate') {
      if (idx >= tokens.length) {
        return {
          raw: trimmed,
          command: 'sudo',
          args: [],
          isSudo: true,
          sudoMode,
          sudoAsUser,
        };
      }
    }

    if (idx >= tokens.length) {
      return { raw: trimmed, command: 'sudo', args: [], isSudo: false };
    }

    return {
      raw: trimmed,
      command: tokens[idx],
      args: tokens.slice(idx + 1),
      isSudo: true,
      sudoMode: 'exec',
      sudoAsUser,
    };
  }

  return {
    raw: trimmed,
    command: tokens[0],
    args: tokens.slice(1),
    isSudo: false,
  };
}
