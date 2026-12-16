// Broker MQTT lokal (Aedes) untuk mencoba dashboard tanpa memasang Mosquitto.
// Membuka dua listener seperti contoh konfigurasi Mosquitto di README:
//   TCP 1883        untuk probe (ESP32 asli atau tools/probe-tiruan.mjs)
//   WebSocket 9001  untuk dashboard di browser (ws://<IP laptop>:9001)
// Khusus uji coba di jaringan sendiri: tanpa TLS, tanpa ACL, data (retain, sesi) hanya di memori.
// Untuk demo resmi tetap pakai Mosquitto dengan password + ACL (lihat README).
//
// Pemakaian:
//   npm run broker
//   npm run broker -- --port 1883 --ws 9001 --user dashboard --pass rahasia --log-telemetri
//   (bisa juga lewat variabel lingkungan MQTT_PORT, WS_PORT, BROKER_USER, BROKER_PASS)
import { createServer as createTcpServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { Aedes } from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return fallback;
}
const flag = (name) => process.argv.includes(`--${name}`);

const MQTT_PORT = Number(arg('port', process.env.MQTT_PORT || 1883));
const WS_PORT = Number(arg('ws', process.env.WS_PORT || 9001));
const HOST = arg('host', process.env.BROKER_HOST || '0.0.0.0');
const USER = arg('user', process.env.BROKER_USER || '');
const PASS = arg('pass', process.env.BROKER_PASS || '');
const LOG_TELEMETRY = flag('log-telemetri');

const ts = () => new Date().toLocaleTimeString('id-ID', { hour12: false });
const log = (...a) => console.log(`[${ts()}]`, ...a);

const aedes = await Aedes.createBroker();

if (USER) {
  aedes.authenticate = (client, username, password, done) => {
    const ok = username === USER && (password ? password.toString() : '') === PASS;
    if (ok) return done(null, true);
    log(`✗ login ditolak: ${client?.id ?? '?'} (user "${username ?? ''}")`);
    const err = new Error('Username atau password salah');
    err.returnCode = 4; // MQTT 3.1.1: bad user name or password
    return done(err, null);
  };
}

const transportOf = new WeakMap();
aedes.on('client', (c) => log(`+ ${c.id} tersambung (${transportOf.get(c.conn) ?? 'tcp'})`));
aedes.on('clientDisconnect', (c) => log(`- ${c.id} terputus`));
aedes.on('keepaliveTimeout', (c) => log(`! ${c.id}: keepalive habis, koneksi ditutup broker`));
aedes.on('clientError', (c, err) => log(`! ${c?.id ?? '?'}: ${err.message}`));
aedes.on('connectionError', (c, err) => log(`! koneksi ditolak (${c?.id ?? '?'}): ${err.message}`));
aedes.on('subscribe', (subs, c) => {
  if (!c) return;
  log(`  ${c.id} berlangganan ${subs.map((s) => `${s.topic} (QoS ${s.qos})`).join(', ')}`);
});
aedes.on('publish', (packet, client) => {
  const topic = packet.topic;
  if (topic.startsWith('$SYS')) return;
  const kind = topic.split('/').pop();
  if (kind === 'telemetry' && !LOG_TELEMETRY) return;
  const body = packet.payload.toString();
  const flags = `QoS ${packet.qos}${packet.retain ? ', retain' : ''}`;
  const note = kind === 'status' && body === 'offline' ? ' ← Last Will' : '';
  const from = client?.id ? ` dari ${client.id}` : '';
  log(`» ${topic} ${body.length > 160 ? body.slice(0, 157) + '…' : body} [${flags}]${from}${note}`);
});

const tcp = createTcpServer(aedes.handle);
const http = createHttpServer((req, res) => {
  res.writeHead(426, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Endpoint ini untuk MQTT over WebSocket. Pakai alamat ini di dashboard: ws://<host>:' + WS_PORT + '\n');
});
const wss = new WebSocketServer({ server: http });
wss.on('connection', (ws, req) => {
  const stream = createWebSocketStream(ws);
  transportOf.set(stream, 'websocket');
  stream.on('error', () => {});
  aedes.handle(stream, req);
});

function listen(server, port, name) {
  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') reject(new Error(`Port ${port} (${name}) sudah dipakai program lain. Hentikan program itu (mis. Mosquitto) atau pilih port lain.`));
      else reject(err);
    });
    server.listen(port, HOST, resolve);
  });
}

try {
  await listen(tcp, MQTT_PORT, 'MQTT TCP');
  await listen(http, WS_PORT, 'WebSocket');
} catch (err) {
  console.error('Broker gagal dijalankan:', err.message);
  process.exit(1);
}

const lan = Object.values(networkInterfaces())
  .flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => i.address);
console.log('Broker MQTT lokal (Aedes) berjalan. Khusus uji coba: tanpa TLS dan tanpa ACL.');
console.log(`  Probe / ESP32 : mqtt://localhost:${MQTT_PORT}${lan.length ? `  atau  mqtt://${lan[0]}:${MQTT_PORT}` : ''}`);
console.log(`  Dashboard     : ws://localhost:${WS_PORT}${lan.length ? `  atau  ws://${lan[0]}:${WS_PORT}` : ''}`);
console.log(`  Login         : ${USER ? `wajib (user "${USER}")` : 'tidak wajib (anonim)'}`);
console.log(`  Log telemetri : ${LOG_TELEMETRY ? 'ditampilkan' : 'disembunyikan (tambahkan --log-telemetri)'}`);
console.log('Tekan Ctrl+C untuk berhenti.\n');

function shutdown() {
  log('Menghentikan broker…');
  wss.close();
  tcp.close();
  http.close();
  aedes.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
