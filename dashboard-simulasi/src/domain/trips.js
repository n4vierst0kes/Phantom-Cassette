// Mesin keadaan trip (Mulai trip → zona → Seal → Tutup trip) dan penerapan event ke skor.
// Dipakai bersama oleh store (data langsung) dan generator riwayat (data contoh), sehingga
// riwayat dan data langsung selalu dihitung dengan aturan yang sama.
import { classifyEvent, registerCode, scoreOf, tierOf, currentC2Rule, tripC2Threshold } from './rules.js';
import { ZONE_INFO } from './constants.js';
import { fmtNum } from '../lib/format.js';

export function newTrip({ id, deviceId, route, operator, startedAt, toleranceMin = 5, schedule = [] }) {
  return {
    id,
    deviceId,
    routeId: route?.id ?? null,
    from: route?.from ?? '–',
    to: route?.to ?? '–',
    operator: operator || 'Operator',
    startedAt,
    closedAt: null,
    status: 'active',
    zone: 'VAULT',
    zoneHistory: [{ zone: 'VAULT', at: startedAt }],
    freeze: false,
    freezeHistory: [],
    sealedAt: null,
    sealPendingAt: null,
    baseline: null,
    noise: null,
    schedule: schedule.map((s) => ({ zone: s.zone, due: s.due, reachedAt: null, missed: false })),
    toleranceMin,
    codes: {},
    hits: [],
    score: 0,
    rawScore: 0,
    tier: 'low',
    alertId: null,
    offlineFlagged: false,
    eventCount: 0,
    log: [{ at: startedAt, kind: 'start', text: 'Trip dimulai di zona Vault', by: operator || 'Operator' }],
  };
}

export function tripLog(trip, at, kind, text, by = null) {
  trip.log.push({ at, kind, text, by });
}

export function tripSetZone(trip, zone, at, by) {
  if (trip.zone === zone) return false;
  trip.zone = zone;
  trip.zoneHistory.push({ zone, at });
  const cp = trip.schedule.find((s) => s.zone === zone && !s.reachedAt);
  if (cp) cp.reachedAt = at;
  tripLog(trip, at, 'zone', `Zona → ${ZONE_INFO[zone]?.label ?? zone}`, by);
  return true;
}

export function tripSetFreeze(trip, on, at, by) {
  if (trip.freeze === on) return false;
  trip.freeze = on;
  trip.freezeHistory.push({ on, at });
  tripLog(trip, at, 'freeze', on ? 'Jendela beku diaktifkan' : 'Jendela beku dinonaktifkan', by);
  return true;
}

export function tripConfirmSeal(trip, at, baseline, noise = 0) {
  trip.sealedAt = at;
  trip.sealPendingAt = null;
  trip.baseline = baseline;
  trip.noise = noise;
  trip.c2Rule = currentC2Rule();
  tripLog(
    trip,
    at,
    'seal',
    `Seal dikonfirmasi probe · baseline ${fmtNum(baseline)} g · ambang C2 ${fmtNum(tripC2Threshold(trip))} g`,
  );
}

/**
 * Menilai satu event untuk trip (boleh null = di luar trip). Mengubah trip bila ada.
 * @returns {{code, counted, weight, reason, note, becameHigh, tierChanged}}
 */
/** Zona dan jendela beku trip pada waktu t (dari riwayat), untuk event yang terlambat tiba. */
export function contextAt(trip, t) {
  let zone = trip.zoneHistory[0]?.zone ?? trip.zone;
  for (const z of trip.zoneHistory) {
    if (z.at <= t) zone = z.zone;
    else break;
  }
  let freeze = false;
  for (const f of trip.freezeHistory) {
    if (f.at <= t) freeze = f.on;
    else break;
  }
  return { zone, freeze, inTrip: t >= trip.startedAt - 1000 };
}

export function tripApplyEvent(trip, evt, rules, at) {
  const active = !!trip && trip.status === 'active';
  // Event dari antrean probe dinilai dengan konteks saat kejadian (perkiraan dari `up`)
  const c = active ? (evt.delayS ? contextAt(trip, at - evt.delayS * 1000) : { zone: trip.zone, freeze: trip.freeze, inTrip: true }) : null;
  const ctx = { inTrip: !!c && c.inTrip, zone: c?.zone ?? null, freeze: c?.freeze ?? false };
  const { code, reason } = classifyEvent(evt, ctx);
  const out = { code, counted: false, weight: 0, reason, note: null, becameHigh: false, tierChanged: false, zone: ctx.zone, freeze: ctx.freeze, inTrip: ctx.inTrip };
  if (!active || !ctx.inTrip) return out;
  trip.eventCount += 1;
  if (!code) return out;
  const reg = registerCode(trip, code, rules);
  out.counted = reg.counted;
  out.note = reg.note;
  out.weight = reg.counted ? Number(rules.weights[code] ?? 0) : 0;
  trip.hits.push({ code, at, eventId: evt.id ?? null, counted: reg.counted, weight: out.weight });
  const r = tripRecompute(trip, rules);
  out.becameHigh = r.becameHigh;
  out.tierChanged = r.tierChanged;
  return out;
}

export function tripRecompute(trip, rules) {
  const { raw, score } = scoreOf(trip.codes, rules);
  const prevTier = trip.tier;
  trip.rawScore = raw;
  trip.score = score;
  trip.tier = tierOf(score, rules);
  return { tierChanged: prevTier !== trip.tier, becameHigh: prevTier !== 'high' && trip.tier === 'high' };
}

export function tripClose(trip, at, by, note) {
  trip.status = 'closed';
  trip.closedAt = at;
  trip.freeze = false;
  tripLog(
    trip,
    at,
    'close',
    `Trip ditutup · skor akhir ${trip.score}${note ? ' · ' + note : ''}`,
    by,
  );
}

/** Checkpoint berikutnya yang belum dicapai. */
export function nextCheckpoint(trip) {
  return trip.schedule.find((s) => !s.reachedAt) ?? null;
}

export function transitDeadline(trip) {
  const atm = trip.schedule.find((s) => s.zone === 'ATM');
  return atm ? atm.due + trip.toleranceMin * 60e3 : null;
}
