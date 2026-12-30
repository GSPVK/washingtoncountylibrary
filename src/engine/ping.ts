export interface PingTargetSpec {
  hostLabel: string;
  ip: string;
  ttl: number;
  minMs: number;
  maxMs: number;
  loss?: boolean;
  note?: string;
}

export interface PingLaunchSpec {
  target: PingTargetSpec;
  /** null = continuous until Ctrl+C */
  count: number | null;
}

export type PingParseResult =
  | { ok: true; host: string; count: number | null }
  | { ok: false; error: string };

export type PingResolveResult =
  | { ok: true; spec: PingTargetSpec }
  | { ok: false; error: string };

export function parsePingArgs(args: string[]): PingParseResult {
  let count: number | null = null;
  let host = '';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-c') {
      const next = args[i + 1];
      if (!next || !/^\d+$/.test(next) || Number(next) <= 0) {
        return {
          ok: false,
          error: `ping: invalid count of packets to transmit: '${next ?? ''}'`,
        };
      }
      count = Math.min(100, Number(next));
      i += 1;
    } else if (arg.startsWith('-c') && arg.length > 2) {
      const rawNum = arg.slice(2);
      if (!/^\d+$/.test(rawNum) || Number(rawNum) <= 0) {
        return {
          ok: false,
          error: `ping: invalid count of packets to transmit: '${rawNum}'`,
        };
      }
      count = Math.min(100, Number(rawNum));
    } else if (arg.startsWith('-')) {
      return {
        ok: false,
        error: `ping: invalid option -- '${arg.replace(/^-+/, '')}'`,
      };
    } else if (!host) {
      host = arg;
    } else {
      return { ok: false, error: `ping: unexpected operand '${arg}'` };
    }
  }

  if (!host) {
    return { ok: false, error: 'Usage: ping [-c count] <host>' };
  }

  return { ok: true, host, count };
}

export function resolvePingTarget(rawHost: string): PingResolveResult {
  const clean = rawHost.trim();
  const lower = clean.toLowerCase();

  if (lower === 'localhost' || lower === '127.0.0.1') {
    return {
      ok: true,
      spec: { hostLabel: clean, ip: '127.0.0.1', ttl: 64, minMs: 0.031, maxMs: 0.062 },
    };
  }
  if (lower === '1.1.1.1') {
    return {
      ok: true,
      spec: { hostLabel: '1.1.1.1', ip: '1.1.1.1', ttl: 57, minMs: 9.2, maxMs: 14.8 },
    };
  }
  if (lower === '8.8.8.8' || lower === '8.8.4.4') {
    return {
      ok: true,
      spec: { hostLabel: lower, ip: lower, ttl: 118, minMs: 12.1, maxMs: 18.9 },
    };
  }
  if (lower === 'google.com' || lower === 'www.google.com') {
    return {
      ok: true,
      spec: { hostLabel: lower, ip: '142.250.185.78', ttl: 116, minMs: 13.4, maxMs: 21.2 },
    };
  }
  if (lower === 'yandex.ru' || lower === 'www.yandex.ru' || lower === 'ya.ru') {
    return {
      ok: true,
      spec: { hostLabel: lower, ip: '77.88.55.242', ttl: 55, minMs: 28.3, maxMs: 38.6 },
    };
  }
  if (lower === 'github.com' || lower === 'www.github.com') {
    return {
      ok: true,
      spec: { hostLabel: lower, ip: '140.82.121.4', ttl: 54, minMs: 19.2, maxMs: 27.5 },
    };
  }
  if (lower === 'cloudflare.com' || lower === 'www.cloudflare.com') {
    return {
      ok: true,
      spec: { hostLabel: lower, ip: '104.16.132.229', ttl: 57, minMs: 9.8, maxMs: 15.2 },
    };
  }
  if (
    lower === '10.30.14.30' ||
    lower === 'cs30' ||
    lower === 'cs30.ecorp.internal' ||
    lower === 'bkuw300ps345672'
  ) {
    return {
      ok: true,
      spec: { hostLabel: clean, ip: '10.30.14.30', ttl: 63, minMs: 3.8, maxMs: 4.5 },
    };
  }
  if (
    lower === '10.12.4.18' ||
    lower === 'lib-web-01' ||
    lower === 'lib-web-01.wcpl.local'
  ) {
    return {
      ok: true,
      spec: { hostLabel: clean, ip: '10.12.4.18', ttl: 64, minMs: 0.042, maxMs: 0.089 },
    };
  }
  if (lower === '10.30.0.1' || lower === 'ecorp-gw-wcpl.internal') {
    return {
      ok: true,
      spec: { hostLabel: clean, ip: '10.30.0.1', ttl: 63, minMs: 1.4, maxMs: 2.3 },
    };
  }
  if (lower === '10.30.0.18') {
    return {
      ok: true,
      spec: { hostLabel: clean, ip: '10.30.0.18', ttl: 64, minMs: 0.055, maxMs: 0.112 },
    };
  }
  if (lower.includes('allsafe')) {
    return {
      ok: true,
      spec: {
        hostLabel: clean,
        ip: '198.51.100.14',
        ttl: 56,
        minMs: 10.6,
        maxMs: 13.4,
        note: '# note: retainer active — night shift ticket queue silent since 02:14',
      },
    };
  }
  if (lower.includes('steelmountain')) {
    return {
      ok: true,
      spec: {
        hostLabel: clean,
        ip: '203.0.113.72',
        ttl: 0,
        minMs: 0,
        maxMs: 0,
        loss: true,
        note: '# note: offline tape facility — climate control telemetry not exposed externally',
      },
    };
  }
  if (lower.includes('evilcorp') || lower.includes('e-corp')) {
    return {
      ok: true,
      spec: { hostLabel: clean, ip: '192.0.2.30', ttl: 52, minMs: 6.6, maxMs: 6.7 },
    };
  }
  if (lower.includes('fsociety')) {
    return { ok: false, error: `ping: ${clean}: Name or service not known` };
  }

  return { ok: false, error: `ping: unknown host ${clean}` };
}

export function formatPingHeader(spec: PingTargetSpec): string {
  return `PING ${spec.hostLabel} (${spec.ip}) 56(84) bytes of data.`;
}

export function samplePingRtt(spec: PingTargetSpec, rng: () => number = Math.random): number {
  const raw = spec.minMs + rng() * (spec.maxMs - spec.minMs);
  return spec.ip === '127.0.0.1'
    ? Math.round(raw * 1000) / 1000
    : Math.round(raw * 10) / 10;
}

export function formatPingReply(spec: PingTargetSpec, icmpSeq: number, rttMs: number): string {
  const formattedTime = spec.ip === '127.0.0.1' ? rttMs.toFixed(3) : rttMs.toFixed(1);
  return `64 bytes from ${spec.ip}: icmp_seq=${icmpSeq} ttl=${spec.ttl} time=${formattedTime} ms`;
}

export function computeRttStats(samples: number[]): {
  min: number;
  avg: number;
  max: number;
  mdev: number;
} {
  if (samples.length === 0) {
    return { min: 0, avg: 0, max: 0, mdev: 0 };
  }
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance = samples.reduce((acc, s) => acc + (s - avg) ** 2, 0) / samples.length;
  return { min, avg, max, mdev: Math.sqrt(variance) };
}

export function buildPingSummaryLines(
  spec: PingTargetSpec,
  transmitted: number,
  rttSamples: number[],
  elapsedMs: number
): string[] {
  const received = rttSamples.length;
  const lossPct =
    transmitted === 0 ? 0 : Math.round(((transmitted - received) / transmitted) * 100);
  const lines: string[] = [];

  if (spec.note) {
    lines.push(spec.note);
  }
  lines.push(`--- ${spec.hostLabel} ping statistics ---`);
  lines.push(
    `${transmitted} packets transmitted, ${received} received, ${lossPct}% packet loss, time ${Math.max(0, Math.round(elapsedMs))}ms`
  );

  if (received > 0) {
    const { min, avg, max, mdev } = computeRttStats(rttSamples);
    lines.push(
      `rtt min/avg/max/mdev = ${min.toFixed(3)}/${avg.toFixed(3)}/${max.toFixed(3)}/${mdev.toFixed(3)} ms`
    );
  }

  return lines;
}
