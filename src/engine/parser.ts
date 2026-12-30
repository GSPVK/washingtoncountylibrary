export type SudoMode = 'exec' | 'list' | 'shell' | 'invalidate' | 'validate' | 'help';

export interface ParsedCommand {
  raw: string;
  command: string;
  args: string[];
  isSudo: boolean;
  sudoMode?: SudoMode;
  sudoAsUser?: string;
  suppressStdout?: boolean;
  suppressStderr?: boolean;
  mergeStderrToStdout?: boolean;
}

interface TokenWithMeta {
  value: string;
  quoted: boolean;
}

function tokenizeWithMeta(input: string): TokenWithMeta[] {
  const tokens: TokenWithMeta[] = [];
  let current = '';
  let currentQuoted = false;
  let hasToken = false;
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      if (quote === '"' && ch !== '"' && ch !== '\\' && ch !== '$' && ch !== '`') {
        current += `\\${ch}`;
      } else {
        current += ch;
      }
      currentQuoted = true;
      hasToken = true;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      hasToken = true;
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
      currentQuoted = true;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push({ value: current, quoted: currentQuoted });
        current = '';
        currentQuoted = false;
        hasToken = false;
      }
      continue;
    }
    current += ch;
    hasToken = true;
  }

  if (hasToken) {
    tokens.push({ value: current, quoted: currentQuoted });
  }
  return tokens;
}

export function tokenizeCommandLine(input: string): string[] {
  return tokenizeWithMeta(input).map((t) => t.value);
}

interface ExtractedRedirects {
  tokens: string[];
  suppressStdout: boolean;
  suppressStderr: boolean;
  mergeStderrToStdout: boolean;
}

/** Strips unquoted `/dev/null` or `2>&1` redirections and records stream flags. */
function extractNullRedirects(raw: string, rawTokens: TokenWithMeta[]): ExtractedRedirects {
  if (!raw.includes('>')) {
    return {
      tokens: rawTokens.map((t) => t.value),
      suppressStdout: false,
      suppressStderr: false,
      mergeStderrToStdout: false,
    };
  }

  let suppressStdout = false;
  let suppressStderr = false;
  let mergeStderrToStdout = false;
  const cleaned: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (!tok.quoted) {
      if (tok.value === '2>/dev/null') {
        suppressStderr = true;
        mergeStderrToStdout = false;
        continue;
      }
      if (tok.value === '>/dev/null' || tok.value === '1>/dev/null') {
        suppressStdout = true;
        continue;
      }
      if (tok.value === '&>/dev/null') {
        suppressStdout = true;
        suppressStderr = true;
        mergeStderrToStdout = false;
        continue;
      }
      if (tok.value === '2>&1') {
        if (suppressStdout) {
          suppressStderr = true;
          mergeStderrToStdout = false;
        } else {
          suppressStderr = false;
          mergeStderrToStdout = true;
        }
        continue;
      }
      const next = rawTokens[i + 1];
      if (next && !next.quoted && next.value === '/dev/null') {
        if (tok.value === '2>') {
          suppressStderr = true;
          mergeStderrToStdout = false;
          i += 1;
          continue;
        }
        if (tok.value === '>' || tok.value === '1>') {
          suppressStdout = true;
          i += 1;
          continue;
        }
        if (tok.value === '&>') {
          suppressStdout = true;
          suppressStderr = true;
          mergeStderrToStdout = false;
          i += 1;
          continue;
        }
      }
    }
    cleaned.push(tok.value);
  }

  return { tokens: cleaned, suppressStdout, suppressStderr, mergeStderrToStdout };
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const rawTokens = tokenizeWithMeta(trimmed);
  const { tokens, suppressStdout, suppressStderr, mergeStderrToStdout } = extractNullRedirects(
    trimmed,
    rawTokens
  );
  if (tokens.length === 0) return null;

  const redirectFlags = {
    ...(suppressStdout ? { suppressStdout: true } : {}),
    ...(suppressStderr ? { suppressStderr: true } : {}),
    ...(mergeStderrToStdout ? { mergeStderrToStdout: true } : {}),
  };

  if (tokens[0] === 'sudo') {
    if (tokens.length === 1) {
      return { raw: trimmed, command: 'sudo', args: [], isSudo: false, ...redirectFlags };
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
          ...redirectFlags,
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
          ...redirectFlags,
        };
      }
      if (tok === '-v' || tok === '--validate') {
        sudoMode = 'validate';
        idx += 1;
        continue;
      }
      if (tok === '-u' || tok === '--user') {
        sudoAsUser = tokens[idx + 1] ?? '';
        idx += 2;
        continue;
      }
      if (tok.startsWith('-u') && tok.length > 2) {
        sudoAsUser = tok.slice(2);
        idx += 1;
        continue;
      }
      if (tok.startsWith('--user=')) {
        sudoAsUser = tok.slice('--user='.length);
        idx += 1;
        continue;
      }
      if (tok === '-n' || tok === '-E' || tok === '-H') {
        idx += 1;
        continue;
      }
      break;
    }

    if (sudoAsUser === '') {
      return {
        raw: trimmed,
        command: 'sudo',
        args: [],
        isSudo: true,
        sudoMode: 'exec',
        sudoAsUser: '',
        ...redirectFlags,
      };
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
          ...redirectFlags,
        };
      }
    }

    if (idx >= tokens.length) {
      return { raw: trimmed, command: 'sudo', args: [], isSudo: false, ...redirectFlags };
    }

    return {
      raw: trimmed,
      command: tokens[idx],
      args: tokens.slice(idx + 1),
      isSudo: true,
      sudoMode: 'exec',
      sudoAsUser,
      ...redirectFlags,
    };
  }

  return {
    raw: trimmed,
    command: tokens[0],
    args: tokens.slice(1),
    isSudo: false,
    ...redirectFlags,
  };
}
