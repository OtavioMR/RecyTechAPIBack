import { BlockList, isIP } from 'node:net';

const naoPublicos = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  naoPublicos.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['2001:db8::', 32],
] as const) {
  naoPublicos.addSubnet(net, prefix, 'ipv6');
}

/** Normaliza `::ffff:1.2.3.4` para IPv4 e devolve `null` se não for um IP válido. */
export function normalizarIp(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let ip = raw.trim();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) ip = mapped[1];
  return isIP(ip) ? ip : null;
}

/** `true` só para endereços IP públicos roteáveis (nunca loopback, rede privada, link-local etc.). */
export function isIpPublico(raw: unknown): boolean {
  const ip = normalizarIp(raw);
  if (!ip) return false;
  return !naoPublicos.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
}
