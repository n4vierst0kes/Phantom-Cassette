// Skenario dari JSON (Pengaturan › Skenario): daftar aksi fisik pada satu probe, masing-masing dengan jeda
// dalam detik. Formatnya dibuat untuk ditulis tangan, jadi validasinya memberi pesan per langkah.
// Aksi dijalankan pada probe virtual yang meniru firmware, sehingga event, telemetri, skor, alert, dan
// status offline muncul lewat jalur yang sama dengan probe sungguhan, bukan disisipkan langsung ke data.
import { ZONES, ZONE_INFO, FIRMWARE as FW, TIERS } from '../domain/constants.js';
import { sortedCodes } from '../domain/rules.js';
import { ROUTES, OPERATORS, routeById } from '../data/fleet.js';
import { fmtMax, fmtNum } from '../lib/format.js';

export const JSON_FORMAT = 'phantomcassette/skenario';
export const CONTAINER_G = 150; // wadah kosong di atas load cell, sama dengan autopilot
const MAX_STEPS = 200;
const MAX_JEDA_S = 3600;
export const DEFAULT_JEDA_S = 3;
const MAX_LOAD_G = 20000; // load cell 20 kg (daftar komponen tim)
const SENSOR_IDS = ['mpu6050', 'hx711', 'lux'];
const SENSOR_ALIAS = { mpu6050: 'mpu6050', mpu: 'mpu6050', hx711: 'hx711', hx: 'hx711', lux: 'lux', bh1750: 'lux', cahaya: 'lux' };
export const SENSOR_LABEL = { mpu6050: 'MPU6050', hx711: 'HX711', lux: 'BH1750' };

/** Aksi yang dikenal: nama baku, nama lain yang juga diterima, dan parameter yang boleh dipakai. */
export const ACTIONS = {
  gerak: { label: 'Gerakan', alias: ['movement', 'motion', 'gerakan'], keys: ['detik', 'kuat_g'] },
  guncang: { label: 'Guncangan berulang', alias: ['shock', 'shake', 'guncangan'], keys: ['kali'] },
  lid_terbuka: { label: 'Tutup kaset dibuka', alias: ['lid_open', 'lid_buka', 'tutup_dibuka', 'tutup_terbuka'], keys: [] },
  lid_tertutup: { label: 'Tutup kaset ditutup', alias: ['lid_close', 'lid_closed', 'lid_tutup', 'tutup_ditutup', 'tutup_tertutup'], keys: [] },
  berat: { label: 'Berat isi berubah', alias: ['weight', 'weight_change', 'perubahan_berat', 'perubahan_weight'], keys: ['gram', 'isi_gram'] },
  power_mati: { label: 'Daya probe dicabut', alias: ['power_off', 'power_dicabut', 'daya_mati', 'daya_dicabut', 'cabut_daya'], keys: [] },
  power_nyala: { label: 'Daya probe disambung lagi', alias: ['power_on', 'daya_nyala', 'daya_disambung'], keys: [] },
  wifi_putus: { label: 'Wi-Fi putus', alias: ['wifi_off', 'wifi_mati'], keys: [] },
  wifi_nyala: { label: 'Wi-Fi tersambung lagi', alias: ['wifi_on', 'wifi_sambung'], keys: [] },
  tamper_terbuka: { label: 'Kompartemen probe dibuka', alias: ['tamper', 'tamper_open', 'tamper_buka'], keys: [] },
  tamper_tertutup: { label: 'Kompartemen probe ditutup', alias: ['tamper_close', 'tamper_tutup'], keys: [] },
  sensor_gagal: { label: 'Sensor gagal dibaca', alias: ['sensor_fail'], keys: ['sensor'] },
  sensor_pulih: { label: 'Sensor normal lagi', alias: ['sensor_ok'], keys: ['sensor'] },
  zona: { label: 'Pindah zona', alias: ['zone'], keys: ['ke'] },
  jendela_beku: { label: 'Jendela beku', alias: ['freeze'], keys: ['aktif'] },
  tutup_trip: { label: 'Trip ditutup', alias: ['close_trip', 'trip_selesai', 'selesai_trip'], keys: [] },
  tunggu: { label: 'Tunggu', alias: ['wait'], keys: [] },
};
const ALIAS = new Map();
for (const [k, a] of Object.entries(ACTIONS)) {
  ALIAS.set(k, k);
  for (const x of a.alias) ALIAS.set(x, k);
}
const norm = (s) => String(s).trim().toLowerCase().replace(/[\s-]+/g, '_');
const TOP_KEYS = ['format', 'versi', 'nama', 'keterangan', 'probe', 'manual', 'awal', 'langkah'];
const AWAL_KEYS = ['nama_probe', 'depo', 'trip_baru', 'rute', 'operator', 'isi_gram', 'zona', 'seal', 'jendela_beku'];
const STEP_KEYS = ['jeda', 'aksi', 'ket', 'tunggu_tombol'];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const g = (n) => fmtNum(n);
const zoneOf = (v) => {
  if (typeof v !== 'string') return null;
  const u = v.trim().toUpperCase();
  return ZONES.includes(u) ? u : null;
};
const ZONE_LIST = ZONES.join(', ');

/** Pesan galat JSON.parse dengan nomor baris dan kolom. */
function jsonError(text, err) {
  const msg = String(err?.message || err);
  let where = '';
  const lc = /line (\d+) column (\d+)/.exec(msg);
  const pos = /position (\d+)/.exec(msg);
  if (lc) where = ` (baris ${lc[1]}, kolom ${lc[2]})`;
  else if (pos) {
    const p = Number(pos[1]);
    const before = text.slice(0, p);
    where = ` (baris ${before.split('\n').length}, kolom ${p - before.lastIndexOf('\n')})`;
  }
  return `Bukan JSON yang valid${where}. Periksa koma, tanda kutip ganda, dan kurung. Pesan browser: ${msg}`;
}

function parseAwal(a, errors, warnings) {
  const d = { tripBaru: true, rute: null, operator: OPERATORS[0], isiGram: 1000, zona: 'TRANSIT', seal: true, jendelaBeku: false, namaProbe: null, depo: null };
  if (a === undefined) return d;
  if (!isObj(a)) {
    errors.push('"awal" harus berupa objek, misalnya { "trip_baru": true, "zona": "TRANSIT" }');
    return d;
  }
  for (const k of Object.keys(a)) if (!AWAL_KEYS.includes(k)) warnings.push(`awal: kunci "${k}" tidak dikenal, diabaikan`);
  const bool = (k, key) => {
    if (a[k] === undefined) return;
    if (typeof a[k] !== 'boolean') errors.push(`awal.${k} harus true atau false`);
    else d[key] = a[k];
  };
  const text = (k, key, max) => {
    if (a[k] === undefined) return;
    if (typeof a[k] !== 'string' || !a[k].trim() || a[k].trim().length > max) errors.push(`awal.${k} harus teks 1–${max} karakter`);
    else d[key] = a[k].trim();
  };
  bool('trip_baru', 'tripBaru');
  bool('seal', 'seal');
  bool('jendela_beku', 'jendelaBeku');
  text('operator', 'operator', 40);
  text('nama_probe', 'namaProbe', 40);
  text('depo', 'depo', 60);
  if (a.rute !== undefined) {
    const r = typeof a.rute === 'string' ? ROUTES.find((x) => x.id.toLowerCase() === a.rute.trim().toLowerCase()) : null;
    if (!r) errors.push(`awal.rute tidak dikenal. Pilihan: ${ROUTES.map((x) => x.id).join(', ')}`);
    else d.rute = r.id;
  }
  if (a.isi_gram !== undefined) {
    if (!isNum(a.isi_gram) || a.isi_gram < 0 || a.isi_gram > MAX_LOAD_G - CONTAINER_G) errors.push(`awal.isi_gram harus angka 0–${g(MAX_LOAD_G - CONTAINER_G)}`);
    else d.isiGram = a.isi_gram;
  }
  if (a.zona !== undefined) {
    const z = zoneOf(a.zona);
    if (!z) errors.push(`awal.zona harus salah satu dari ${ZONE_LIST}`);
    else d.zona = z;
  }
  if (!d.tripBaru) {
    const unused = ['rute', 'operator', 'isi_gram', 'zona', 'seal', 'jendela_beku'].filter((k) => a[k] !== undefined);
    if (unused.length) warnings.push(`awal: ${unused.join(', ')} hanya dipakai bila trip_baru true`);
  }
  return d;
}

function parseStep(raw, i, manual, errors, warnings) {
  const P = `Langkah ${i + 1}`;
  if (!isObj(raw)) {
    errors.push(`${P}: harus berupa objek, misalnya { "jeda": 3, "aksi": "lid_terbuka" }`);
    return null;
  }
  const name = raw.aksi == null ? '' : norm(raw.aksi);
  const aksi = ALIAS.get(name);
  if (!aksi) {
    errors.push(name ? `${P}: aksi "${raw.aksi}" tidak dikenal. Pilihan: ${Object.keys(ACTIONS).join(', ')}` : `${P}: "aksi" wajib diisi`);
    return null;
  }
  const spec = ACTIONS[aksi];
  for (const k of Object.keys(raw)) if (!STEP_KEYS.includes(k) && !spec.keys.includes(k)) warnings.push(`${P}: kunci "${k}" tidak dipakai aksi ${aksi}, diabaikan`);
  const s = { n: i + 1, aksi, jeda: DEFAULT_JEDA_S, gate: !!manual, ket: null };
  const before = errors.length;
  if (raw.jeda !== undefined) {
    if (!isNum(raw.jeda) || raw.jeda < 0 || raw.jeda > MAX_JEDA_S) errors.push(`${P}: "jeda" harus angka detik 0–${g(MAX_JEDA_S)}`);
    else s.jeda = raw.jeda;
  }
  if (raw.tunggu_tombol !== undefined) {
    if (typeof raw.tunggu_tombol !== 'boolean') errors.push(`${P}: "tunggu_tombol" harus true atau false`);
    else s.gate = raw.tunggu_tombol || !!manual;
  }
  if (raw.ket !== undefined) {
    if (typeof raw.ket !== 'string' || raw.ket.length > 120) errors.push(`${P}: "ket" harus teks maks. 120 karakter`);
    else s.ket = raw.ket.trim() || null;
  }
  const num = (k, lo, hi, def, unit = '') => {
    if (raw[k] === undefined) return def;
    if (!isNum(raw[k]) || raw[k] < lo || raw[k] > hi) {
      errors.push(`${P}: "${k}" harus angka ${fmtMax(lo)}–${fmtMax(hi)}${unit}`);
      return def;
    }
    return raw[k];
  };
  switch (aksi) {
    case 'gerak':
      s.detik = num('detik', 0.2, 60, 2, ' detik');
      s.kuatG = num('kuat_g', 0.05, 1.5, 0.35, ' g');
      break;
    case 'guncang':
      if (raw.kali !== undefined && (!Number.isInteger(raw.kali) || raw.kali < 1 || raw.kali > 10)) errors.push(`${P}: "kali" harus bilangan bulat 1–10`);
      else s.kali = raw.kali ?? null; // null = GUNCANG_N firmware saat dijalankan
      break;
    case 'berat': {
      const hasG = raw.gram !== undefined;
      const hasIsi = raw.isi_gram !== undefined;
      if (hasG === hasIsi) errors.push(`${P}: isi salah satu, "gram" (perubahan, misalnya -350) atau "isi_gram" (berat isi baru)`);
      else if (hasG) {
        if (!isNum(raw.gram) || raw.gram === 0 || Math.abs(raw.gram) > MAX_LOAD_G) errors.push(`${P}: "gram" harus angka bukan nol, ±${g(MAX_LOAD_G)}`);
        else s.gram = raw.gram;
      } else {
        s.isiGram = num('isi_gram', 0, MAX_LOAD_G - CONTAINER_G, null, ' g');
      }
      break;
    }
    case 'sensor_gagal':
    case 'sensor_pulih': {
      const id = typeof raw.sensor === 'string' ? SENSOR_ALIAS[norm(raw.sensor)] : null;
      if (!id) errors.push(`${P}: "sensor" harus salah satu dari ${SENSOR_IDS.join(', ')}`);
      else s.sensor = id;
      break;
    }
    case 'zona': {
      const z = zoneOf(raw.ke);
      if (!z) errors.push(`${P}: "ke" harus salah satu dari ${ZONE_LIST}`);
      else s.ke = z;
      break;
    }
    case 'jendela_beku':
      if (raw.aktif !== undefined && typeof raw.aktif !== 'boolean') errors.push(`${P}: "aktif" harus true atau false`);
      else s.aktif = raw.aktif ?? true;
      break;
    default:
      break;
  }
  return errors.length > before ? null : s;
}

/**
 * Membaca dan memeriksa skenario JSON (teks atau objek).
 * @returns {{ok:boolean, errors:string[], warnings:string[], scenario?:object}}
 */
export function parseScenario(input) {
  const errors = [];
  const warnings = [];
  let obj = input;
  if (typeof input === 'string') {
    if (!input.trim()) return { ok: false, errors: ['Isi JSON masih kosong'], warnings };
    try {
      obj = JSON.parse(input);
    } catch (err) {
      return { ok: false, errors: [jsonError(input, err)], warnings };
    }
  }
  if (!isObj(obj)) return { ok: false, errors: ['Isi harus berupa objek JSON: { "probe": "probe01", "langkah": [ ... ] }'], warnings };
  for (const k of Object.keys(obj)) if (!TOP_KEYS.includes(k)) warnings.push(`Kunci "${k}" tidak dikenal, diabaikan`);
  if (obj.format !== undefined && obj.format !== JSON_FORMAT) errors.push(`"format" harus "${JSON_FORMAT}"`);
  if (obj.versi !== undefined && obj.versi !== 1) errors.push('"versi" yang didukung hanya 1');
  const nama = typeof obj.nama === 'string' && obj.nama.trim() ? obj.nama.trim().slice(0, 80) : 'Skenario JSON';
  const keterangan = typeof obj.keterangan === 'string' ? obj.keterangan.trim().slice(0, 400) : '';
  const probe = typeof obj.probe === 'string' ? obj.probe.trim() : '';
  if (!probe) errors.push('"probe" wajib diisi, misalnya "probe01"');
  else if (!/^[A-Za-z0-9_-]{1,32}$/.test(probe)) errors.push('"probe" hanya boleh huruf, angka, - dan _ (maks. 32 karakter)');
  if (obj.manual !== undefined && typeof obj.manual !== 'boolean') errors.push('"manual" harus true atau false');
  const manual = obj.manual === true;
  const awal = parseAwal(obj.awal, errors, warnings);
  const langkah = [];
  if (!Array.isArray(obj.langkah) || !obj.langkah.length) errors.push('"langkah" harus berupa daftar berisi minimal 1 langkah: [ { "jeda": 3, "aksi": "gerak" } ]');
  else if (obj.langkah.length > MAX_STEPS) errors.push(`"langkah" maksimal ${MAX_STEPS}`);
  else
    obj.langkah.forEach((raw, i) => {
      const s = parseStep(raw, i, manual, errors, warnings);
      if (s) langkah.push(s);
    });
  if (errors.length) return { ok: false, errors, warnings };
  const durasiS = langkah.reduce((t, s) => t + (s.gate ? 0 : s.jeda), 0);
  return { ok: true, errors, warnings, scenario: { nama, keterangan, probe, manual, awal, langkah, durasiS } };
}

/** Keterangan bawaan satu langkah. */
export function captionOf(s) {
  if (s.ket) return s.ket;
  switch (s.aksi) {
    case 'gerak':
      return `Gerakan ${fmtMax(s.detik, 1)} dtk`;
    case 'guncang':
      return `Guncangan ${s.kali ?? FW.shockN}×`;
    case 'berat':
      return s.gram != null ? `Berat isi ${s.gram > 0 ? '+' : '−'}${g(Math.abs(s.gram))} g` : `Berat isi menjadi ${g(s.isiGram)} g`;
    case 'sensor_gagal':
      return `Sensor ${SENSOR_LABEL[s.sensor]} gagal dibaca`;
    case 'sensor_pulih':
      return `Sensor ${SENSOR_LABEL[s.sensor]} normal lagi`;
    case 'zona':
      return `Zona → ${ZONE_INFO[s.ke].label}`;
    case 'jendela_beku':
      return s.aktif ? 'Jendela beku aktif' : 'Jendela beku nonaktif';
    case 'tunggu':
      return 'Tunggu';
    default:
      return ACTIONS[s.aksi].label;
  }
}

/** Waktu Last Will: broker memutus sesi setelah 1,5 × keepalive tanpa paket. */
export const lwtS = () => Math.round(FW.keepaliveS * 1.5);

/**
 * Perkiraan apa yang akan tercatat dashboard untuk tiap langkah, dengan ambang dan bobot yang sedang dipakai.
 * Hanya perkiraan: hasil sebenarnya ditentukan probe virtual (noise, waktu diam, batas waktu transit).
 */
export function predictScenario(scn, rules) {
  const w = (c) => rules?.weights?.[c] ?? 0;
  const a = scn.awal;
  const st = a.tripBaru
    ? { trip: true, zone: a.zona, freeze: a.jendelaBeku, sealed: a.seal, base: a.isiGram, isi: a.isiGram, lid: false, online: true, offline: false }
    : { trip: null, zone: null, freeze: null, sealed: null, base: null, isi: null, lid: false, online: true, offline: false };
  const codes = {};
  const hit = (c) => {
    codes[c] = (codes[c] || 0) + 1;
    return `${c} (+${w(c)})`;
  };
  const scored = (txt, code) => {
    if (st.trip === false) return `${txt}; di luar trip, tidak dinilai`;
    if (st.trip === null) return `${txt}; ${code} bila ada trip berjalan`;
    return `${txt} → ${hit(code)}`;
  };
  const silent = () => (!st.online ? 'probe mati: tidak ada event' : null);
  const rows = scn.langkah.map((s) => {
    let out;
    switch (s.aksi) {
      case 'gerak':
        out = silent();
        if (out) break;
        if (s.kuatG <= FW.motionG) out = `terlalu lemah untuk MOTION (ambang ${fmtMax(FW.motionG)} g)`;
        else if (st.trip === false) out = 'MOTION; di luar trip, tidak dinilai';
        else if (st.freeze === true) out = scored('MOTION', 'C4');
        else if (st.freeze === false) out = 'MOTION; tidak dinilai karena jendela beku tidak aktif';
        else out = 'MOTION; C4 bila jendela beku aktif';
        break;
      case 'guncang': {
        out = silent();
        if (out) break;
        const k = s.kali ?? FW.shockN;
        out = k >= FW.shockN ? scored('SHOCK', 'C5') : `${k} puncak, kurang dari ${FW.shockN}: tidak ada SHOCK`;
        break;
      }
      case 'lid_terbuka':
        out = st.lid ? 'tutup sudah terbuka' : silent() || (st.zone === 'PREPARASI' ? 'LID_OPEN; diizinkan di Preparasi' : scored('LID_OPEN', 'C1'));
        st.lid = true;
        break;
      case 'lid_tertutup':
        out = !st.lid ? 'tutup sudah tertutup' : silent() || 'LID_CLOSE';
        st.lid = false;
        break;
      case 'berat': {
        const next = s.gram != null ? (st.isi ?? 0) + s.gram : s.isiGram;
        out = silent();
        if (!out) {
          if (st.sealed === false || st.trip === false) out = 'berat berubah; belum Seal, tidak dinilai';
          else if (st.sealed === null) out = `berat berubah; C2 bila trip sudah Seal dan selisihnya melewati ambang`;
          else if (st.zone === 'PREPARASI') out = 'berat berubah; diizinkan di Preparasi';
          else {
            const d = next - st.base;
            const thr = Math.max(FW.c2Pct * Math.abs(st.base), FW.c2MinG, FW.c2NoiseFactor * 1.5);
            out =
              Math.abs(d) >= thr
                ? scored(`WEIGHT_DELTA ${d > 0 ? '+' : '−'}${g(Math.abs(d))} g setelah diam ${fmtMax(FW.stillMs / 1000, 1)} dtk`, 'C2')
                : `selisih ${g(Math.abs(d))} g di bawah ambang C2 (±${g(thr)} g): tidak ada event`;
          }
        }
        st.isi = Math.max(0, next);
        break;
      }
      case 'power_mati':
      case 'wifi_putus':
        if (s.aksi === 'power_mati') st.online = false;
        out = `status offline ±${lwtS()} dtk kemudian (Last Will)`;
        if (st.trip === true) out += st.zone === 'TRANSIT' ? '; di Transit offline masih diizinkan sampai batas waktu, jadi C8 belum muncul' : ` → ${hit('C8')}`;
        st.offline = true;
        break;
      case 'power_nyala':
      case 'wifi_nyala':
        if (s.aksi === 'power_nyala') st.online = true;
        st.offline = false;
        out = s.aksi === 'power_nyala' ? 'probe boot lalu online lagi' : 'probe tersambung lagi, event yang tertahan dikirim';
        break;
      case 'tamper_terbuka':
        out = silent() || scored('TAMPER', 'C7');
        break;
      case 'tamper_tertutup':
        out = silent() || 'TAMPER kembali tertutup';
        break;
      case 'sensor_gagal':
        out = silent() || scored(`SENSOR_FAIL setelah ${FW.failN}× gagal baca`, 'C9');
        break;
      case 'sensor_pulih':
        out = 'sensor terbaca lagi';
        break;
      case 'zona':
        out = st.trip === false ? 'tidak ada trip berjalan: langkah dilewati' : `zona ${ZONE_INFO[s.ke].label}`;
        if (st.trip !== false) {
          if (st.offline && st.zone === 'TRANSIT' && s.ke !== 'TRANSIT' && !codes.C8) out += ` → probe masih offline, ${hit('C8')}`;
          st.zone = s.ke;
        }
        break;
      case 'jendela_beku':
        out = st.trip === false ? 'tidak ada trip berjalan: langkah dilewati' : s.aktif ? 'gerakan sesudah ini dinilai C4' : 'gerakan tidak dinilai lagi';
        if (st.trip !== false) st.freeze = s.aktif;
        break;
      case 'tutup_trip':
        out = st.trip === false ? 'tidak ada trip berjalan: langkah dilewati' : 'trip ditutup, skor akhir tercatat';
        st.trip = false;
        break;
      default:
        out = '–';
    }
    return { n: s.n, out };
  });
  let raw = 0;
  for (const [c, n] of Object.entries(codes)) raw += w(c) * (c === 'C5' ? Math.min(n, rules?.c5MaxPerTrip ?? 2) : 1);
  const score = Math.min(100, raw);
  const tier = score >= (rules?.tierHigh ?? 60) ? 'high' : score >= (rules?.tierMedium ?? 30) ? 'medium' : 'low';
  return { rows, codes: sortedCodes(codes), raw, score, tier, known: a.tripBaru };
}

// Waktu tunggu tiap langkah persiapan (ms): cukup untuk rata-rata HX711, diam 2 detik, dan event terkirim.
const SETTLE = { power: 2400, trip: 2400, prep: 1500, lid: 1500, tare: 1500, fill: 3200, close: 2600, seal: 3600, zone: 1500, freeze: 1000 };
const START_MS = 200; // Simulator.runJsonScenario: langkah pertama 200 ms setelah tombol Jalankan
const OFFLINE_SETTLE_MS = 2000;

/** Lama langkah persiapan otomatis (ms) sebelum langkah pertama di file. */
export function setupMs(awal) {
  if (!awal.tripBaru) return START_MS;
  return (
    START_MS +
    SETTLE.power + SETTLE.trip + SETTLE.prep + SETTLE.lid + SETTLE.tare + SETTLE.fill + SETTLE.close +
    (awal.seal ? SETTLE.seal : 0) +
    (awal.zona !== 'PREPARASI' ? SETTLE.zone : 0) +
    (awal.jendelaBeku ? SETTLE.freeze : 0)
  );
}

/** Langkah jaringan terakhir memutus probe (daya dicabut atau Wi-Fi putus): skenario menunggu Last Will. */
export function endsOffline(scn) {
  const last = [...scn.langkah].reverse().find((s) => ['power_mati', 'power_nyala', 'wifi_putus', 'wifi_nyala'].includes(s.aksi));
  return !!last && (last.aksi === 'power_mati' || last.aksi === 'wifi_putus');
}

/** Perkiraan lama skenario (ms), tanpa waktu menunggu tombol Lanjut. */
export function estimateMs(scn) {
  return setupMs(scn.awal) + scn.durasiS * 1000 + (endsOffline(scn) ? lwtS() * 1000 + OFFLINE_SETTLE_MS : 0);
}

/**
 * Langkah untuk Simulator.runScenario. `ctx`: { id, probe, op, sim, notify }.
 * Langkah persiapan (auto) menyiapkan trip seperti operator sungguhan: Vault → Preparasi → isi → Seal → zona awal.
 */
export function buildJsonSteps(scn, { id, probe, op, sim, notify }) {
  const a = scn.awal;
  const by = a.operator;
  const ref = { trip: null };
  const tripId = () => ref.trip ?? op.activeTrip(id)?.id ?? null;
  const needTrip = () => {
    const t = tripId();
    if (!t || op.tripById(t)?.status !== 'active') throw new Error('probe tidak punya trip berjalan');
    return t;
  };
  const list = [];
  const safe = (label, fn) => (now) => {
    try {
      fn(now);
    } catch (err) {
      notify(`${label}: ${err.message}`);
    }
  };
  const auto = (caption, fn, settle) => list.push({ caption, run: safe(caption, fn), settle, auto: true });

  auto('Skenario dimulai', () => {}, 0);
  if (a.tripBaru) {
    const route = routeById(a.rute) ?? routeById(op.deviceRoutes?.(id)?.[0]) ?? routeById('R01');
    auto(
      'Persiapan · probe dinyalakan dan disiapkan',
      (now) => {
        const cur = op.activeTrip(id);
        if (cur) op.closeTrip(cur.id, { by, note: 'ditutup operator' });
        const patch = {};
        if (a.namaProbe) patch.name = a.namaProbe;
        if (a.depo) patch.depot = a.depo;
        if (Object.keys(patch).length) op.updateDevice(id, patch);
        probe.setPower(true, now);
        probe.setWifi(true, now);
        probe.setTamper(false);
        probe.setLid(false);
        probe.setLightLeak(0);
        for (const s of SENSOR_IDS) probe.setFailing(s, false);
        if (probe.nvs.calibrated === false) probe.setCalibrated(true);
        if (!probe.awake) probe.wakeBySerial(now);
        probe.setLoad(CONTAINER_G);
        op.command(id, 'mode live', { by });
        op.command(id, 'tare', { by });
      },
      SETTLE.power,
    );
    auto(
      'Persiapan · trip baru di zona Vault',
      (now) => {
        const t = op.startTrip({
          deviceId: id,
          routeId: route.id,
          operator: by,
          schedule: [
            { zone: 'PREPARASI', due: now + 5 * 60e3 },
            { zone: 'TRANSIT', due: now + 10 * 60e3 },
            { zone: 'ATM', due: now + (20 + route.transitMin) * 60e3 },
          ],
        });
        ref.trip = t?.id ?? null;
      },
      SETTLE.trip,
    );
    auto('Persiapan · zona Preparasi', () => op.setZone(needTrip(), 'PREPARASI', { by }), SETTLE.prep);
    auto('Persiapan · tutup kaset dibuka', () => probe.setLid(true), SETTLE.lid);
    auto('Persiapan · tare wadah kosong', () => op.command(id, 'tare', { by }), SETTLE.tare);
    auto(`Persiapan · kaset diisi ${g(a.isiGram)} g`, () => probe.setLoad(CONTAINER_G + a.isiGram), SETTLE.fill);
    auto('Persiapan · tutup kaset ditutup', () => probe.setLid(false), SETTLE.close);
    if (a.seal)
      auto(
        'Persiapan · Seal (baseline berat)',
        () => {
          const r = op.seal(needTrip(), { by });
          if (r && r.ok === false) throw new Error(r.reason || 'Seal ditolak');
        },
        SETTLE.seal,
      );
    if (a.zona !== 'PREPARASI') auto(`Persiapan · zona ${ZONE_INFO[a.zona].label}`, () => op.setZone(needTrip(), a.zona, { by }), SETTLE.zone);
    if (a.jendelaBeku) auto('Persiapan · jendela beku aktif', () => op.setFreeze(needTrip(), true, { by }), SETTLE.freeze);
  }

  for (const s of scn.langkah) {
    const run = (now) => {
      switch (s.aksi) {
        case 'gerak':
          probe.nudge(now, s.kuatG, s.detik * 1000);
          break;
        case 'guncang': {
          const k = s.kali ?? FW.shockN;
          for (let i = 0; i < k; i++) probe.shock(now, now + i * 700);
          break;
        }
        case 'lid_terbuka':
          probe.setLid(true);
          break;
        case 'lid_tertutup':
          probe.setLid(false);
          break;
        case 'berat':
          probe.setLoad(Math.max(0, s.gram != null ? probe.world.load + s.gram : CONTAINER_G + s.isiGram));
          break;
        case 'power_mati':
        case 'power_nyala':
          sim.act(id, 'power', s.aksi === 'power_nyala');
          break;
        case 'wifi_putus':
        case 'wifi_nyala':
          sim.act(id, 'wifi', s.aksi === 'wifi_nyala');
          break;
        case 'tamper_terbuka':
        case 'tamper_tertutup':
          probe.setTamper(s.aksi === 'tamper_terbuka');
          break;
        case 'sensor_gagal':
        case 'sensor_pulih':
          probe.setFailing(s.sensor, s.aksi === 'sensor_gagal');
          break;
        case 'zona':
          op.setZone(needTrip(), s.ke, { by });
          break;
        case 'jendela_beku':
          op.setFreeze(needTrip(), s.aktif, { by });
          break;
        case 'tutup_trip':
          op.closeTrip(needTrip(), { by });
          break;
        default:
          break;
      }
    };
    list.push({ caption: captionOf(s), run: safe(`Langkah ${s.n}`, run), settle: 0, auto: false, gate: s.gate, jedaMs: s.jeda * 1000 });
  }

  // Daya dicabut atau Wi-Fi putus di akhir: tunggu status offline (Last Will) sebelum skenario dinyatakan selesai
  if (endsOffline(scn)) {
    list.push({
      caption: 'Status offline diterima dari broker (Last Will)',
      waitFor: () => op.deviceStatus(id) === 'offline',
      timeout: lwtS() * 1000 + 35000,
      settle: OFFLINE_SETTLE_MS, // watchdog server (tiap 1 dtk) mencatat C8 lebih dulu sebelum hasil dihitung
      auto: true,
    });
  }

  for (let i = 0; i < list.length; i++) {
    const next = list[i + 1];
    list[i].after = (list[i].settle || 0) + (next && !next.auto && !next.gate ? next.jedaMs : 0);
  }
  list.at(-1).result = () => {
    const t = ref.trip ? op.tripById(ref.trip) : op.activeTrip(id);
    if (!t) return 'Skenario selesai';
    const codes = sortedCodes(t.codes);
    return `Selesai · ${t.id}: skor ${t.score} · ${TIERS[t.tier]?.label ?? t.tier}${codes.length ? ` · ${codes.join(' + ')}` : ''}`;
  };
  return list;
}
