import { defineStore } from 'pinia';
import { DEFAULT_RULES, ACTIVE_CODES, FIRMWARE_DEFAULTS, FIRMWARE_PARAMS, applyFirmware } from '../domain/constants.js';
import { loadJson, saveJson } from '../lib/storage.js';
import { setVideo, DEFAULT_OPERATOR } from '../lib/presentation.js';
import { ANOMALY_BASE, ANOMALY_LEVELS, ANOMALY_CODES } from '../sim/anomaly.js';

const KEY = 'settings';

// Topik root sama dengan TOPIC_ROOT di firmware. Edisi simulasi tidak tersambung ke broker MQTT,
// tetapi probe virtual tetap memakai topik dan format pesan yang sama dengan firmware.
export const TOPIC_ROOT = 'pc';

export { ANOMALY_BASE, ANOMALY_LEVELS, ANOMALY_CODES };

export const SPEEDS = [1, 2, 5, 10, 20];
export const SCENARIO_TEMPOS = [1, 2, 4];
export const DEMO_LIMITS = { probesMin: 1, probesMax: 24, days: [7, 14, 30, 60], seedMax: 2147483647 };

export const DEFAULT_SIM = {
  speed: 1,
  autopilot: true,
  anomaly: 'normal', // rendah | normal | tinggi | kustom
  anomalyCustom: { ...ANOMALY_BASE },
  firmware: {}, // override ambang probe virtual; kosong = nilai firmware asli
  demo: { probes: 12, days: 30, seed: 20261207, incident: true },
  scenarioTempo: 1, // pengali jeda antar-langkah skenario: 1 normal, 2 lambat, 4 sangat lambat
  scenarioManual: false, // skenario menunggu tombol Lanjut setelah tiap langkah
};

export const DEFAULT_PREFS = {
  theme: 'system',
  density: 'comfortable',
  sound: false,
  desktopNotify: false,
  operatorName: DEFAULT_OPERATOR,
  sidebarCollapsed: false,
  video: true, // mode video: tanpa label edisi simulasi dan panel kendali (lihat lib/presentation.js)
};

const clone = (o) => JSON.parse(JSON.stringify(o));

/**
 * Mengganti isi objek pengaturan simulasi tanpa mengganti objeknya. Simulator menyimpan referensi
 * ke objek ini (kecepatan, autopilot, peluang anomali, tempo skenario dibaca setiap tick), jadi
 * objeknya harus tetap sama agar perubahan langsung berlaku.
 */
function replaceInPlace(target, next) {
  for (const k of Object.keys(target)) if (!(k in next)) delete target[k];
  Object.assign(target, next);
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

/** Membersihkan pengaturan simulasi dari penyimpanan atau file konfigurasi: nilai tidak valid diganti bawaan. */
export function sanitizeSim(raw = {}) {
  const d = DEFAULT_SIM;
  const s = clone(d);
  if (SPEEDS.includes(raw.speed)) s.speed = raw.speed;
  if (typeof raw.autopilot === 'boolean') s.autopilot = raw.autopilot;
  if (raw.anomaly in ANOMALY_LEVELS || raw.anomaly === 'kustom') s.anomaly = raw.anomaly;
  for (const c of ANOMALY_CODES) {
    const v = raw.anomalyCustom?.[c];
    if (isNum(v) && v >= 0 && v <= 1) s.anomalyCustom[c] = Math.round(v * 1000) / 1000;
  }
  if (raw.firmware && typeof raw.firmware === 'object') {
    for (const [k, v] of Object.entries(raw.firmware)) if (isNum(v)) s.firmware[k] = v;
  }
  const demo = raw.demo || {};
  if (isInt(demo.probes) && demo.probes >= DEMO_LIMITS.probesMin && demo.probes <= DEMO_LIMITS.probesMax) s.demo.probes = demo.probes;
  if (DEMO_LIMITS.days.includes(demo.days)) s.demo.days = demo.days;
  if (isInt(demo.seed) && demo.seed >= 0 && demo.seed <= DEMO_LIMITS.seedMax) s.demo.seed = demo.seed;
  if (typeof demo.incident === 'boolean') s.demo.incident = demo.incident;
  if (SCENARIO_TEMPOS.includes(raw.scenarioTempo)) s.scenarioTempo = raw.scenarioTempo;
  if (typeof raw.scenarioManual === 'boolean') s.scenarioManual = raw.scenarioManual;
  return s;
}

/** Galat aturan skor (kunci → pesan), sama dengan validasi di Pengaturan > Aturan skor. */
export function validateRules(r) {
  const e = {};
  for (const c of ACTIVE_CODES) {
    const v = r?.weights?.[c];
    if (!isInt(v) || v < 0 || v > 100) e[c] = 'Bilangan bulat 0–100';
  }
  if (!isInt(r?.tierMedium) || r.tierMedium < 1 || r.tierMedium > 99) e.tierMedium = 'Bilangan bulat 1–99';
  if (!isInt(r?.tierHigh) || r.tierHigh < 2 || r.tierHigh > 100) e.tierHigh = 'Bilangan bulat 2–100';
  else if (!e.tierMedium && r.tierHigh <= r.tierMedium) e.tierHigh = `Harus lebih besar dari ambang Sedang (${r.tierMedium})`;
  if (!isInt(r?.c5MaxPerTrip) || r.c5MaxPerTrip < 1 || r.c5MaxPerTrip > 5) e.c5MaxPerTrip = 'Bilangan bulat 1–5';
  if (!isInt(r?.checkpointToleranceMin) || r.checkpointToleranceMin < 0 || r.checkpointToleranceMin > 60) e.checkpointToleranceMin = 'Bilangan bulat 0–60';
  if (!isInt(r?.heartbeatMissFactor) || r.heartbeatMissFactor < 1 || r.heartbeatMissFactor > 10) e.heartbeatMissFactor = 'Bilangan bulat 1–10';
  return e;
}

export const CONFIG_FORMAT = 'phantomcassette-simulasi/konfigurasi';

export const useSettings = defineStore('settings', {
  state: () => {
    const saved = loadJson(KEY, {});
    const sim = sanitizeSim(saved.sim || {});
    sim.firmware = applyFirmware(sim.firmware);
    const prefs = { ...DEFAULT_PREFS, ...(saved.prefs || {}) };
    if (typeof prefs.video !== 'boolean') prefs.video = DEFAULT_PREFS.video;
    setVideo(prefs.video);
    return {
      rules: { ...clone(DEFAULT_RULES), ...(saved.rules || {}), weights: { ...DEFAULT_RULES.weights, ...(saved.rules?.weights || {}) } },
      sim,
      prefs,
    };
  },
  actions: {
    persist() {
      saveJson(KEY, { rules: this.rules, sim: this.sim, prefs: this.prefs });
    },
    setRules(rules) {
      this.rules = clone(rules);
      this.persist();
    },
    resetRules() {
      this.rules = clone(DEFAULT_RULES);
      this.persist();
    },
    setPref(key, value) {
      this.prefs[key] = value;
      if (key === 'video') setVideo(value);
      this.persist();
    },
    setSim(patch) {
      const next = sanitizeSim({ ...clone(this.sim), ...clone(patch) });
      next.firmware = clone(this.sim.firmware);
      replaceInPlace(this.sim, next);
      this.persist();
    },
    setAnomalyCustom(code, p) {
      this.setSim({ anomalyCustom: { ...this.sim.anomalyCustom, [code]: p } });
    },
    setDemo(patch) {
      this.setSim({ demo: { ...this.sim.demo, ...patch } });
    },
    /** Ambang probe virtual. Mengembalikan override yang dipakai (nilai tidak valid diabaikan). */
    setFirmware(overrides) {
      this.sim.firmware = applyFirmware(overrides);
      this.persist();
      return this.sim.firmware;
    },
    /** Semua pengaturan simulasi kembali ke bawaan (aturan skor dan preferensi tidak berubah). */
    resetSim() {
      replaceInPlace(this.sim, clone(DEFAULT_SIM));
      applyFirmware({});
      this.persist();
    },
    exportConfig() {
      return { format: CONFIG_FORMAT, v: 1, dibuat: new Date().toISOString(), sim: clone(this.sim), rules: clone(this.rules) };
    },
    /** Memuat file konfigurasi. Melempar Error berisi alasan bila file tidak bisa dipakai. */
    importConfig(obj) {
      if (!obj || typeof obj !== 'object' || obj.format !== CONFIG_FORMAT) throw new Error('Bukan file konfigurasi simulasi PhantomCassette');
      if (!obj.sim || typeof obj.sim !== 'object') throw new Error('Bagian "sim" tidak ada');
      let rules = null;
      if (obj.rules) {
        const merged = { ...clone(DEFAULT_RULES), ...obj.rules, weights: { ...DEFAULT_RULES.weights, ...(obj.rules.weights || {}) } };
        const err = validateRules(merged);
        if (Object.keys(err).length) throw new Error(`Aturan skor tidak valid: ${Object.entries(err).map(([k, m]) => `${k} (${m})`).join(', ')}`);
        rules = merged;
      }
      const fw = obj.sim.firmware && typeof obj.sim.firmware === 'object' && !Array.isArray(obj.sim.firmware) ? obj.sim.firmware : {};
      const sim = sanitizeSim({ ...obj.sim, firmware: fw });
      sim.firmware = applyFirmware(fw);
      // Kunci yang tidak dikenal atau nilainya ditolak (di luar rentang) tidak dipakai
      const known = new Set(FIRMWARE_PARAMS.map((p) => p.key));
      const ignored = Object.entries(fw)
        .filter(([k, v]) => !known.has(k) || (sim.firmware[k] === undefined && v !== FIRMWARE_DEFAULTS[k]))
        .map(([k]) => k);
      replaceInPlace(this.sim, sim);
      if (rules) this.rules = rules;
      this.persist();
      return { rules: !!rules, firmwareChanged: Object.keys(sim.firmware).length, ignored };
    },
  },
});
