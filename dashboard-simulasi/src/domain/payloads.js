// Format dan parsing payload MQTT sesuai firmware (Proposal Revisi 2, 4.6 + PANDUAN.md).
import { EVENT_TYPES, SENSORS, ZONE_INFO } from './constants.js';
import { fmtNum, fmtSigned, fmtTimeShort, MINUS } from '../lib/format.js';

/** JSON event persis seperti eventJson() di sketch.ino. */
export function eventToJson(e) {
  let s = `{"seq":${e.seq},"type":"${e.type}","value":${e.value}`;
  const f = e.fields || e;
  switch (e.type) {
    case 'LID_OPEN':
    case 'LID_CLOSE':
      s += `,"reed":${f.reed},"lux":${f.lux},"src":"${f.src}"`;
      break;
    case 'WEIGHT_DELTA':
      s += `,"g":${f.g},"base":${f.base}`;
      break;
    case 'MOTION':
      s += `,"int":${f.int}`;
      break;
    case 'SHOCK':
      s += `,"peak_mg":${f.peak_mg}`;
      break;
    case 'SENSOR_FAIL':
      s += `,"sensor":"${f.sensor}"`;
      break;
    default:
      break;
  }
  return s + `,"up":${e.up}}`;
}

export function parseJson(payload) {
  try {
    const obj = JSON.parse(typeof payload === 'string' ? payload : new TextDecoder().decode(payload));
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

export function payloadText(payload) {
  if (typeof payload === 'string') return payload;
  try {
    return new TextDecoder().decode(payload);
  } catch {
    return String(payload);
  }
}

/** Validasi minimal event dari probe. */
export function validEvent(obj) {
  return obj && Number.isFinite(obj.seq) && typeof obj.type === 'string' && obj.type in EVENT_TYPES;
}

const FIELD_KEYS = ['reed', 'lux', 'src', 'g', 'base', 'int', 'peak_mg', 'sensor'];
export function eventFields(obj) {
  const f = {};
  for (const k of FIELD_KEYS) if (obj[k] !== undefined) f[k] = obj[k];
  return f;
}

/** Judul dan detail event dalam bahasa Indonesia. */
export function describeEvent(e) {
  const f = e.fields || {};
  switch (e.type) {
    case 'LID_OPEN':
      return {
        title: 'Tutup dibuka',
        detail: f.src === 'lux' ? `Terdeteksi cahaya ${fmtNum(f.lux)} lx (reed tertutup)` : `Reed terbuka · cahaya ${fmtNum(f.lux)} lx`,
      };
    case 'LID_CLOSE':
      return { title: 'Tutup ditutup', detail: `Cahaya ${fmtNum(f.lux)} lx` };
    case 'WEIGHT_DELTA':
      return {
        title: `Berat berubah ${fmtSigned(e.value)} g`,
        detail: `${fmtNum(f.g)} g dari baseline ${fmtNum(f.base)} g`,
      };
    case 'MOTION':
      return { title: `Gerakan ${fmtNum(e.value)} mg`, detail: f.int ? 'Dipicu pin INT MPU6050' : 'Perubahan vektor akselerasi' };
    case 'SHOCK':
      return {
        title: `Guncangan ${e.value}× dalam 60 dtk`,
        detail: `Puncak ${fmtNum((f.peak_mg ?? 0) / 1000, 2)} g`,
      };
    case 'TAMPER':
      return e.value === 1
        ? { title: 'Kompartemen probe dibuka', detail: 'Saklar tamper terbuka' }
        : { title: 'Kompartemen probe ditutup', detail: 'Saklar tamper tertekan lagi' };
    case 'SENSOR_FAIL':
      return { title: `Sensor gagal: ${f.sensor}`, detail: `${SENSORS[f.sensor] ?? f.sensor} gagal ${e.value}× berturut-turut` };
    case 'OFFLINE':
      return { title: f.heartbeat ? 'Heartbeat hilang' : 'Probe offline', detail: f.detail || 'Status offline dari Last Will broker' };
    case 'CHECKPOINT_MISSED':
      return {
        title: `Checkpoint ${ZONE_INFO[f.zone]?.label ?? f.zone} terlewat`,
        detail: f.due ? `Batas ${fmtTimeShort(f.due)} + toleransi ${f.toleranceMin} mnt` : 'Batas waktu terlewat',
      };
    default:
      return { title: EVENT_TYPES[e.type]?.label ?? e.type, detail: '' };
  }
}

/** Nilai utama event dalam bentuk singkat untuk kolom tabel. */
export function eventValueText(e) {
  const f = e.fields || {};
  switch (e.type) {
    case 'LID_OPEN':
      return `src ${f.src} · ${fmtNum(f.lux)} lx`;
    case 'LID_CLOSE':
      return `${fmtNum(f.lux)} lx`;
    case 'WEIGHT_DELTA':
      return `${fmtSigned(e.value)} g (${fmtNum(f.g)} / ${fmtNum(f.base)})`;
    case 'MOTION':
      return `${fmtNum(e.value)} mg${f.int ? ' · INT' : ''}`;
    case 'SHOCK':
      return `${e.value}× · ${fmtNum((f.peak_mg ?? 0) / 1000, 2)} g`;
    case 'TAMPER':
      return e.value === 1 ? 'terbuka' : 'tertutup';
    case 'SENSOR_FAIL':
      return `${f.sensor} · ${e.value}×`;
    case 'OFFLINE':
      return f.heartbeat ? 'heartbeat' : 'Last Will';
    case 'CHECKPOINT_MISSED':
      return ZONE_INFO[f.zone]?.label ?? f.zone ?? '–';
    default:
      return e.value == null ? '–' : String(e.value).replace('-', MINUS);
  }
}
