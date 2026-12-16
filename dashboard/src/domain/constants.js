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
// Ditampilkan read-only: nilainya diubah di firmware.
export const FIRMWARE = {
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
};

// Perintah yang diterima probe lewat pc/{id}/cmd (perintah lain ditolak firmware).
export const COMMANDS = ['tare', 'seal', 'mode live', 'mode armed', 'reboot'];

export const SENSORS = { mpu6050: 'MPU6050 (akselerasi)', hx711: 'HX711 (berat)', lux: 'BH1750 (cahaya)' };

export const DEVICE_STATUS = {
  online: { label: 'Online' },
  sleeping: { label: 'Tidur' },
  offline: { label: 'Offline' },
  unknown: { label: 'Belum terlihat' },
};
