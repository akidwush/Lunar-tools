import { BlockList, isIP } from 'node:net';

export type Lookup = { kind: 'ip'; resource: string; family: 'ipv4' | 'ipv6' } | { kind: 'asn'; resource: string; asn: number };

const restricted = new BlockList();
// Exclude non-public and special-purpose ranges, including translation and tunnel endpoints.
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) restricted.addSubnet(address, bits);
for (const [address, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  restricted.addSubnet(address, bits, 'ipv6');
}
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function publicAsn(value: unknown): number | undefined {
  const n = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n === 23456
    || (n >= 64496 && n <= 131071) || n >= 4200000000) return;
  return n;
}

export function lookupInput(raw: unknown): Lookup | undefined {
  if (typeof raw !== 'string' || raw.length > 64) return;
  const value = raw.trim();
  const asn = publicAsn(value.replace(/^as/i, ''));
  if (asn !== undefined) return { kind: 'asn', resource: 'AS' + asn, asn };
  const version = isIP(value);
  if (version === 4 && !restricted.check(value)) return { kind: 'ip', resource: value, family: 'ipv4' };
  if (version === 6 && !value.includes('%') && globalV6.check(value, 'ipv6') && !restricted.check(value, 'ipv6')) {
    return { kind: 'ip', resource: new URL('https://[' + value + ']').hostname.slice(1, -1), family: 'ipv6' };
  }
}

export function matchingPrefix(value: unknown, input: Extract<Lookup, { kind: 'ip' }>): value is string {
  if (typeof value !== 'string' || !/^[0-9a-f:.]{1,45}\/\d{1,3}$/i.test(value)) return false;
  const [network, length] = value.split('/');
  const bits = Number(length);
  const version = input.family === 'ipv4' ? 4 : 6;
  if (isIP(network) !== version || bits < 1 || bits > (version === 4 ? 32 : 128)) return false;
  const subnet = new BlockList();
  subnet.addSubnet(network, bits, input.family);
  return subnet.check(input.resource, input.family);
}
