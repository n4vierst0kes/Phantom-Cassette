// Mesin aturan skor (pengganti sementara flow Node-RED). Mengikuti Proposal Revisi 2:
// 3.2 aturan per zona, 4.3.1 tabel reason code, 4.3.2 formula skor, 4.3.3 tier.
import { ZONE_INFO, SENSORS, FIRMWARE } from './constants.js';

/**
 * Menentukan reason code untuk satu event berdasarkan konteks trip saat event diterima.
 * @param {{type:string,value:number,sensor?:string}} evt
 * @param {{inTrip:boolean, zone:string|null, freeze:boolean}} ctx
 * @returns {{code:string|null, reason:string}}
 */
const fmtG = (v) => String(Number(v.toFixed(2))).replace('.', ',');

export function classifyEvent(evt, ctx) {
  if (!ctx.inTrip) return { code: null, reason: 'Di luar trip, tidak dinilai' };
  const zone = ZONE_INFO[ctx.zone]?.label ?? ctx.zone;
  switch (evt.type) {
    case 'LID_OPEN':
      return ctx.zone === 'PREPARASI'
        ? { code: null, reason: 'Diizinkan di zona Preparasi' }
        : { code: 'C1', reason: `Tutup dibuka di zona ${zone}` };
    case 'LID_CLOSE':
      return { code: null, reason: 'Tutup kembali tertutup' };
    case 'WEIGHT_DELTA':
      return ctx.zone === 'PREPARASI'
        ? { code: null, reason: 'Diizinkan di zona Preparasi' }
        : { code: 'C2', reason: `Berat berubah dari baseline di zona ${zone}` };
    case 'MOTION':
      return ctx.freeze
        ? { code: 'C4', reason: 'Bergerak saat jendela beku aktif' }
        : { code: null, reason: 'Di luar jendela beku, tidak dinilai' };
    case 'SHOCK':
      return { code: 'C5', reason: `Minimal ${FIRMWARE.shockN} puncak ≥ ${fmtG(FIRMWARE.shockG)} g dalam ${Math.round(FIRMWARE.shockWindowMs / 1000)} detik` };
    case 'TAMPER':
      return evt.value === 1
        ? { code: 'C7', reason: 'Kompartemen probe dibuka' }
        : { code: null, reason: 'Kompartemen probe ditutup kembali' };
    case 'SENSOR_FAIL':
      return { code: 'C9', reason: `${SENSORS[evt.sensor] ?? evt.sensor} gagal dibaca ${FIRMWARE.failN}× berturut-turut` };
    case 'OFFLINE':
      return { code: 'C8', reason: evt.reasonText || 'Probe offline di luar jendela transit' };
    case 'CHECKPOINT_MISSED':
      return { code: 'C3', reason: evt.reasonText || 'Zona berikutnya tidak tercatat sebelum batas waktu' };
    default:
      return { code: null, reason: 'Tidak dinilai' };
  }
}

/** Mencatat code ke trip bila belum mencapai batas hitung. Mengubah trip.codes. */
export function registerCode(trip, code, rules) {
  const n = trip.codes[code] || 0;
  const max = code === 'C5' ? rules.c5MaxPerTrip : 1;
  if (n >= max) {
    return {
      counted: false,
      note: code === 'C5' ? `C5 sudah ${max}× di trip ini` : `${code} sudah tercatat di trip ini`,
    };
  }
  trip.codes[code] = n + 1;
  return { counted: true, note: null };
}

/** Skor = min(100, Σ bobot kode unik); C5 maksimal dihitung c5MaxPerTrip kali. */
export function scoreOf(codes, rules) {
  let raw = 0;
  for (const [code, n] of Object.entries(codes || {})) {
    const w = Number(rules.weights[code] ?? 0);
    const count = code === 'C5' ? Math.min(n, rules.c5MaxPerTrip) : Math.min(n, 1);
    raw += w * count;
  }
  return { raw, score: Math.min(100, raw) };
}

export function tierOf(score, rules) {
  if (score >= rules.tierHigh) return 'high';
  if (score >= rules.tierMedium) return 'medium';
  return 'low';
}

/**
 * Aturan ambang C2 yang sedang dipakai probe virtual (Pengaturan › Ambang probe virtual).
 * Bawaan sama dengan firmware: C2_PERSEN 0,03 · C2_KALI_NOISE 5 · C2_MIN_GRAM 10.
 */
export function currentC2Rule() {
  return { pct: FIRMWARE.c2Pct, k: FIRMWARE.c2NoiseFactor, min: FIRMWARE.c2MinG };
}

export function sameC2Rule(a, b) {
  return !!a && !!b && a.pct === b.pct && a.k === b.k && a.min === b.min;
}

/** Ambang C2: maks(pct × |baseline|, k × noise, min). Tanpa `rule` memakai ambang probe virtual saat ini. */
export function c2Threshold(baseline, noise = 0, rule = currentC2Rule()) {
  return Math.max(rule.pct * Math.abs(baseline || 0), rule.k * (noise || 0), rule.min);
}

/** Ambang C2 sebuah trip: memakai aturan yang tercatat saat Seal (riwayat tidak ikut berubah bila ambang diubah). */
export function tripC2Threshold(trip) {
  return c2Threshold(trip?.baseline, trip?.noise, trip?.c2Rule || currentC2Rule());
}

export function sortedCodes(codes) {
  return Object.keys(codes || {})
    .filter((c) => codes[c] > 0)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}
