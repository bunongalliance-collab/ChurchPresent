// The rules of the local remote (remote.mjs), kept apart so they can be tested without a network.

// A private network's address (192.168.x.x, 10.x.x.x, 172.16-31.x.x) or one the computer gave itself (169.254.x.x)
export const isPrivate = (ip) => /^\d+(\.\d+){3}$/.test(ip) && /^(10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./.test(ip);
export const isLoopback = (ip) => ip === "::1" || /^(::ffff:)?127(\.\d+){3}$/.test(ip ?? "");

// Adapters that lead to a virtual machine or a VPN, not to the church's Wi-Fi
const VIRTUAL = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|^br-|tailscale|zerotier|wireguard|^utun|^tun|^tap|vpn|loopback|bluetooth/i;

// The addresses a phone can use, best first. routed: the address this computer uses to reach its router.
export function addresses(interfaces, routed) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const a of list ?? []) {
      if (a.internal || (a.family !== "IPv4" && a.family !== 4) || !isPrivate(a.address)) continue;
      const rank = (VIRTUAL.test(name) ? 4 : 0) + (a.address.startsWith("169.254.") ? 2 : 0) + (a.address === routed ? 0 : 1);
      found.push({ address: a.address, rank });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((a) => a.address);
}

// A phone's page must come from this helper: its own addresses and names on a local network, never another website
export function ownPage(origin, port) {
  const m = /^http:\/\/([^/:]+):(\d+)$/.exec(origin ?? "");
  if (!m || Number(m[2]) !== port) return false;
  const host = m[1].toLowerCase();
  return isPrivate(host) || isLoopback(host) || host === "localhost" || host.endsWith(".local") || !host.includes(".");
}

export const cleanCode = (s) => (typeof s === "string" && /^[A-Z2-9]{8}$/.test(s) ? s : "");

// Ten wrong codes in a minute from one device: it waits until the minute is over
export const GUESSES = 10;
export function createGuard(now = Date.now) {
  const wrong = new Map();
  const recent = (ip) => (wrong.get(ip) ?? []).filter((t) => now() - t < 60_000);
  return {
    blocked: (ip) => recent(ip).length >= GUESSES,
    miss(ip) {
      wrong.set(ip, [...recent(ip), now()]);
      for (const k of wrong.keys()) if (!recent(k).length) wrong.delete(k);
    },
  };
}
