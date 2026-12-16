// Probe tiruan: model probe yang sama dengan simulator dashboard (src/sim/VirtualProbe.js),
// tetapi tersambung ke broker MQTT sungguhan dengan pengaturan sesi seperti firmware
// (sketch.ino: client ID tetap per perangkat, sesi persisten, keepalive 30 s,
// Last Will "offline" QoS 1 retain, status "online" saat tersambung, berlangganan pc/<id>/cmd).
// Gunanya menguji mode MQTT dashboard sebelum ESP32 asli siap. Ini BUKAN firmware:
// nilai sensor tetap hasil simulasi.
//
// Pemakaian:
//   npm run probe-tiruan
//   npm run probe-tiruan -- --id probe02 --url mqtt://192.168.1.10:1883 --user probe --pass rahasia
//   Opsi lain: --root pc  --berat 800  --keepalive 30  --baterai  --log-telemetri  --reset-nvs
// Kendali: ketik perintah di terminal (ketik "bantuan"), atau kirim teks yang sama ke topik
// sim/<id>/aksi, contoh: mosquitto_pub -t sim/probe01/aksi -m "buka"
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { Duplex } from 'node:stream';
import { MqttClient, connect } from 'mqtt';
import { VirtualProbe } from '../src/sim/VirtualProbe.js';
import { createRng, hashString } from '../src/lib/rng.js';
import { FIRMWARE as FW } from '../src/domain/constants.js';

// ------------------------------------------------------------------ opsi
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return fallback;
}
const flag = (name) => process.argv.includes(`--${name}`);

const ID = arg('id', process.env.PROBE_ID || 'probe01');
const URL_STR = arg('url', process.env.MQTT_URL || 'mqtt://localhost:1883');
const ROOT = arg('root', 'pc');
const USER = arg('user', process.env.MQTT_USER || '');
const PASS = arg('pass', process.env.MQTT_PASS || '');
const KEEPALIVE = Number(arg('keepalive', FW.keepaliveS));
const LOAD_G = Number(arg('berat', 800));
const LOG_TELEMETRY = flag('log-telemetri');
const NVS_FILE = path.join(os.tmpdir(), `phantomcassette-tiruan-${ID}.json`);

let target;
try {
  const u = new URL(URL_STR);
  if (!['mqtt:', 'tcp:'].includes(u.protocol)) throw new Error('protokol');
  target = {
    host: u.hostname,
    port: Number(u.port || 1883),
    username: USER || decodeURIComponent(u.username) || undefined,
    password: PASS || decodeURIComponent(u.password) || undefined,
  };
} catch {
  console.error(`URL broker tidak valid: ${URL_STR}. Probe tiruan memakai MQTT TCP, contoh mqtt://localhost:1883`);
  process.exit(1);
}

const ts = () => new Date().toLocaleTimeString('id-ID', { hour12: false });
const log = (...a) => console.log(`[${ts()}]`, ...a);

// ------------------------------------------------- probe + NVS tiruan
// Firmware menyimpan seq event, tare, baseline seal, dan mode di NVS. Tanpa ini, seq mulai dari 1
// lagi setiap program dijalankan dan dashboard membuang event itu sebagai kiriman ganda.
if (flag('reset-nvs')) rmSync(NVS_FILE, { force: true });
let savedNvs = null;
try {
  savedNvs = JSON.parse(readFileSync(NVS_FILE, 'utf8'));
} catch {
  /* belum ada */
}

const probe = new VirtualProbe(
  {
    id: ID,
    name: ID,
    hasBattery: flag('baterai'),
    batStart: 4050,
    rssiBase: -55,
    noiseSd: 0.9,
    resolution: 2.38, // 1 / 0,42 count per gram (Wokwi HX711 5 kg)
    cal: 0.42,
    initialLoad: LOAD_G,
    roomLux: 260,
    eventSeqStart: 0,
  },
  { now: Date.now(), rng: createRng(hashString(ID + ':' + Date.now())), root: ROOT },
);
if (savedNvs) {
  Object.assign(probe.nvs, savedNvs);
  probe.boot(Date.now(), 'power');
}
let nvsText = JSON.stringify(probe.nvs);
function persistNvs() {
  const t = JSON.stringify(probe.nvs);
  if (t === nvsText) return;
  nvsText = t;
  try {
    writeFileSync(NVS_FILE, t);
  } catch (err) {
    log('! NVS tiruan gagal disimpan:', err.message);
  }
}

// Client ID tetap seperti firmware mode perangkat asli: "pc-<id>-" + 6 digit heksa dari MAC
const CLIENT_ID = `pc-${ID}-${(hashString(ID) & 0xffffff).toString(16).padStart(6, '0')}`;
const T_STATUS = `${ROOT}/${ID}/status`;
const T_CMD = `${ROOT}/${ID}/cmd`;
const T_CTX = [`${ROOT}/ctx/zone`, `${ROOT}/ctx/freeze`];
const T_AKSI = `sim/${ID}/aksi`;

// ------------------------------------------------------- koneksi MQTT
// Soket TCP dibungkus agar daya putus bisa ditiru dengan jujur: probe berhenti mengirim tanpa
// menutup TCP, sehingga broker baru mengirim Last Will setelah 1,5 × keepalive (MQTT 3.1.1, 3.1.2.10).
let session = null;
let sessionNo = 0;

function openSession() {
  if (session) return session;
  const no = ++sessionNo;
  const sock = net.connect(target.port, target.host);
  sock.setNoDelay(true);
  const s = { no, sock, frozen: false, ending: false, client: null };
  const pipe = new Duplex({
    read() {},
    write(chunk, _enc, cb) {
      if (s.frozen || sock.destroyed) return cb();
      sock.write(chunk, cb);
    },
    final(cb) {
      if (!s.frozen) sock.end();
      cb();
    },
    destroy(err, cb) {
      if (!s.frozen) sock.destroy();
      cb(err);
    },
  });
  sock.on('data', (c) => !s.frozen && pipe.push(c));
  sock.on('end', () => !s.frozen && pipe.push(null));
  sock.on('error', (err) => {
    if (!s.frozen) pipe.destroy(err);
  });
  sock.on('close', () => {
    if (s.frozen) log(`  koneksi lama #${no} ditutup broker (keepalive habis atau diambil alih sesi baru)`);
    else pipe.destroy();
  });

  const client = new MqttClient(() => pipe, {
    clientId: CLIENT_ID,
    username: target.username,
    password: target.password,
    protocolId: 'MQTT',
    protocolVersion: 4,
    keepalive: KEEPALIVE,
    clean: false, // sesi persisten: perintah QoS 1 ditahan broker saat probe tidur
    reconnectPeriod: 0, // sambung ulang diatur model probe (Wi-Fi + boot), bukan mqtt.js
    connectTimeout: 8000,
    will: { topic: T_STATUS, payload: Buffer.from('offline'), qos: 1, retain: true },
  });
  s.client = client;
  client.on('connect', (ack) => {
    log(`MQTT tersambung #${no} sebagai ${CLIENT_ID} (sesi ${ack.sessionPresent ? 'lama dilanjutkan' : 'baru'})`);
    client.subscribe(Object.fromEntries([T_CMD, ...T_CTX].map((t) => [t, { qos: 1 }])), (err) => {
      if (err) log('! gagal berlangganan:', err.message);
    });
  });
  client.on('message', (topic, payload) => onMessage(topic, payload.toString()));
  client.on('error', (err) => log(`! MQTT #${no}: ${err.message}`));
  client.on('close', () => {
    if (session !== s || s.ending || s.frozen) return;
    // Koneksi putus tanpa diminta (broker mati, jaringan): perlakukan seperti Wi-Fi hilang sesaat
    session = null;
    try {
      client.end(true);
    } catch {
      /* abaikan */
    }
    log(`! koneksi #${no} ke ${target.host}:${target.port} putus. Mencoba lagi dalam 5 detik.`);
    const now = Date.now();
    probe.setWifi(false, now);
    setTimeout(() => probe.setWifi(true, Date.now()), 5000);
  });
  session = s;
  return s;
}

/** Tidur (mode Armed): DISCONNECT bersih, broker tidak mengirim Last Will. */
function closeSessionClean() {
  const s = session;
  if (!s) return;
  session = null;
  s.ending = true;
  s.client.end(false, () => log(`  koneksi #${s.no} ditutup bersih (DISCONNECT), probe tidur`));
}

/** Daya putus, Wi-Fi hilang, atau ESP.restart(): diam tanpa menutup TCP. */
function freezeSession(reason) {
  const s = session;
  if (!s) return;
  session = null;
  s.frozen = true;
  try {
    s.client.end(true);
  } catch {
    /* abaikan */
  }
  log(`  koneksi #${s.no} dibiarkan diam (${reason}); broker mengirim Last Will setelah ±${Math.round(KEEPALIVE * 1.5)} s atau saat sesi baru mengambil alih`);
}

/** Koneksi TCP ditutup paksa: broker langsung mengirim Last Will. */
function killSession() {
  const s = session;
  if (!s) return;
  session = null;
  s.ending = true;
  s.sock.destroy();
  try {
    s.client.end(true);
  } catch {
    /* abaikan */
  }
  log(`  koneksi #${s.no} ditutup paksa (TCP), broker langsung mengirim Last Will`);
}

function send(m) {
  const s = session;
  if (!s) {
    log(`! pesan ${m.topic} dibuang: belum ada koneksi`);
    return;
  }
  s.client.publish(m.topic, m.payload, { qos: m.qos ?? 0, retain: !!m.retain });
  const kind = m.topic.split('/').pop();
  if (kind === 'telemetry' && !LOG_TELEMETRY) return;
  log(`↑ ${kind} ${m.payload}${m.retain ? ' (retain)' : ''}`);
}

// Seperti firmware: pesan masuk ditaruh di antrean (inbox) dan diproses di loop berikutnya,
// jadi PUBACK sudah terkirim sebelum perintah seperti reboot dijalankan.
const inbox = [];

function onMessage(topic, text) {
  if (topic === T_CMD) {
    inbox.push(text);
    return;
  }
  if (T_CTX.includes(topic)) {
    log(`↓ ${topic.split('/').pop()} = ${text} (hanya dicatat; skor dihitung server)`);
  }
}

// ---------------------------------------------------- loop utama probe
const TICK_MS = 100;
let last = Date.now();
const loop = setInterval(() => {
  const now = Date.now();
  const dt = Math.min(1000, Math.max(1, now - last));
  last = now;
  while (inbox.length) {
    const text = inbox.shift();
    const up = probe.sessionUp;
    const res = probe.command(text, now);
    log(`↓ cmd "${text}" → ${res.ok ? (res.queued ? 'ditahan sampai sesi siap' : 'dijalankan') : 'ditolak: ' + res.reason}`);
    if (up && !probe.sessionUp) freezeSession('ESP.restart()');
  }
  const wasUp = probe.sessionUp;
  const out = probe.tick(now, dt);
  if (!wasUp && probe.sessionUp) openSession(); // Wi-Fi + MQTT siap menurut model probe
  for (const m of out) {
    if (m.fromBroker) continue; // Last Will dikirim broker sungguhan, bukan model
    send(m);
  }
  if (wasUp && !probe.sessionUp && probe.world.powered && !probe.awake) closeSessionClean();
  persistNvs();
}, TICK_MS);

// --------------------------------------------------------- kendali uji
const HELP = `Perintah probe tiruan ${ID}:
  buka | tutup                  tutup kaset dibuka / ditutup (reed)
  bocor <lux>                   cahaya masuk walau reed tertutup (0 = hilang)
  berat <g> | ambil <g> | tambah <g>   ubah isi di atas load cell
  angkat                        gerakan singkat (MOTION)
  guncang                       tiga guncangan dalam 2 detik (SHOCK)
  tamper buka | tamper tutup    kompartemen probe
  sensor <mpu6050|hx711|lux> <rusak|pulih>
  wifi mati | wifi nyala        Wi-Fi hilang tanpa menutup TCP (Last Will setelah 1,5 × keepalive)
  putus                         TCP ditutup paksa (Last Will langsung), tersambung lagi setelah 10 detik
  daya mati | daya nyala        daya putus / menyala lagi
  status                        keadaan probe
  keluar                        hentikan program (TCP ditutup, broker mengirim Last Will)`;

function action(line, from = 'terminal') {
  const [cmd, a1, a2] = String(line).trim().toLowerCase().split(/\s+/);
  const now = Date.now();
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
  const w = probe.world;
  const say = (t) => log(`• ${t}${from !== 'terminal' ? ` (dari ${from})` : ''}`);
  switch (cmd) {
    case '':
    case undefined:
      return;
    case 'bantuan':
    case 'help':
      console.log(HELP);
      return;
    case 'buka':
      probe.setLid(true);
      return say('tutup kaset dibuka');
    case 'tutup':
      probe.setLid(false);
      probe.setLightLeak(0);
      return say('tutup kaset ditutup');
    case 'bocor': {
      const lx = num(a1 ?? 40);
      if (Number.isNaN(lx)) return say('format: bocor <lux>');
      probe.setLightLeak(lx);
      return say(`cahaya bocor ${lx} lx`);
    }
    case 'berat':
    case 'ambil':
    case 'tambah': {
      const g = num(a1);
      if (Number.isNaN(g)) return say(`format: ${cmd} <gram>`);
      const next = cmd === 'berat' ? g : cmd === 'ambil' ? w.load - g : w.load + g;
      probe.setLoad(next);
      return say(`berat isi ${Math.round(w.load)} g`);
    }
    case 'angkat':
      probe.nudge(now);
      return say('probe diangkat/digerakkan');
    case 'guncang':
      for (let i = 0; i < 3; i++) probe.shock(now, now + i * 700);
      return say('tiga guncangan');
    case 'tamper':
      probe.setTamper(a1 !== 'tutup');
      return say(`kompartemen probe ${a1 === 'tutup' ? 'ditutup' : 'dibuka'}`);
    case 'sensor': {
      if (!['mpu6050', 'hx711', 'lux'].includes(a1) || !['rusak', 'pulih'].includes(a2)) return say('format: sensor <mpu6050|hx711|lux> <rusak|pulih>');
      probe.setFailing(a1, a2 === 'rusak');
      return say(`sensor ${a1} ${a2}`);
    }
    case 'wifi':
      if (a1 === 'mati') {
        probe.setWifi(false, now);
        freezeSession('Wi-Fi hilang');
        return say('Wi-Fi mati');
      }
      probe.setWifi(true, now);
      return say('Wi-Fi menyala');
    case 'putus':
      killSession();
      probe.setWifi(false, now);
      setTimeout(() => probe.setWifi(true, Date.now()), 10000);
      return say('koneksi diputus paksa, tersambung lagi dalam 10 detik');
    case 'daya':
      if (a1 === 'mati') {
        probe.setPower(false, now);
        freezeSession('daya putus');
        return say('daya mati');
      }
      probe.setPower(true, now);
      return say('daya menyala, probe boot');
    case 'status': {
      const s = probe.snapshot();
      console.log(
        `  daya ${s.powered ? 'ya' : 'tidak'} · bangun ${s.awake ? 'ya' : 'tidak'} · Wi-Fi ${s.wifi ? 'ya' : 'tidak'} · sesi MQTT ${s.sessionUp ? 'ya' : 'tidak'}\n` +
          `  mode ${s.mode} · sealed ${s.sealed ? 'ya' : 'tidak'} · tutup ${s.lidOpen ? 'terbuka' : 'tertutup'} · berat ${Math.round(s.load)} g · antrean event ${s.queue}\n` +
          `  seq event terakhir ${probe.nvs.seq} · NVS tiruan ${NVS_FILE}`,
      );
      return;
    }
    case 'keluar':
    case 'exit':
      return shutdown();
    default:
      return say(`perintah tidak dikenal: "${line}". Ketik bantuan.`);
  }
}

// Kanal kendali lewat MQTT (koneksi terpisah, tetap hidup walau probe tidur/mati)
const control = connect(`mqtt://${target.host}:${target.port}`, {
  clientId: `pc-tiruan-kendali-${ID}-${Math.random().toString(16).slice(2, 6)}`,
  username: target.username,
  password: target.password,
  clean: true,
  reconnectPeriod: 3000,
});
control.on('connect', () => control.subscribe(T_AKSI, { qos: 1 }));
control.on('message', (_t, payload) => action(payload.toString(), T_AKSI));
control.on('error', () => {});

const rl = process.stdin.isTTY || flag('stdin') ? readline.createInterface({ input: process.stdin }) : null;
rl?.on('line', (line) => action(line));

console.log(`Probe tiruan ${ID} → ${target.host}:${target.port} (client ID ${CLIENT_ID}, keepalive ${KEEPALIVE} s)`);
console.log(`Topik: ${ROOT}/${ID}/status|telemetry|event, perintah ${T_CMD}, kendali uji ${T_AKSI}`);
console.log(`NVS tiruan: ${NVS_FILE}${savedNvs ? ` (dilanjutkan, seq ${probe.nvs.seq})` : ' (baru)'}`);
console.log('Ketik "bantuan" untuk daftar perintah. Ctrl+C untuk berhenti.\n');

function shutdown() {
  clearInterval(loop);
  persistNvs();
  log('Berhenti. TCP ditutup tanpa DISCONNECT, broker akan mengirim Last Will.');
  if (session) {
    session.ending = true;
    session.sock.destroy();
  }
  control.end(true);
  rl?.close();
  setTimeout(() => process.exit(0), 200);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
