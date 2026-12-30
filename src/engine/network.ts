import serversData from '../data/servers.json';
import { ServerConfig, ServerId } from './types';

const SERVERS = serversData.servers as Record<ServerId, ServerConfig>;

export function getServerConfig(serverId: ServerId): ServerConfig {
  return SERVERS[serverId];
}

export function resolveServerTarget(
  hostOrIp: string,
  fromServerId?: ServerId
): ServerId | null {
  const cleaned = hostOrIp.trim().toLowerCase();
  if (cleaned === 'localhost' || cleaned === '127.0.0.1' || cleaned === '::1') {
    if (fromServerId) return fromServerId;
    return cleaned === '127.0.0.1' ? 'LIB-WEB-01' : null;
  }
  for (const server of Object.values(SERVERS)) {
    if (
      server.id.toLowerCase() === cleaned ||
      server.hostname.toLowerCase() === cleaned ||
      (server.alias && server.alias.toLowerCase() === cleaned) ||
      (cleaned === 'cs30' && server.id === 'BKUW300PS345672')
    ) {
      return server.id;
    }
    if (server.interfaces.some((iface) => iface.ip === cleaned)) {
      return server.id;
    }
  }
  return null;
}

export function formatIpAddr(server: ServerConfig): string[] {
  const lines: string[] = [];
  server.interfaces.forEach((iface, idx) => {
    if (iface.name === 'lo') {
      lines.push(
        `${idx + 1}: lo: <LOOPBACK,${iface.state},LOWER_UP> mtu 65536 state ${iface.state}`
      );
      lines.push(`    link/loopback ${iface.mac} brd 00:00:00:00:00:00`);
      lines.push(`    inet ${iface.ip}/${iface.cidr} scope host lo`);
      return;
    }
    if (iface.name.startsWith('tun')) {
      lines.push(
        `${idx + 1}: ${iface.name}: <POINTOPOINT,MULTICAST,NOARP,${iface.state},LOWER_UP> mtu 1500 state ${iface.state}`
      );
      lines.push('    link/none');
      lines.push(`    inet ${iface.ip}/${iface.cidr} scope global ${iface.name}`);
      return;
    }
    lines.push(
      `${idx + 1}: ${iface.name}: <BROADCAST,MULTICAST,${iface.state},LOWER_UP> mtu 1500 state ${iface.state}`
    );
    lines.push(`    link/ether ${iface.mac} brd ff:ff:ff:ff:ff:ff`);
    lines.push(`    inet ${iface.ip}/${iface.cidr} scope global ${iface.name}`);
  });
  return lines;
}

export function formatIpRoute(server: ServerConfig): string[] {
  return server.routes.map((r) => {
    if (r.destination === 'default') {
      return `default via ${r.gateway} dev ${r.iface}${r.metric ? ` metric ${r.metric}` : ''}`;
    }
    if (r.gateway === '0.0.0.0') {
      return `${r.destination} dev ${r.iface}  proto kernel  scope link`;
    }
    return `${r.destination} via ${r.gateway} dev ${r.iface}${r.metric ? ` metric ${r.metric}` : ''}`;
  });
}

export function simulateTraceroute(server: ServerConfig, target: string): string[] {
  const cleaned = target.trim().toLowerCase();
  if (cleaned === '127.0.0.1' || cleaned === 'localhost' || cleaned === '::1') {
    return [
      `traceroute to ${target} (127.0.0.1), 30 hops max, 60 byte packets`,
      `1  localhost (127.0.0.1)  0.041 ms  0.029 ms  0.024 ms`,
    ];
  }
  const targetId = resolveServerTarget(target, server.id);
  if (targetId === server.id) {
    const selfIp =
      server.interfaces.find((i) => i.ip === cleaned)?.ip ??
      server.interfaces.find((i) => i.name !== 'lo')?.ip ??
      '127.0.0.1';
    return [
      `traceroute to ${target} (${selfIp}), 30 hops max, 60 byte packets`,
      `1  ${server.hostname} (${selfIp})  0.038 ms  0.027 ms  0.022 ms`,
    ];
  }
  const directHops = server.tracerouteHops[target];
  if (directHops) {
    return [
      `traceroute to ${target}, 30 hops max, 60 byte packets`,
      ...directHops,
    ];
  }
  if (targetId) {
    const targetConfig = SERVERS[targetId];
    const primaryIp =
      targetConfig.interfaces.find((i) => i.name !== 'lo')?.ip ?? '127.0.0.1';
    const hops = server.tracerouteHops[primaryIp] ?? server.tracerouteHops[targetId];
    if (hops) {
      return [
        `traceroute to ${target} (${primaryIp}), 30 hops max, 60 byte packets`,
        ...hops,
      ];
    }
  }
  return [`traceroute: unknown host ${target}`];
}

export function verifySshCredentials(
  fromServerId: ServerId,
  targetHost: string,
  username: string,
  password: string
): { ok: true; targetServer: ServerConfig; user: string } | { ok: false; error: string } {
  const targetId = resolveServerTarget(targetHost, fromServerId);
  if (!targetId) {
    return { ok: false, error: `ssh: Could not resolve hostname ${targetHost}: Name or service not known` };
  }
  const targetServer = SERVERS[targetId];
  const allowKeys = targetServer.allowLocalKeysFrom?.includes(fromServerId) ?? false;
  const userObj = targetServer.users[username];
  if (!userObj) {
    return { ok: false, error: `Permission denied (publickey,password).` };
  }
  if (!allowKeys && userObj.password !== password) {
    return { ok: false, error: `Permission denied, please try again.` };
  }
  return { ok: true, targetServer, user: username };
}
