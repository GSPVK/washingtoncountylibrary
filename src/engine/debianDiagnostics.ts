import { getServerConfig } from './network';
import { buildProcessList } from './systemCommands';
import { GameState } from './types';
import { getNodeDirect } from './vfs';

export function runDmesgCommand(state: GameState): string[] {
  const isCs30 = state.activeServer === 'BKUW300PS345672';
  if (isCs30) {
    return [
      '[    0.000000] Initializing cgroup subsys cpuset',
      '[    0.000000] Linux version 4.1.0-2-amd64 (Debian 4.1.6-1) (debian-kernel@lists.debian.org) (gcc version 4.9.2 (Debian 4.9.2-10) ) #1 SMP Debian 4.1.6-1 (2015-08-23)',
      '[    0.000000] Command line: BOOT_IMAGE=/vmlinuz-4.1.0-2-amd64 root=/dev/mapper/ecorp-root ro quiet',
      '[    0.000000] BIOS-provided physical RAM map: 524288MB usable',
      '[    0.012410] DMI: Dell Inc. PowerEdge R730xd/0H21J3, BIOS 2.1.3 05/12/2015',
      '[    0.044218] CPU0: Intel(R) Xeon(R) CPU E5-2699 v3 @ 2.30GHz stepping 02',
      '[    0.048102] SMP: Allowing 72 CPUs, 0 hotplug CPUs',
      '[    0.884120] nvme 0000:03:00.0: PCI INT A: Intel DC P3700 NVMe SSD 1.92TB',
      '[    1.102944] device-mapper: ioctl: 4.34.0-ioctl (2015-03-03) initialised: dm-devel@redhat.com',
      '[    1.448011] EXT4-fs (dm-0): mounted filesystem with ordered data mode. Opts: (null)',
      '[    2.310551] ixgbe 0000:01:00.0 eth0: NIC Link is Up 10 Gbps, Flow Control: RX/TX',
      '[    2.310902] eth0: IPv4 assigned 10.30.14.30/24 (vlan: CS30-BACKUP)',
      '[    3.112004] audit: initializing netlink socket (enabled)',
      '[    3.112881] audit(1447744566.102:2): watchdog-helper attached to /root/fsociety [mode=quiet]',
      '[   41.908112] EXT4-fs warning (dm-0): mounting unchecked fs area /root/fsociety flagged read-only audit',
    ];
  }

  return [
    '[    0.000000] Initializing cgroup subsys cpuset',
    '[    0.000000] Linux version 2.6.26-2-686 (Debian 2.6.26-19lenny2) (dannf@debian.org) (gcc version 4.1.3)',
    '[    0.000000] DMI: Dell Inc. PowerEdge 1950/0M991H, BIOS 2.5.0 08/19/2008',
    '[    0.036114] CPU0: Intel(R) Xeon(R) CPU E5420 @ 2.50GHz stepping 0a',
    '[    0.041920] SMP: Allowing 2 CPUs, 0 hotplug CPUs',
    '[    0.720411] sd 0:0:0:0: [sda] 41943040 512-byte hardware sectors (21474 MB)',
    '[    1.214890] EXT3-fs: mounted filesystem /dev/sda1 with ordered data mode.',
    '[    2.104512] bnx2: eth0 NIC Copper Link is Up, 1000 Mbps full duplex',
    '[    2.104810] eth0: IPv4 assigned 10.12.4.18/24 (WCPL Main Branch)',
    '[    2.948220] tun: Universal TUN/TAP device driver, 1.6',
    '[    2.950112] tun0: peer endpoint configured -> 10.30.0.1 (ecorp-gw-wcpl.internal)',
    '[   18.402190] cron[1901]: scheduled /usr/local/bin/wcpl-sync (02:16 EST)',
    '[   22.109440] sshd[1804]: listening on 0.0.0.0:22',
  ];
}

export function runNetstatCommand(state: GameState, args: string[]): string[] {
  const flags = args.join(' ');
  const showPrograms = flags.includes('p');
  const services = state.services[state.activeServer] ?? {};
  const isCs30 = state.activeServer === 'BKUW300PS345672';

  const header = showPrograms
    ? 'Active Internet connections (only servers)\nProto Recv-Q Send-Q Local Address           Foreign Address         State       PID/Program name'
    : 'Active Internet connections (only servers)\nProto Recv-Q Send-Q Local Address           Foreign Address         State';

  const lines = header.split('\n');
  const addRow = (proto: string, local: string, foreign: string, st: string, prog: string) => {
    const base = `${proto.padEnd(5)} ${'0'.padStart(6)} ${'0'.padStart(6)} ${local.padEnd(23)} ${foreign.padEnd(23)} ${st.padEnd(11)}`;
    lines.push(showPrograms ? `${base} ${prog}` : base);
  };

  if (services['sshd.service']?.activeState === 'active' || services['ssh.service']?.activeState === 'active') {
    const sshPid = services['sshd.service']?.pid ?? services['ssh.service']?.pid ?? 1804;
    addRow('tcp', '0.0.0.0:22', '0.0.0.0:*', 'LISTEN', `${sshPid}/sshd`);
  }

  if (!isCs30) {
    if (services['nginx.service']?.activeState === 'active') {
      addRow('tcp', '0.0.0.0:80', '0.0.0.0:*', 'LISTEN', `${services['nginx.service'].pid ?? 1412}/nginx`);
    }
    if (services['postgresql.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '127.0.0.1:5432',
        '0.0.0.0:*',
        'LISTEN',
        `${services['postgresql.service'].pid ?? 1528}/postgres`
      );
    }
    if (flags.includes('a') || flags.includes('t')) {
      addRow('tcp', '10.30.0.18:49210', '10.30.14.30:22', 'TIME_WAIT', '-');
    }
  } else {
    if (services['fsociety-monitor.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '127.0.0.1:31337',
        '0.0.0.0:*',
        'LISTEN',
        `${services['fsociety-monitor.service'].pid ?? 4025}/watchdog-helper`
      );
    }
    if (services['nginx.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '10.30.14.30:443',
        '0.0.0.0:*',
        'LISTEN',
        `${services['nginx.service'].pid ?? 2104}/nginx`
      );
    }
    if (services['ecorp-monitor.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '127.0.0.1:8443',
        '0.0.0.0:*',
        'LISTEN',
        `${services['ecorp-monitor.service'].pid ?? 3914}/ecorp-agent`
      );
    }
    if (services['ecorp-ledger.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '127.0.0.1:8080',
        '0.0.0.0:*',
        'LISTEN',
        `${services['ecorp-ledger.service'].pid ?? 2950}/ledger-engine`
      );
    }
    if (services['postgresql.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '127.0.0.1:5432',
        '0.0.0.0:*',
        'LISTEN',
        `${services['postgresql.service'].pid ?? 3012}/postgres`
      );
    }
    if (services['redis-server.service']?.activeState === 'active') {
      addRow(
        'tcp',
        '127.0.0.1:6379',
        '0.0.0.0:*',
        'LISTEN',
        `${services['redis-server.service'].pid ?? 3120}/redis-server`
      );
    }
    if (flags.includes('a') || flags.includes('t')) {
      addRow(
        'tcp',
        '10.30.14.30:22',
        '10.30.0.18:51842',
        'ESTABLISHED',
        `${services['sshd.service']?.pid ?? 3890}/sshd`
      );
    }
  }

  if (flags.includes('u') || flags.includes('a')) {
    addRow('udp', '0.0.0.0:123', '0.0.0.0:*', '', '1122/ntpd');
  }

  return lines;
}

export function runLsofCommand(
  state: GameState,
  args: string[],
  effectiveUser: string
): string[] {
  const services = state.services[state.activeServer] ?? {};
  const isCs30 = state.activeServer === 'BKUW300PS345672';
  const filter = args.find((a) => !a.startsWith('-'))?.toLowerCase() ?? '';

  const rows: Array<{ cmd: string; pid: number; user: string; fd: string; type: string; name: string }> = [];

  if (!isCs30) {
    if (services['nginx.service']?.activeState === 'active') {
      rows.push({
        cmd: 'nginx',
        pid: services['nginx.service'].pid ?? 1412,
        user: 'www-data',
        fd: '6u',
        type: 'IPv4',
        name: 'TCP *:80 (LISTEN)',
      });
      rows.push({
        cmd: 'nginx',
        pid: services['nginx.service'].pid ?? 1412,
        user: 'www-data',
        fd: '8w',
        type: 'REG',
        name: '/var/log/nginx/access.log',
      });
    }
    if (services['postgresql.service']?.activeState === 'active') {
      rows.push({
        cmd: 'postgres',
        pid: services['postgresql.service'].pid ?? 1528,
        user: 'postgres',
        fd: '3u',
        type: 'IPv4',
        name: 'TCP 127.0.0.1:5432 (LISTEN)',
      });
      rows.push({
        cmd: 'postgres',
        pid: services['postgresql.service'].pid ?? 1528,
        user: 'postgres',
        fd: '5w',
        type: 'REG',
        name: '/var/log/postgresql/postgresql-8.3-main.log',
      });
    }
    rows.push({ cmd: 'cron', pid: 1901, user: 'root', fd: '4r', type: 'REG', name: '/opt/library/backup.conf' });
    if (services['ssh.service']?.activeState === 'active') {
      rows.push({ cmd: 'sshd', pid: services['ssh.service'].pid ?? 1804, user: 'root', fd: '3u', type: 'IPv4', name: 'TCP *:22 (LISTEN)' });
    }
  } else {
    const cs30Root = state.filesystems.BKUW300PS345672;
    const datExists = Boolean(getNodeDirect(cs30Root, '/root/fsociety/fsociety00.dat'));
    const readmeExists = Boolean(getNodeDirect(cs30Root, '/root/fsociety/readme.txt'));
    if (services['fsociety-monitor.service']?.activeState === 'active') {
      const wp = services['fsociety-monitor.service'].pid ?? 4025;
      rows.push({ cmd: 'watchdog-', pid: wp, user: 'root', fd: '3u', type: 'IPv4', name: 'TCP 127.0.0.1:31337 (LISTEN)' });
      if (datExists) {
        rows.push({ cmd: 'watchdog-', pid: wp, user: 'root', fd: '7r', type: 'REG', name: '/root/fsociety/fsociety00.dat' });
      }
      if (readmeExists) {
        rows.push({ cmd: 'watchdog-', pid: wp, user: 'root', fd: '8r', type: 'REG', name: '/root/fsociety/readme.txt' });
      }
    }
    if (services['sshd.service']?.activeState === 'active') {
      rows.push({ cmd: 'sshd', pid: services['sshd.service'].pid ?? 3890, user: 'root', fd: '3u', type: 'IPv4', name: 'TCP *:22 (LISTEN)' });
    }
    if (services['nginx.service']?.activeState === 'active') {
      rows.push({ cmd: 'nginx', pid: services['nginx.service'].pid ?? 2104, user: 'root', fd: '6u', type: 'IPv4', name: 'TCP *:443 (LISTEN)' });
    }
    if (services['ecorp-monitor.service']?.activeState === 'active') {
      rows.push({ cmd: 'ecorp-age', pid: services['ecorp-monitor.service'].pid ?? 3914, user: 'root', fd: '5u', type: 'IPv4', name: 'TCP 127.0.0.1:8443 (LISTEN)' });
    }
    if (services['ecorp-ledger.service']?.activeState === 'active') {
      rows.push({ cmd: 'ledger-en', pid: services['ecorp-ledger.service'].pid ?? 2950, user: 'ecorp', fd: '7u', type: 'IPv4', name: 'TCP 127.0.0.1:8080 (LISTEN)' });
    }
    if (services['postgresql.service']?.activeState === 'active') {
      rows.push({ cmd: 'postgres', pid: services['postgresql.service'].pid ?? 3012, user: 'postgres', fd: '5u', type: 'IPv4', name: 'TCP 127.0.0.1:5432 (LISTEN)' });
      rows.push({ cmd: 'postgres', pid: services['postgresql.service'].pid ?? 3012, user: 'postgres', fd: '9w', type: 'REG', name: '/var/lib/postgresql/9.4/main/pg_xlog/0000000100000000000000A3' });
    }
    if (services['redis-server.service']?.activeState === 'active') {
      rows.push({ cmd: 'redis-ser', pid: services['redis-server.service'].pid ?? 3120, user: 'redis', fd: '6u', type: 'IPv4', name: 'TCP 127.0.0.1:6379 (LISTEN)' });
      rows.push({ cmd: 'redis-ser', pid: services['redis-server.service'].pid ?? 3120, user: 'redis', fd: '4w', type: 'REG', name: '/var/lib/redis/dump.rdb' });
    }
    if (services['rsyslog.service']?.activeState === 'active') {
      rows.push({ cmd: 'rsyslogd', pid: services['rsyslog.service'].pid ?? 812, user: 'syslog', fd: '5w', type: 'REG', name: '/var/log/syslog' });
    }
  }

  rows.push({ cmd: 'bash', pid: 4812, user: effectiveUser, fd: '0u', type: 'CHR', name: '/dev/pts/0' });

  const filtered = filter
    ? rows.filter(
        (r) =>
          r.cmd.toLowerCase().includes(filter) ||
          r.name.toLowerCase().includes(filter) ||
          r.user.toLowerCase().includes(filter)
      )
    : rows;

  const lines = ['COMMAND     PID      USER   FD   TYPE NAME'];
  for (const r of filtered) {
    lines.push(
      `${r.cmd.padEnd(10)} ${String(r.pid).padStart(4)} ${r.user.padStart(9)} ${r.fd.padStart(4)} ${r.type.padStart(6)} ${r.name}`
    );
  }
  return lines;
}

export function runPstreeCommand(
  state: GameState,
  args: string[],
  effectiveUser: string
): string[] {
  const showPids = args.includes('-p');
  const procs = buildProcessList(state, effectiveUser);
  const children = procs.filter((p) => p.pid > 2 && p.command !== '-bash');
  const lines: string[] = [showPids ? 'init(1)' : 'init'];

  const label = (name: string, pid: number) => (showPids ? `${name}(${pid})` : name);
  const shortName = (cmd: string) => {
    const base = cmd.split(/\s+/)[0].replace(/^\[|\]$/g, '');
    return base.split('/').pop() || base;
  };

  children.forEach((p) => {
    lines.push(`|-${label(shortName(p.command), p.pid)}`);
  });
  const services = state.services[state.activeServer] ?? {};
  const isCs30 = state.activeServer === 'BKUW300PS345672';
  const sshdPid =
    services['sshd.service']?.pid ?? services['ssh.service']?.pid ?? (isCs30 ? 3890 : 1804);
  lines.push(`\`-${label('sshd', sshdPid)}---${label('bash', 4812)}---${label('pstree', 4951)}`);
  return lines;
}

export function formatVmstatHeader(): string[] {
  return [
    'procs -----------memory---------- ---swap-- -----io---- -system-- ----cpu----',
    ' r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa',
  ];
}

export function sampleVmstatRow(state: GameState, tick: number): string {
  const hw = getServerConfig(state.activeServer).hardware;
  const isCs30 = state.activeServer === 'BKUW300PS345672';
  const totalKiB = (hw?.memoryTotalMiB ?? 1024) * 1024;
  const usedKiB = (hw?.memoryUsedMiB ?? 418) * 1024;
  const freeKiB = Math.max(32768, totalKiB - usedKiB + Math.round(Math.sin(tick) * 4096));
  const swpd = isCs30 ? 24576 : 12288;
  const buff = isCs30 ? 114200 : 48320;
  const cache = isCs30 ? 542180 : 182440;
  const r = tick % 4 === 0 ? 2 : 1;
  const bi = tick === 0 ? (isCs30 ? 18 : 9) : Math.floor(Math.abs(Math.sin(tick * 1.4)) * 12);
  const bo = tick === 0 ? (isCs30 ? 24 : 11) : Math.floor(Math.abs(Math.cos(tick * 1.1)) * 20);
  const interrupts = (isCs30 ? 410 : 190) + Math.floor(Math.abs(Math.sin(tick * 2.1)) * 85);
  const cs = (isCs30 ? 940 : 420) + Math.floor(Math.abs(Math.cos(tick * 1.7)) * 160);
  const us = Math.max(1, (isCs30 ? 4 : 2) + Math.floor(Math.sin(tick * 0.9) * 2));
  const sy = 1 + (tick % 3 === 0 ? 1 : 0);
  const wa = bi > 8 ? 1 : 0;
  const id = Math.max(0, 100 - us - sy - wa);
  return `${String(r).padStart(2)} ${'0'.padStart(2)} ${String(swpd).padStart(6)} ${String(freeKiB).padStart(6)} ${String(buff).padStart(6)} ${String(cache).padStart(6)} ${'0'.padStart(4)} ${'0'.padStart(4)} ${String(bi).padStart(5)} ${String(bo).padStart(5)} ${String(interrupts).padStart(4)} ${String(cs).padStart(4)} ${String(us).padStart(2)} ${String(sy).padStart(2)} ${String(id).padStart(2)} ${String(wa).padStart(2)}`;
}

export function formatIostatHeader(state: GameState): string[] {
  const srv = getServerConfig(state.activeServer);
  const dateStr = new Date().toLocaleDateString('en-US');
  const cpuThreads =
    srv.hardware?.cpuThreads ?? (state.activeServer === 'BKUW300PS345672' ? 4 : 2);
  return [
    `Linux ${srv.hardware?.kernelRelease ?? '2.6.26-2-686'} (${srv.hostname}) \t${dateStr} \t_${srv.arch}_\t(${cpuThreads} CPU)`,
    '',
  ];
}

export function sampleIostatBlock(state: GameState, tick: number): string[] {
  const isCs30 = state.activeServer === 'BKUW300PS345672';
  const dev = isCs30 ? 'nvme0n1' : 'sda1';
  const user = (isCs30 ? 3.4 : 1.7) + Math.abs(Math.sin(tick * 0.9)) * 2.1;
  const sys = 0.6 + Math.abs(Math.cos(tick * 1.1)) * 0.7;
  const iowait = Math.abs(Math.sin(tick * 1.6)) * 0.9;
  const idle = Math.max(0, 100 - user - sys - iowait);
  const tps = (isCs30 ? 14.2 : 6.4) + Math.abs(Math.sin(tick * 1.3)) * 8.5;
  const rps = tps * 4.2;
  const wps = tps * 11.8;
  return [
    'avg-cpu:  %user   %nice %system %iowait  %steal   %idle',
    `          ${user.toFixed(2).padStart(5)}    0.00   ${sys.toFixed(2).padStart(5)}   ${iowait.toFixed(2).padStart(5)}    0.00  ${idle.toFixed(2).padStart(6)}`,
    '',
    'Device:            tps   Blk_read/s   Blk_wrtn/s   Blk_read   Blk_wrtn',
    `${dev.padEnd(14)} ${tps.toFixed(2).padStart(7)} ${rps.toFixed(2).padStart(12)} ${wps.toFixed(2).padStart(12)} ${String(412000 + tick * 24).padStart(10)} ${String(1284000 + tick * 48).padStart(10)}`,
    '',
  ];
}

export function sampleTailFollowLine(state: GameState, absPath: string, tick: number): string | null {
  const srv = getServerConfig(state.activeServer);
  const ts = new Date().toTimeString().slice(0, 8);
  const day = 'Nov 17';

  if (absPath.endsWith('syslog')) {
    const services = state.services[state.activeServer] ?? {};
    const monitorUnit = services['fsociety-monitor.service'];
    const monitorActive = monitorUnit?.activeState === 'active';
    const monitorPid = monitorUnit?.pid ?? 4025;
    const ecorpAgentPid = services['ecorp-monitor.service']?.pid ?? 3914;
    const pool =
      state.activeServer === 'BKUW300PS345672'
        ? [
            ...(monitorActive
              ? [
                  `${day} ${ts} ${srv.hostname} watchdog-helper[${monitorPid}]: heartbeat ok — /root/fsociety intact (flag: DORMANT_PHASE_01)`,
                ]
              : []),
            `${day} ${ts} ${srv.hostname} ecorp-agent[${ecorpAgentPid}]: audit sync skipped (maintenance session open)`,
            `${day} ${ts} ${srv.hostname} kernel: [ 6128${tick}.11] eth0: rx keepalive 10.30.0.18`,
          ]
        : [
            `${day} ${ts} ${srv.hostname} wcpl-sync[1880]: tunnel tun0 keepalive OK (10.30.0.1 -> 10.30.14.30)`,
            `${day} ${ts} ${srv.hostname} nginx[1412]: 10.12.4.92 - "GET /catalog HTTP/1.1" 200`,
            `${day} ${ts} ${srv.hostname} kernel: [ 2054${tick}.44] tun0: rx=64B tx=64B`,
          ];
    return pool[tick % pool.length];
  }

  if (absPath.endsWith('auth.log')) {
    const services = state.services[state.activeServer] ?? {};
    const isCs30 = state.activeServer === 'BKUW300PS345672';
    const sshdPid =
      services['sshd.service']?.pid ?? services['ssh.service']?.pid ?? (isCs30 ? 3890 : 1804);
    const pool = [
      `${day} ${ts} ${srv.hostname} sshd[${sshdPid}]: pam_unix(sshd:session): active tty=pts/0 user=${state.activeUser}`,
      `${day} ${ts} ${srv.hostname} cron[1901]: pam_unix(cron:session): check deferred (interactive audit)`,
    ];
    return pool[tick % pool.length];
  }

  if (absPath.includes('postgresql')) {
    const standbyTarget =
      state.activeServer === 'BKUW300PS345672' ? '10.30.14.31:5432' : '10.30.14.30:5432';
    const pool = [
      `2015-11-17 ${ts} EST LOG:  checkpoint starting: time`,
      `2015-11-17 ${ts} EST NOTICE:  standby replication retry to ${standbyTarget} deferred`,
      `2015-11-17 ${ts} EST LOG:  checkpoint complete: wrote 3 buffers (0.1%); write=0.412 s`,
    ];
    return pool[tick % pool.length];
  }

  return null;
}
