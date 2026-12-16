// Mesin aturan skor (pengganti sementara flow Node-RED). Mengikuti Proposal Revisi 2:
// 3.2 aturan per zona, 4.3.1 tabel reason code, 4.3.2 formula skor, 4.3.3 tier.
import { ZONE_INFO, SENSORS } from './constants.js';

/**
 * Menentukan reason code untuk satu event berdasarkan konteks trip saat event diterima.
 * @param {{type:string,value:number,sensor?:string}} evt
 * @param {{inTrip:boolean, zone:string|null, freeze:boolean}} ctx
 * @returns {{code:string|null, reason:string}}
 */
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
      return { code: 'C5', reason: 'Minimal 3 puncak ≥ 1,8 g dalam 60 detik' };
    case 'TAMPER':
      return evt.value === 1
        ? { code: 'C7', reason: 'Kompartemen probe dibuka' }
        : { code: null, reason: 'Kompartemen probe ditutup kembali' };
    case 'SENSOR_FAIL':
      return { code: 'C9', reason: `${SENSORS[evt.sensor] ?? evt.sensor} gagal dibaca 3× berturut-turut` };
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

/** Ambang C2 sesuai firmware: max(3% baseline, 5× noise, 10 g). */
export function c2Threshold(baseline, noise = 0) {
  return Math.max(0.03 * Math.abs(baseline || 0), 5 * (noise || 0), 10);
}

export function sortedCodes(codes) {
  return Object.keys(codes || {})
    .filter((c) => codes[c] > 0)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}
