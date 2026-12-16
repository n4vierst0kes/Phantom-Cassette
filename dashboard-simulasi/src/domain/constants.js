import { reactive } from 'vue';

// Konstanta domain PhantomCassette. Sumber: Proposal Revisi 2 (Bab III, 4.3, 4.6, Bab V)
// dan wokwi/sketch.ino (bagian 4 dan 5). Bila desain berubah, ubah di sini saja.

export const ZONES = ['VAULT', 'PREPARASI', 'TRANSIT', 'ATM'];

export const ZONE_INFO = {
  VAULT: { label: 'Vault', hint: 'Mulai trip, kaset disimpan' },
  PREPARASI: { label: 'Preparasi', hint: 'Tutup boleh dibuka, isi diubah, lalu Seal' },
  TRANSIT: { label: 'Transit', hint: 'Kaset dibawa, tidak boleh dibuka' },
  ATM: { label: 'ATM', hint: 'Serah terima, operator menutup trip' },
};

// Tipe event dari probe (firmware) dan event yang dibuat server (dashboard).
export const EVENT_TYPES = {
  LID_OPEN: { label: 'Tutup dibuka', source: 'probe' },
  LID_CLOSE: { label: 'Tutup ditutup', source: 'probe' },
  WEIGHT_DELTA: { label: 'Berat berubah', source: 'probe' },
  MOTION: { label: 'Gerakan', source: 'probe' },
  SHOCK: { label: 'Guncangan berulang', source: 'probe' },
  TAMPER: { label: 'Kompartemen probe', source: 'probe' },
  SENSOR_FAIL: { label: 'Sensor gagal dibaca', source: 'probe' },
  OFFLINE: { label: 'Probe offline', source: 'server' },
  CHECKPOINT_MISSED: { label: 'Checkpoint terlewat', source: 'server' },
};

export const EVENT_TYPE_KEYS = Object.keys(EVENT_TYPES);

// Tabel reason code 4.3.1. Bobot C7, C8, C9 masih usulan di proposal.
export const REASON_CODES = {
  C1: { title: 'Tutup dibuka di luar zona yang diizinkan', short: 'Tutup dibuka', weight: 60, source: 'Reed + BH1750' },
  C2: { title: 'Berat isi berubah melebihi ambang', short: 'Berat berubah', weight: 50, source: 'Load cell + HX711' },
  C3: { title: 'Tidak tercatat di checkpoint terjadwal', short: 'Checkpoint terlewat', weight: 25, source: 'Jadwal server' },
  C4: { title: 'Bergerak pada jendela beku', short: 'Gerak saat beku', weight: 30, source: 'MPU6050 + jadwal' },
  C5: { title: 'Guncangan tidak wajar berulang', short: 'Guncangan', weight: 15, source: 'MPU6050', maxPerTrip: 2 },
  C6: { title: 'Dicadangkan (menunggu definisi tim)', short: 'Dicadangkan', weight: 0, reserved: true },
  C7: { title: 'Kompartemen probe dibuka (tamper)', short: 'Tamper', weight: 60, source: 'Saklar tamper', proposed: true },
  C8: { title: 'Probe offline tidak terjadwal', short: 'Offline', weight: 30, source: 'Last Will + heartbeat', proposed: true },
  C9: { title: 'Sensor gagal dibaca', short: 'Sensor gagal', weight: 30, source: 'Firmware', proposed: true },
};

export const ACTIVE_CODES = ['C1', 'C2', 'C3', 'C4', 'C5', 'C7', 'C8', 'C9'];

export const TIERS = {
  low: { key: 'low', label: 'Rendah', action: 'Dicatat saja' },
  medium: { key: 'medium', label: 'Sedang', action: 'Perlu dicermati' },
  high: { key: 'high', label: 'Tinggi', action: 'Alert, wajib di-acknowledge' },
};

export const DEFAULT_RULES = {
  weights: Object.fromEntries(ACTIVE_CODES.map((c) => [c, REASON_CODES[c].weight])),
  tierMedium: 30,
  tierHigh: 60,
  c5MaxPerTrip: 2,
  checkpointToleranceMin: 5,
  heartbeatMissFactor: 2,
};

// Ambang di firmware (bagian 4 wokwi/sketch.ino sim-v1.0 dan firmware/phantomcassette_probe hw-v1.0, nilainya sama).
// Di dashboard utama nilai ini read-only. Di edisi simulasi, FIRMWARE adalah salinan reaktif yang dipakai probe
// virtual dan bisa diubah di Pengaturan > Ambang probe; FIRMWARE_DEFAULTS tetap berisi nilai firmware asli.
export const FIRMWARE_DEFAULTS = Object.freeze({
  version: 'sim-v1.0',
  telemetryMs: 2000,
  heartbeatS: 300,
  keepaliveS: 30,
  luxOpen: 20,
  luxHyst: 5,
  c2Pct: 0.03,
  c2NoiseFactor: 5,
  c2MinG: 10,
  stillMs: 2000,
  motionG: 0.1,
  motionGapMs: 10000,
  shockG: 1.8,
  shockRearmG: 1.5,
  shockWindowMs: 60000,
  shockN: 3,
  failN: 3,
  debounceMs: 50,
  eventQueue: 32,
  resendMs: 10000,
});

export const FIRMWARE = reactive({ ...FIRMWARE_DEFAULTS });

// Ambang yang boleh diubah untuk probe virtual. `scale` mengubah satuan simpan ke satuan tampilan
// (mis. ms disimpan, detik ditampilkan). `name` = nama konstanta di kedua firmware, agar nilai hasil
// percobaan bisa dipindahkan ke firmware lalu di-flash ulang.
export const FIRMWARE_PARAMS = [
  { key: 'luxOpen', group: 'c1', label: 'Ambang cahaya tutup terbuka', unit: 'lx', min: 1, max: 1000, step: 1, name: 'LUX_OPEN_LX', desc: 'Cahaya di atas nilai ini dianggap tutup terbuka (konfirmasi selain reed).' },
  { key: 'luxHyst', group: 'c1', label: 'Histeresis cahaya', unit: 'lx', min: 0, max: 100, step: 1, name: 'LUX_HYST_LX', desc: 'Tutup dianggap tertutup lagi setelah cahaya turun di bawah ambang dikurangi nilai ini.' },
  { key: 'c2Pct', group: 'c2', label: 'Ambang berat relatif', unit: '%', min: 0.5, max: 50, step: 0.5, scale: 100, name: 'C2_PERSEN', desc: 'Perubahan berat minimal, dalam persen baseline saat Seal.' },
  { key: 'c2NoiseFactor', group: 'c2', label: 'Kelipatan noise', unit: '×', min: 1, max: 20, step: 0.5, name: 'C2_KALI_NOISE', desc: 'Perubahan berat minimal, dalam kelipatan noise yang diukur saat Seal.' },
  { key: 'c2MinG', group: 'c2', label: 'Batas bawah absolut', unit: 'g', min: 1, max: 500, step: 1, name: 'C2_MIN_GRAM', desc: 'Ambang C2 = nilai terbesar dari ketiga batas ini.' },
  { key: 'stillMs', group: 'c2', label: 'Waktu diam sebelum menimbang', unit: 'dtk', min: 0.4, max: 30, step: 0.2, scale: 0.001, name: 'DIAM_MS', desc: 'C2 hanya dinilai saat kaset diam dan berat stabil selama waktu ini.' },
  { key: 'motionG', group: 'gerak', label: 'Ambang gerakan', unit: 'g', min: 0.02, max: 2, step: 0.01, name: 'GERAK_G', desc: 'Perubahan vektor akselerasi yang dianggap gerakan (MOTION, C4 saat jendela beku).' },
  { key: 'motionGapMs', group: 'gerak', label: 'Jeda antar-event gerakan', unit: 'dtk', min: 1, max: 120, step: 1, scale: 0.001, name: 'JEDA_EVENT_GERAK_MS', desc: 'MOTION dikirim paling sering sekali dalam jeda ini.' },
  { key: 'shockG', group: 'gerak', label: 'Ambang puncak guncangan', unit: 'g', min: 1.1, max: 8, step: 0.1, name: 'GUNCANG_G', desc: 'Puncak |a| yang dihitung sebagai satu guncangan (MPU6050 ±8 g).' },
  { key: 'shockRearmG', group: 'gerak', label: 'Re-arm guncangan', unit: 'g', min: 1, max: 7.9, step: 0.1, name: 'GUNCANG_REARM_G', desc: '|a| harus turun di bawah nilai ini sebelum puncak berikutnya dihitung.' },
  { key: 'shockN', group: 'gerak', label: 'Jumlah puncak untuk C5', unit: 'puncak', min: 1, max: 10, step: 1, name: 'GUNCANG_N', desc: 'SHOCK dikirim setelah sekian puncak dalam satu jendela.' },
  { key: 'shockWindowMs', group: 'gerak', label: 'Jendela guncangan', unit: 'dtk', min: 5, max: 600, step: 5, scale: 0.001, name: 'GUNCANG_JENDELA_MS', desc: 'Puncak yang lebih lama dari jendela ini dilupakan.' },
  { key: 'failN', group: 'sensor', label: 'Gagal baca berturut-turut', unit: 'kali', min: 1, max: 50, step: 1, name: 'GAGAL_N', desc: 'SENSOR_FAIL (C9) dikirim setelah sensor gagal dibaca sekian kali berturut-turut.' },
  { key: 'telemetryMs', group: 'jaringan', label: 'Periode telemetri (Live)', unit: 'dtk', min: 0.4, max: 60, step: 0.2, scale: 0.001, name: 'TELEMETRI_MS', desc: 'Probe di mode Live mengirim telemetri setiap periode ini.' },
  { key: 'heartbeatS', group: 'jaringan', label: 'Heartbeat (Armed)', unit: 'menit', min: 1, max: 60, step: 1, scale: 1 / 60, name: 'HEARTBEAT_S', desc: 'Timer bangun deep sleep di mode Armed. Juga dipakai aturan C8 heartbeat hilang.' },
  { key: 'keepaliveS', group: 'jaringan', label: 'Keepalive MQTT', unit: 'dtk', min: 5, max: 300, step: 1, name: 'keepalive (esp-mqtt)', desc: 'Last Will dikirim broker 1,5 × keepalive setelah paket terakhir bila probe mati mendadak.' },
  { key: 'eventQueue', group: 'jaringan', label: 'Kapasitas antrean event', unit: 'event', min: 1, max: 256, step: 1, name: 'EVQ_LEN', desc: 'Event yang belum terkirim disimpan di RTC; bila penuh, yang paling lama dibuang.' },
];

export const FIRMWARE_GROUPS = {
  c1: 'Tutup kaset (C1)',
  c2: 'Berat isi (C2)',
  gerak: 'Gerakan dan guncangan (C4, C5)',
  sensor: 'Sensor (C9)',
  jaringan: 'Telemetri dan jaringan (C8)',
};

/** Nilai tampilan (detik, menit, persen) dari nilai simpan. */
export function fwDisplay(param, stored) {
  return Number((stored * (param.scale ?? 1)).toFixed(6));
}

/** Nilai simpan dari nilai tampilan. */
export function fwStore(param, shown) {
  return Number((shown / (param.scale ?? 1)).toFixed(6));
}

/** Pesan galat per kunci untuk sekumpulan nilai simpan (lengkap: default + override). */
export function validateFirmware(values) {
  const e = {};
  for (const p of FIRMWARE_PARAMS) {
    const v = values[p.key];
    const shown = typeof v === 'number' && Number.isFinite(v) ? fwDisplay(p, v) : NaN;
    const intOnly = Number.isInteger(p.step);
    if (!Number.isFinite(shown) || shown < p.min - 1e-9 || shown > p.max + 1e-9 || (intOnly && !Number.isInteger(shown))) {
      e[p.key] = `${intOnly ? 'Bilangan bulat' : 'Angka'} ${p.min}–${p.max}`;
    }
  }
  if (!e.luxHyst && !e.luxOpen && values.luxHyst >= values.luxOpen) e.luxHyst = 'Harus lebih kecil dari ambang cahaya';
  if (!e.shockRearmG && !e.shockG && values.shockRearmG >= values.shockG) e.shockRearmG = 'Harus lebih kecil dari ambang puncak';
  return e;
}

/**
 * Menerapkan override ambang ke FIRMWARE (probe virtual). Nilai yang tidak valid diabaikan.
 * Mengembalikan override yang benar-benar dipakai (hanya yang berbeda dari nilai firmware).
 */
export function applyFirmware(overrides = {}) {
  const merged = { ...FIRMWARE_DEFAULTS };
  for (const p of FIRMWARE_PARAMS) {
    const v = overrides?.[p.key];
    if (typeof v === 'number' && Number.isFinite(v)) merged[p.key] = v;
  }
  const errors = validateFirmware(merged);
  for (const k of Object.keys(errors)) merged[k] = FIRMWARE_DEFAULTS[k];
  const used = {};
  for (const p of FIRMWARE_PARAMS) if (merged[p.key] !== FIRMWARE_DEFAULTS[p.key]) used[p.key] = merged[p.key];
  Object.assign(FIRMWARE, merged, { version: Object.keys(used).length ? 'sim-v1.0 (ambang disesuaikan)' : FIRMWARE_DEFAULTS.version });
  return used;
}

// Perintah yang diterima probe lewat pc/{id}/cmd (perintah lain ditolak firmware).
export const COMMANDS = ['tare', 'seal', 'mode live', 'mode armed', 'reboot'];

export const SENSORS = { mpu6050: 'MPU6050 (akselerasi)', hx711: 'HX711 (berat)', lux: 'BH1750 (cahaya)' };

export const DEVICE_STATUS = {
  online: { label: 'Online' },
  sleeping: { label: 'Tidur' },
  offline: { label: 'Offline' },
  unknown: { label: 'Belum terlihat' },
};
