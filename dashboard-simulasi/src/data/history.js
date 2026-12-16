// Generator riwayat 30 hari untuk mode simulasi. Setiap trip dijalankan lewat mesin trip dan
// mesin aturan yang sama dengan data langsung, sehingga skor, tier, dan reason code konsisten.
// Data ini adalah CONTOH (bukan hasil uji): pola dan peluang anomali dipilih agar realistis.
import { createRng } from '../lib/rng.js';
import { startOfDayWib } from '../lib/format.js';
import { PROBES, OPERATORS, routeById, defaultSchedule } from './fleet.js';
import { newTrip, tripSetZone, tripSetFreeze, tripConfirmSeal, tripApplyEvent, tripClose, tripLog } from '../domain/trips.js';
import { eventToJson } from '../domain/payloads.js';

const ACK_NOTES = [
  'Dicek bersama kru transit, segel fisik utuh. Dicatat untuk evaluasi rute.',
  'Kru mengonfirmasi kaset dibuka tanpa izin di kendaraan. Diteruskan ke supervisor.',
  'Probe dibongkar saat servis terjadwal; jadwal servis belum diinput ke sistem.',
  'Guncangan karena jalan rusak di rute. Rute dipantau minggu ini.',
  'Selisih berat dikonfirmasi saat rekonsiliasi di ATM. Kasus dibuka.',
  'Alarm diperiksa via CCTV kendaraan, tidak ada akses ke isi kaset.',
  'Kaset ditahan di depo untuk pemeriksaan lanjutan.',
];

// Peluang per trip pada tingkat Normal. Edisi simulasi bisa menggantinya lewat parameter `anomaly`.
export const HISTORY_ANOMALY = {
  C1: 0.04,
  C2: 0.02,
  C3: 0.06,
  C4: 0.09,
  C5: 0.07,
  C7: 0.015,
  C8: 0.03,
  C9: 0.025,
};

function pad(n, w = 2) {
  return String(n).padStart(w, '0');
}

function dayCode(t) {
  const d = new Date(t + 7 * 3600e3);
  return `${String(d.getUTCFullYear()).slice(2)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** Rencana satu trip: daftar aksi bertanda waktu yang nanti dieksekusi berurutan. */
function planTrip(rng, probe, start, rules, table) {
  const route = routeById(rng.pick(probe.routes));
  const operator = rng.pick(OPERATORS);
  const schedule = defaultSchedule(route, start);
  const vault = rng.float(2, 5) * 60e3;
  const prep = rng.float(5, 9) * 60e3;
  let transit = route.transitMin * rng.float(0.8, 1.2) * 60e3;
  const atm = rng.float(1.5, 4) * 60e3;
  const anomalies = Object.fromEntries(Object.entries(table).map(([c, p]) => [c, rng.chance(p)]));
  const tol = rules.checkpointToleranceMin * 60e3;
  const S1 = start + vault;
  const S2 = S1 + prep;
  const atmDue = schedule.find((s) => s.zone === 'ATM').due;
  if (anomalies.C3) transit = Math.max(transit, atmDue + tol - S2 + rng.float(2, 14) * 60e3);
  else transit = Math.min(transit, atmDue + tol - S2 - 60e3);
  const S3 = S2 + transit;
  const end = S3 + atm;
  const A = [];
  const at = (t, kind, data = {}) => A.push({ t, kind, ...data });

  at(start + rng.float(25, 80) * 1e3, 'event', { type: 'MOTION', value: rng.int(140, 520), fields: { int: rng.chance(0.4) ? 1 : 0 } });
  at(S1, 'zone', { zone: 'PREPARASI' });
  const lidOpenAt = S1 + rng.float(20, 60) * 1e3;
  at(lidOpenAt, 'event', { type: 'LID_OPEN', value: 1, fields: { reed: 1, lux: rng.int(170, 360), src: 'reed' } });
  const lidCloseAt = S2 - rng.float(70, 130) * 1e3;
  at(lidCloseAt, 'event', { type: 'LID_CLOSE', value: 0, fields: { reed: 0, lux: rng.int(1, 4), src: 'reed' } });
  const baseline = Math.round(rng.float(600, 1400) / 50) * 50 + rng.int(-3, 3);
  const noise = rng.float(0.6, 2.2);
  at(lidCloseAt + rng.float(15, 45) * 1e3, 'seal', { baseline, noise });
  at(S2, 'zone', { zone: 'TRANSIT' });

  // Jendela beku (mis. kendaraan berhenti menunggu)
  const hasFreeze = anomalies.C4 || rng.chance(0.55);
  let fz = null;
  if (hasFreeze) {
    const f0 = S2 + transit * rng.float(0.3, 0.55);
    fz = [f0, f0 + rng.float(2, 5) * 60e3];
    at(fz[0], 'freeze', { on: true });
    at(fz[1], 'freeze', { on: false });
  }
  // Gerakan normal selama transit (di luar jendela beku)
  for (let t = S2 + rng.float(20, 60) * 1e3; t < S3 - 20e3; t += rng.float(40, 150) * 1e3) {
    if (fz && t > fz[0] - 5e3 && t < fz[1] + 5e3) continue;
    at(t, 'event', { type: 'MOTION', value: rng.int(110, 720), fields: { int: rng.chance(0.35) ? 1 : 0 } });
  }
  const inTransit = (a = 0.25, b = 0.8) => S2 + transit * rng.float(a, b);

  if (anomalies.C4 && fz) {
    const n = rng.int(1, 2);
    for (let i = 0; i < n; i++) {
      at(fz[0] + (fz[1] - fz[0]) * rng.float(0.15, 0.85), 'event', { type: 'MOTION', value: rng.int(160, 900), fields: { int: 1 } });
    }
  }
  if (anomalies.C1) {
    const t1 = inTransit();
    const viaLux = rng.chance(0.3);
    at(t1, 'event', { type: 'LID_OPEN', value: 1, fields: { reed: viaLux ? 0 : 1, lux: viaLux ? rng.int(24, 60) : rng.int(90, 320), src: viaLux ? 'lux' : 'reed' } });
    const tClose = t1 + rng.float(40, 150) * 1e3;
    at(tClose, 'event', { type: 'LID_CLOSE', value: 0, fields: { reed: 0, lux: rng.int(1, 4), src: 'reed' } });
    if (rng.chance(0.6)) {
      const delta = -Math.round(rng.float(40, 400) / 10) * 10;
      at(t1 + rng.float(20, 90) * 1e3, 'event', { type: 'WEIGHT_DELTA', value: delta, fields: { g: baseline + delta, base: baseline } });
    }
  } else if (anomalies.C2) {
    const delta = (rng.chance(0.7) ? -1 : 1) * rng.int(32, 70);
    at(inTransit(), 'event', { type: 'WEIGHT_DELTA', value: delta, fields: { g: baseline + delta, base: baseline } });
  }
  if (anomalies.C5) {
    const n = rng.chance(0.25) ? 2 : 1;
    for (let i = 0; i < n; i++) at(inTransit(0.1, 0.95), 'event', { type: 'SHOCK', value: 3, fields: { peak_mg: rng.int(1850, 2650) } });
  }
  if (anomalies.C7) {
    const t7 = rng.chance(0.6) ? inTransit() : S3 + atm * 0.3;
    at(t7, 'event', { type: 'TAMPER', value: 1, fields: {} });
    at(t7 + rng.float(30, 240) * 1e3, 'event', { type: 'TAMPER', value: 0, fields: {} });
  }
  if (anomalies.C9) {
    at(inTransit(0.05, 0.95), 'event', { type: 'SENSOR_FAIL', value: 3, fields: { sensor: rng.pick(['lux', 'hx711', 'mpu6050']) } });
  }
  if (anomalies.C8) {
    at(S3 + Math.min(atm * 0.4, 50e3), 'server', { type: 'OFFLINE', value: 1, fields: { detail: 'Last Will: koneksi putus tidak normal di zona ATM' } });
  }
  if (anomalies.C3) {
    at(atmDue + tol, 'server', {
      type: 'CHECKPOINT_MISSED',
      value: 1,
      fields: { zone: 'ATM', due: atmDue, toleranceMin: rules.checkpointToleranceMin },
    });
  }
  at(S3, 'zone', { zone: 'ATM' });
  at(end, 'close', {});
  // Setelah serah terima, kaset dibuka di ATM (di luar trip, tidak dinilai)
  if (rng.chance(0.35)) {
    const o = end + rng.float(30, 120) * 1e3;
    at(o, 'event', { type: 'LID_OPEN', value: 1, fields: { reed: 1, lux: rng.int(150, 300), src: 'reed' } });
    at(o + rng.float(60, 200) * 1e3, 'event', { type: 'LID_CLOSE', value: 0, fields: { reed: 0, lux: rng.int(1, 4), src: 'reed' } });
  }
  A.sort((a, b) => a.t - b.t);
  return { route, operator, schedule, start, end: A[A.length - 1].t, actions: A };
}

/**
 * `anomaly`: fungsi opsional (tabel Normal) => tabel peluang yang dipakai, dari Pengaturan > Simulator.
 * Tanpa parameter tambahan, hasilnya sama persis dengan dashboard utama.
 */
export function generateHistory({ now, rules, probes = PROBES, seed = 20261207, days = 30, until = now - 50 * 60e3, anomaly = null }) {
  const rng = createRng(seed);
  const table = anomaly ? { ...HISTORY_ANOMALY, ...anomaly(HISTORY_ANOMALY) } : HISTORY_ANOMALY;
  const day0 = startOfDayWib(now) - (days - 1) * 86400e3;
  const plans = [];
  const seqStart = {};
  const bootAts = {};

  for (const p of probes) {
    const prng = rng.fork(p.id);
    seqStart[p.id] = prng.int(180, 1400);
    let busyUntil = 0;
    let bootAt = day0 - prng.int(2, 40) * 3600e3;
    for (let d = 0; d < days; d++) {
      const dayStart = day0 + d * 86400e3;
      const dow = new Date(dayStart + 7 * 3600e3).getUTCDay();
      const weekend = dow === 0 || dow === 6;
      if (prng.chance(0.2)) bootAt = dayStart + prng.int(5, 6) * 3600e3;
      let n;
      if (p.tripsPerDay != null) n = prng.chance(p.tripsPerDay * (weekend ? 0.15 : 1)) ? 1 : 0;
      else n = weekend ? (prng.chance(0.3) ? 1 : 0) : (prng.chance(0.82) ? 1 : 0) + (prng.chance(0.32) ? 1 : 0);
      for (let k = 0; k < n; k++) {
        let start = dayStart + prng.int(7 * 60, 16 * 60 + 30) * 60e3 + prng.int(0, 59) * 1e3;
        start = Math.max(start, busyUntil + prng.int(25, 90) * 60e3);
        const plan = planTrip(prng, p, start, rules, table);
        if (plan.end > until) break;
        plan.probe = p;
        plan.bootAt = Math.min(bootAt, start - 3600e3);
        plans.push(plan);
        busyUntil = plan.end;
      }
    }
  }
  plans.sort((a, b) => a.start - b.start);

  const trips = [];
  const events = [];
  const alerts = [];
  const seq = { ...seqStart };
  const dayCounters = {};
  let alertSeq = 0;
  const arng = rng.fork('ack');

  for (const plan of plans) {
    const dc = dayCode(plan.start);
    dayCounters[dc] = (dayCounters[dc] || 0) + 1;
    const id = `TRP-${dc}-${pad(dayCounters[dc], 3)}`;
    const p = plan.probe;
    const trip = newTrip({
      id,
      deviceId: p.id,
      route: plan.route,
      operator: plan.operator,
      startedAt: plan.start,
      toleranceMin: rules.checkpointToleranceMin,
      schedule: plan.schedule,
    });
    let serverN = 0;
    for (const a of plan.actions) {
      if (a.kind === 'zone') tripSetZone(trip, a.zone, a.t, plan.operator);
      else if (a.kind === 'freeze') tripSetFreeze(trip, a.on, a.t, plan.operator);
      else if (a.kind === 'seal') {
        tripLog(trip, a.t - 2000, 'cmd', 'Perintah seal dikirim', plan.operator);
        tripConfirmSeal(trip, a.t, a.baseline, a.noise);
      } else if (a.kind === 'close') {
        tripClose(trip, a.t, plan.operator);
      } else if (a.kind === 'event' || a.kind === 'server') {
        const probeEvt = a.kind === 'event';
        let e;
        if (probeEvt) {
          seq[p.id] += 1;
          e = {
            id: `${p.id}:${seq[p.id]}`,
            deviceId: p.id,
            seq: seq[p.id],
            type: a.type,
            value: a.value,
            fields: a.fields,
            up: Math.floor((a.t - plan.bootAt) / 1000),
            at: a.t,
            source: 'probe',
            topic: `pc/${p.id}/event`,
          };
          e.raw = eventToJson(e);
        } else {
          serverN += 1;
          e = { id: `${id}:S${serverN}`, deviceId: p.id, seq: null, type: a.type, value: a.value, fields: a.fields, up: null, at: a.t, source: 'server', topic: null, raw: null };
        }
        const r = tripApplyEvent(trip.status === 'active' ? trip : null, e, rules, a.t);
        Object.assign(e, {
          tripId: r.inTrip ? trip.id : null,
          zone: r.zone,
          freeze: r.freeze,
          code: r.code,
          counted: r.counted,
          weight: r.weight,
          reason: r.reason,
          note: r.note,
        });
        if (r.becameHigh) {
          alertSeq += 1;
          const alert = {
            id: `ALR-${pad(alertSeq, 4)}`,
            tripId: trip.id,
            deviceId: p.id,
            createdAt: a.t,
            status: 'open',
            ackAt: null,
            ackBy: null,
            note: '',
          };
          trip.alertId = alert.id;
          alerts.push(alert);
        }
        events.push(e);
      }
    }
    trips.push(trip);
  }

  // Acknowledge: sebagian besar sudah ditangani; 2 alert terbaru dibiarkan terbuka
  const recentOpen = new Set(alerts.slice(-2).map((a) => a.id));
  for (const al of alerts) {
    const trip = trips.find((t) => t.id === al.tripId);
    al.score = trip.score;
    al.codes = Object.keys(trip.codes);
    if (recentOpen.has(al.id) && now - al.createdAt < 3 * 86400e3) continue;
    const mins = Math.min(55, Math.exp(arng.gauss(1.6, 0.75)));
    al.status = 'acked';
    al.ackAt = al.createdAt + mins * 60e3;
    al.ackBy = arng.pick(OPERATORS);
    al.note = arng.pick(ACK_NOTES);
    tripLog(trip, al.ackAt, 'ack', `Alert ${al.id} di-acknowledge · ${al.note}`, al.ackBy);
  }
  for (const t of trips) t.log.sort((a, b) => a.at - b.at);
  events.sort((a, b) => a.at - b.at);

  return { trips, events, alerts, seq, dayCounters, alertSeq };
}
