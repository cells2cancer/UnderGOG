'use strict';
// Shared by the server and the client: home-network checks and finding each other.
const os = require('os');
const dgram = require('dgram');
const PORT = 8470, FIND = 8471, ASK = 'UNDERGOG?1';

const bare = a => String(a || '').replace(/^::ffff:/i, '').replace(/%.*$/, '');
// Only computers on the home network may talk to the server.
function atHome(addr) {
  const a = bare(addr);
  if (a === '::1' || /^f[cde]/i.test(a)) return true;
  const p = a.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !(n >= 0 && n <= 255))) return false;
  return p[0] === 127 || p[0] === 10 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
}
const VIRTUAL = /virtualbox|vmware|hyper-v|vethernet|wsl|docker|loopback|tap-|tunnel|vpn|proton|wireguard|nordlynx|mullvad|tailscale|zerotier|hamachi|radmin/i;
function nets() {
  if (process.env.UC_TEST && process.env.UC_ADDR) return [{ ip: process.env.UC_ADDR, cast: '127.0.0.1', virtual: false }]; // for taking pictures
  const l = [];
  for (const [name, a] of Object.entries(os.networkInterfaces())) for (const i of a || []) if (i.family === 'IPv4' && !i.internal && atHome(i.address)) {
    const ip = i.address.split('.').map(Number), m = i.netmask.split('.').map(Number);
    l.push({ ip: i.address, cast: ip.map((b, k) => (b & m[k]) | (~m[k] & 255)).join('.'), virtual: VIRTUAL.test(name) || /^192\.168\.56\./.test(i.address) });
  }
  return l.sort((a, b) => a.virtual - b.virtual);
}
const myAddress = () => (nets()[0] || { ip: '127.0.0.1' }).ip;

function answer(hello) {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  s.on('message', (m, from) => { if (m.toString() === ASK && atHome(from.address)) s.send(JSON.stringify(hello()), from.port, from.address, () => {}); });
  s.on('error', () => { try { s.close(); } catch {} });
  s.bind(Number(process.env.UC_FIND) || FIND);
  return s;
}
function find(ms = 1800) {
  return new Promise(done => {
    const found = new Map(), s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const end = () => { try { s.close(); } catch {} done([...found.values()]); };
    s.on('error', end);
    s.on('message', (m, from) => { try { const j = JSON.parse(m.toString()); if (j.app === 'UnderGOG' && j.id && j.port > 0 && j.port < 65536 && atHome(from.address) && !found.has(j.id)) found.set(j.id, { id: String(j.id).slice(0, 64), name: String(j.name || 'Server').slice(0, 60), games: Number(j.games) || 0, url: `http://${from.address}:${j.port}` }); } catch {} });
    s.bind(0, () => {
      try { s.setBroadcast(true); } catch {}
      const shout = () => { for (const a of ['255.255.255.255', '127.0.0.1', ...nets().map(n => n.cast)]) s.send(ASK, Number(process.env.UC_FIND) || FIND, a, () => {}); };
      shout(); setTimeout(shout, 500); setTimeout(end, ms);
    });
  });
}
// This computer's addresses as the rest of the house sees them, the likeliest first. Empty when it isn't on a network.
const addresses = () => nets().filter((n, i, l) => !n.virtual || l.every(x => x.virtual)).map(n => n.ip).filter(ip => !ip.startsWith('169.254.'));
module.exports = { addresses, PORT, FIND, atHome, bare, myAddress, nets, answer, find };
