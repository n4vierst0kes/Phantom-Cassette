// Peluang reason code per trip untuk autopilot simulator dan generator riwayat.
// Tingkat Rendah/Normal/Tinggi mengalikan tabel Normal; tingkat Kustom memakai nilai dari pengguna.
import { ACTIVE_CODES } from '../domain/constants.js';

// Tabel Normal autopilot (sama dengan dashboard utama 1.0.1).
export const ANOMALY_BASE = { C1: 0.05, C2: 0.025, C3: 0.05, C4: 0.1, C5: 0.08, C7: 0.02, C8: 0.035, C9: 0.03 };
export const ANOMALY_LEVELS = { rendah: 0.5, normal: 1, tinggi: 2.4 };
export const ANOMALY_CODES = ACTIVE_CODES;

/**
 * Peluang per kode untuk satu trip. `base` = tabel Normal milik pemanggil (autopilot atau riwayat).
 * `sim` = settings.sim ({ anomaly, anomalyCustom }).
 */
export function anomalyTable(sim, base = ANOMALY_BASE) {
  if (sim?.anomaly === 'kustom') return Object.fromEntries(ANOMALY_CODES.map((c) => [c, sim.anomalyCustom?.[c] ?? 0]));
  const k = ANOMALY_LEVELS[sim?.anomaly] ?? 1;
  return Object.fromEntries(ANOMALY_CODES.map((c) => [c, Math.min(1, (base[c] ?? 0) * k)]));
}
