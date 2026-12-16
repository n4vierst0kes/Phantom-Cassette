// Store utama: perangkat, telemetri, event, trip, alert. Bertindak sebagai "server aturan"
// (pengganti sementara flow Node-RED): menerima pesan MQTT tiruan dari probe virtual, membuang
// seq ganda, menerapkan konteks zona/jendela beku, menghitung skor per trip, membuat C3/C8.
// Edisi simulasi: sumber data selalu simulator bawaan (tanpa broker MQTT), sehingga dashboard ini
// tidak bisa mengirim perintah atau konteks zona ke probe fisik yang dipantau dashboard utama.
import { defineStore } from 'pinia';
import { ref, reactive, shallowRef, triggerRef, computed, markRaw, watch } from 'vue';
import { useSettings, TOPIC_ROOT } from './settings.js';
import { routeById, defaultSchedule, buildProbeDefs, probeDefById } from '../data/fleet.js';
import { generateHistory } from '../data/history.js';
import { Simulator } from '../sim/Simulator.js';
import { anomalyTable } from '../sim/anomaly.js';
import {
  newTrip,
  tripSetZone,
  tripSetFreeze,
  tripConfirmSeal,
  tripApplyEvent,
  tripRecompute,
  tripClose,
  tripLog,
  nextCheckpoint,
  transitDeadline,
} from '../domain/trips.js';
import { parseJson, payloadText, validEvent, eventFields, eventToJson } from '../domain/payloads.js';
import { currentC2Rule, sameC2Rule, tripC2Threshold } from '../domain/rules.js';
import { COMMANDS, FIRMWARE, ZONE_INFO, applyFirmware } from '../domain/constants.js';
import { loadJson, saveCompressed, removeKey } from '../lib/storage.js';
import { fmtTimeShort, fmtNum } from '../lib/format.js';
import { createEmitter } from '../lib/emitter.js';

export const clock = { now: () => Date.now(), warming: false };
export const bus = createEmitter();

const DATA_VERSION = 4;
const TELEMETRY_KEEP_MS = 30 * 60e3;
const TELEMETRY_SAVE_MS = 15 * 60e3;
const MAX_EVENTS = 6000;
const WARMUP_MS = 22 * 60e3;
const SNAPSHOT_MAX_AGE = 6 * 3600e3;
const WILL_GRACE_MS = 5000; // 2,5 × periode telemetri mode Live

const pad = (n, w = 2) => String(n).padStart(w, '0');
function dayCode(t) {
  const d = new Date(t + 7 * 3600e3);
  return `${String(d.getUTCFullYear()).slice(2)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

function makeDevice(def, at) {
  return {
    id: def.id,
    name: def.name || def.id,
    depot: def.depot || '–',
    hasBattery: !!def.hasBattery,
    fw: def.fw || '–',
    notes: def.notes || '',
    routes: def.routes || [],
    addedAt: at,
    discovered: !!def.discovered,
    status: 'unknown',
    statusAt: null,
    lastSeenAt: null,
    lastTelemetryAt: null,
    lastEventAt: null,
    t: null,
    lid: 0,
    mode: null,
    eventsTotal: 0,
    dupDropped: 0,
    staleWills: 0,
    willPendingAt: null,
    faults: {},
    simAuto: def.autopilot ?? false,
  };
}

export const useFleet = defineStore('fleet', () => {
  const settings = useSettings();

  const source = ref('sim'); // edisi simulasi: selalu simulator bawaan
  const devices = reactive({});
  const trips = ref([]);
  const events = shallowRef([]);
  const alerts = ref([]);
  const counters = reactive({ dayCounters: {}, alertSeq: 0, serverSeq: 0 });
  const telemetryRev = reactive({});
  const telemetry = new Map();
  const seen = new Map();
  const conn = reactive({ state: 'idle', detail: '', at: null, messages: 0, lastMessageAt: null, parseErrors: 0 });
  const ready = ref(false);
  const sim = shallowRef(null);
  const simUi = reactive({ rev: 0, scenario: null, serial: {} });
  const demoInfo = reactive({ probes: 0, days: 0, seed: 0, at: null }); // parameter data demo yang sedang dipakai
  let transport = null;
  let dirty = false;
  const timers = [];

  // ------------------------------------------------------------- turunan
  const deviceList = computed(() => Object.values(devices).sort((a, b) => a.id.localeCompare(b.id, 'id', { numeric: true })));
  const tripIndex = computed(() => new Map(trips.value.map((t) => [t.id, t])));
  const activeTrips = computed(() => trips.value.filter((t) => t.status === 'active'));
  const activeTripByDevice = computed(() => {
    const m = {};
    for (const t of trips.value) if (t.status === 'active' && !m[t.deviceId]) m[t.deviceId] = t;
    return m;
  });
  const openAlerts = computed(() => alerts.value.filter((a) => a.status === 'open'));
  const alertIndex = computed(() => new Map(alerts.value.map((a) => [a.id, a])));

  const tripById = (id) => tripIndex.value.get(id) ?? null;
  const alertById = (id) => alertIndex.value.get(id) ?? null;
  const activeTrip = (deviceId) => activeTripByDevice.value[deviceId] ?? null;
  const telemetryOf = (id) => telemetry.get(id) ?? [];
  const root = () => TOPIC_ROOT;

  function markDirty() {
    dirty = true;
  }

  // Ambang C2 probe virtual diubah (Pengaturan › Ambang probe virtual) saat trip sedang ter-seal:
  // probe virtual langsung memakai ambang baru (firmware menghitung ambang di setiap evaluasi),
  // jadi trip aktif ikut diperbarui dan perubahannya dicatat. Trip yang sudah selesai tetap
  // memakai aturan yang tercatat saat Seal.
  watch(
    () => `${FIRMWARE.c2Pct}|${FIRMWARE.c2NoiseFactor}|${FIRMWARE.c2MinG}`,
    () => {
      const rule = currentC2Rule();
      const at = clock.now();
      for (const t of trips.value) {
        if (t.status !== 'active' || !t.sealedAt || !t.c2Rule || sameC2Rule(t.c2Rule, rule)) continue;
        const before = tripC2Threshold(t);
        t.c2Rule = rule;
        tripLog(t, at, 'seal', `Ambang C2 probe virtual diubah · ${fmtNum(before)} g → ${fmtNum(tripC2Threshold(t))} g`, 'Pengaturan simulasi');
        markDirty();
      }
    },
  );

  // ---------------------------------------------------------- penerimaan
  function ingest(topic, payload, meta = {}) {
    const at = meta.at ?? clock.now();
    conn.messages += 1;
    conn.lastMessageAt = at;
    const parts = String(topic).split('/');
    if (parts.length !== 3 || parts[0] !== root()) return;
    const [, id, kind] = parts;
    if (id === 'ctx' || !['status', 'telemetry', 'event'].includes(kind)) return;
    const dev = devices[id];
    if (!dev) return; // pesan dari probe virtual yang sudah dihapus
    const text = payloadText(payload);
    if (dev.willPendingAt != null && at >= dev.willPendingAt && !(kind === 'status' && text.trim() === 'offline')) {
      // Probe masih mengirim data setelah Last Will: Last Will itu dari sesi lama, abaikan
      dev.willPendingAt = null;
      dev.staleWills += 1;
    }
    if (kind === 'status') onStatus(dev, text.trim(), at, meta);
    else {
      const obj = parseJson(text);
      if (!obj) {
        conn.parseErrors += 1;
        return;
      }
      if (kind === 'telemetry') onTelemetry(dev, obj, at);
      else onEvent(dev, obj, text, at, topic);
    }
    markDirty();
  }

  function onStatus(dev, s, at, meta) {
    if (!['online', 'sleeping', 'offline'].includes(s)) return;
    if (s === 'offline' && !meta.retain && dev.status === 'online' && dev.lastSeenAt && at - dev.lastSeenAt < 10000) {
      // Last Will yang tiba saat probe baru saja mengirim data bisa berasal dari sesi lama
      // (probe sudah tersambung lagi, mis. reboot) atau dari koneksi yang baru saja putus.
      // Ditunda WILL_GRACE_MS: bila probe masih mengirim data, Last Will diabaikan (ingest),
      // bila tidak, status offline diterapkan dengan waktu Last Will (watchdog).
      if (dev.willPendingAt == null) dev.willPendingAt = at;
      return;
    }
    applyStatus(dev, s, at, meta);
  }

  function applyStatus(dev, s, at, meta) {
    const prev = dev.status;
    dev.status = s;
    dev.statusAt = at;
    if (!meta.retain && s !== 'offline') dev.lastSeenAt = at;
    const trip = activeTrip(dev.id);
    if (prev !== s && prev !== 'unknown') {
      if (s === 'offline') {
        if (trip) tripLog(trip, at, 'status', 'Status probe offline (Last Will dari broker)');
        if (!clock.warming) bus.emit('device-offline', dev);
      } else if (prev === 'offline' && trip) tripLog(trip, at, 'status', 'Probe online lagi');
    }
    if (s !== 'offline' && trip?.offlineFlagged) trip.offlineFlagged = false;
  }

  function onTelemetry(dev, o, at) {
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const ax = num(o.ax);
    const ay = num(o.ay);
    const az = num(o.az);
    const amag = ax != null && ay != null && az != null ? Math.sqrt(ax * ax + ay * ay + az * az) : null;
    const t = {
      seq: num(o.seq),
      lux: num(o.lux),
      g: num(o.g),
      ax,
      ay,
      az,
      amag,
      lid: o.lid ? 1 : 0,
      reed: o.reed ? 1 : 0,
      tamper: o.tamper ? 1 : 0,
      bat: num(o.bat),
      rssi: num(o.rssi),
      up: num(o.up),
      mode: o.mode === 'armed' ? 'armed' : 'live',
      sealed: o.sealed ? 1 : 0,
      // Firmware hw-v1.0 mengirim "cal": 0 selama timbangan belum dikalibrasi (g = null). Firmware lama tidak mengirimnya.
      cal: o.cal === 0 ? 0 : o.cal === 1 ? 1 : null,
      at,
    };
    dev.t = t;
    dev.lid = t.lid;
    dev.mode = t.mode;
    dev.lastSeenAt = at;
    dev.lastTelemetryAt = at;
    if (dev.status !== 'online') {
      dev.status = 'online';
      dev.statusAt = at;
    }
    if (t.g === null && t.cal !== 0) dev.faults.hx711 = at;
    let buf = telemetry.get(dev.id);
    if (!buf) telemetry.set(dev.id, (buf = []));
    buf.push({ t: at, lux: t.lux, g: t.g, amag, ax, ay, az, rssi: t.rssi });
    let cut = 0;
    while (cut < buf.length && at - buf[cut].t > TELEMETRY_KEEP_MS) cut++;
    if (cut) buf.splice(0, cut);
    telemetryRev[dev.id] = (telemetryRev[dev.id] || 0) + 1;

    const trip = activeTrip(dev.id);
    if (trip) {
      if (trip.sealPendingAt && t.sealed) {
        tripConfirmSeal(trip, at, t.g ?? 0, 0);
        if (!clock.warming) bus.emit('notice', { tone: 'good', title: 'Seal dikonfirmasi probe', detail: `${dev.id} · baseline ${Math.round(t.g ?? 0)} g` });
      } else if (trip.sealedAt && !t.sealed && !trip.sealPendingAt) {
        trip.sealedAt = null;
        trip.baseline = null;
        tripLog(trip, at, 'seal', 'Probe melaporkan seal tidak aktif lagi');
      }
    }
  }

  function onEvent(dev, o, text, at, topic) {
    if (!validEvent(o)) {
      conn.parseErrors += 1;
      return;
    }
    let set = seen.get(dev.id);
    if (!set) seen.set(dev.id, (set = new Set()));
    if (set.has(o.seq)) {
      dev.dupDropped += 1; // seq ganda (kirim ulang QoS 1) dibuang
      return;
    }
    set.add(o.seq);
    if (set.size > 800) set.delete(set.values().next().value);
    dev.lastSeenAt = at;
    dev.lastEventAt = at;
    dev.eventsTotal += 1;
    const fields = eventFields(o);
    const e = {
      id: `${dev.id}:${o.seq}`,
      deviceId: dev.id,
      seq: o.seq,
      type: o.type,
      value: Number(o.value),
      fields,
      up: Number.isFinite(o.up) ? o.up : null,
      at,
      source: 'probe',
      topic,
      raw: null, // payload disusun ulang dari data event saat ditampilkan (eventToJson)
    };
    if (e.up != null && dev.t?.up != null && dev.lastTelemetryAt && e.up >= dev.t.up - 2) {
      const lag = dev.t.up + (at - dev.lastTelemetryAt) / 1000 - e.up;
      if (lag > 6 && lag < 7200) e.delayS = Math.round(lag);
    }
    if (o.type === 'LID_OPEN') dev.lid = 1;
    if (o.type === 'LID_CLOSE') dev.lid = 0;
    if (o.type === 'SENSOR_FAIL' && fields.sensor) dev.faults[fields.sensor] = at;
    const trip = activeTrip(dev.id);
    if (o.type === 'WEIGHT_DELTA' && trip?.sealedAt && Number.isFinite(fields.base)) trip.baseline = fields.base;
    applyAndStore(e, trip, at);
  }

  function applyAndStore(e, trip, at) {
    const r = tripApplyEvent(trip && trip.status === 'active' ? trip : null, e, settings.rules, at);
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
    events.value.push(markRaw(e));
    if (events.value.length > MAX_EVENTS + 500) events.value.splice(0, events.value.length - MAX_EVENTS);
    triggerRef(events);
    if (r.becameHigh) createAlert(trip, at);
    if (!clock.warming) bus.emit('event', e);
    markDirty();
  }

  function serverEvent(trip, type, fields, at) {
    counters.serverSeq += 1;
    const e = {
      id: `${trip.id}:S${counters.serverSeq}`,
      deviceId: trip.deviceId,
      seq: null,
      type,
      value: 1,
      fields,
      up: null,
      at,
      source: 'server',
      topic: null,
      raw: null,
      reasonText: fields.detail,
    };
    applyAndStore(e, trip, at);
  }

  function createAlert(trip, at) {
    counters.alertSeq += 1;
    const alert = {
      id: `ALR-${pad(counters.alertSeq, 4)}`,
      tripId: trip.id,
      deviceId: trip.deviceId,
      createdAt: at,
      status: 'open',
      ackAt: null,
      ackBy: null,
      note: '',
      score: trip.score,
      codes: Object.keys(trip.codes),
    };
    trip.alertId = alert.id;
    alerts.value.unshift(alert);
    tripLog(trip, at, 'alert', `Alert ${alert.id} dibuat · skor ${trip.score} (Tinggi)`);
    if (!clock.warming) bus.emit('alert', { alert: alerts.value[0], trip });
  }

  // ------------------------------------------------------ watchdog server
  function watchdog(now = clock.now()) {
    // Last Will yang ditunda: probe tidak mengirim apa pun lagi, jadi benar-benar offline
    for (const dev of Object.values(devices)) {
      if (dev.willPendingAt != null && now - dev.willPendingAt >= WILL_GRACE_MS) {
        const at = dev.willPendingAt;
        dev.willPendingAt = null;
        applyStatus(dev, 'offline', at, { retain: false });
        markDirty();
      }
    }
    const tolMs = settings.rules.checkpointToleranceMin * 60e3;
    for (const trip of activeTrips.value) {
      // C3: checkpoint berikutnya tidak tercatat sebelum batas + toleransi
      const cp = nextCheckpoint(trip);
      if (cp && !cp.missed && now > cp.due + tolMs) {
        cp.missed = true;
        const tol = settings.rules.checkpointToleranceMin;
        serverEvent(
          trip,
          'CHECKPOINT_MISSED',
          { zone: cp.zone, due: cp.due, toleranceMin: tol, detail: `Zona ${ZONE_INFO[cp.zone]?.label ?? cp.zone} tidak tercatat sebelum ${fmtTimeShort(cp.due)} + toleransi ${tol} mnt` },
          now,
        );
      }
      const dev = devices[trip.deviceId];
      if (!dev) continue;
      // C8: offline di luar jendela transit, atau heartbeat hilang > n × interval
      if (!trip.offlineFlagged && dev.status === 'offline') {
        const deadline = transitDeadline(trip);
        const allowed = trip.zone === 'TRANSIT' && (deadline == null || now <= deadline);
        if (!allowed) {
          trip.offlineFlagged = true;
          const where = ZONE_INFO[trip.zone]?.label ?? trip.zone;
          serverEvent(
            trip,
            'OFFLINE',
            { detail: trip.zone === 'TRANSIT' ? 'Masih offline setelah batas waktu transit' : `Last Will: probe offline di zona ${where}` },
            now,
          );
        }
      }
      const hbLimit = settings.rules.heartbeatMissFactor * FIRMWARE.heartbeatS * 1000;
      if (!trip.offlineFlagged && dev.status === 'sleeping' && dev.lastSeenAt && now - dev.lastSeenAt > hbLimit) {
        trip.offlineFlagged = true;
        serverEvent(trip, 'OFFLINE', { heartbeat: 1, detail: `Heartbeat hilang lebih dari ${settings.rules.heartbeatMissFactor}× interval (${FIRMWARE.heartbeatS / 60} mnt)` }, now);
      }
      // Seal yang tidak dikonfirmasi probe
      if (trip.sealPendingAt && dev.status === 'online' && now - trip.sealPendingAt > 9000) {
        trip.sealPendingAt = null;
        tripLog(trip, now, 'seal', 'Seal tidak dikonfirmasi probe (cek tutup dan HX711)');
        if (!clock.warming) bus.emit('notice', { tone: 'warning', title: 'Seal tidak dikonfirmasi', detail: `${dev.id}: telemetri tidak menunjukkan sealed = 1` });
      }
    }
  }

  // ------------------------------------------------------ aksi operator
  function opName(opts = {}) {
    return opts.by || (opts.auto ? 'Autopilot simulasi' : settings.prefs.operatorName || 'Operator');
  }

  function publish(topic, payload, opts = {}) {
    if (!transport) return { ok: false, reason: 'Tidak ada koneksi data' };
    return transport.publish(topic, payload, opts) || { ok: true };
  }

  function publishCtx(kind, value) {
    return publish(`${root()}/ctx/${kind}`, String(value), { qos: 1, retain: true });
  }

  function nextTripId(at) {
    const dc = dayCode(at);
    counters.dayCounters[dc] = (counters.dayCounters[dc] || 0) + 1;
    return `TRP-${dc}-${pad(counters.dayCounters[dc], 3)}`;
  }

  /** Aksi trip manual pada probe autopilot: operator mengambil alih, autopilot probe itu dimatikan. */
  function takeOver(deviceId, opts = {}) {
    if (opts.auto || clock.warming) return;
    const dev = devices[deviceId];
    if (!dev?.simAuto) return;
    simSetAutopilot(deviceId, false);
    bus.emit('notice', { tone: 'info', title: `Autopilot ${dev.name} dimatikan`, detail: 'Trip probe ini sekarang dikendalikan operator', sim: true });
  }

  function startTrip({ deviceId, routeId, operator, toleranceMin, schedule, auto } = {}) {
    const at = clock.now();
    if (!devices[deviceId]) throw new Error('Probe tidak ditemukan');
    if (activeTrip(deviceId)) throw new Error(`${deviceId} masih memiliki trip berjalan`);
    takeOver(deviceId, { auto });
    const route = routeById(routeId) ?? routeById(devices[deviceId].routes?.[0]) ?? routeById('R01');
    const trip = newTrip({
      id: nextTripId(at),
      deviceId,
      route,
      operator: operator || opName({ auto }),
      startedAt: at,
      toleranceMin: toleranceMin ?? settings.rules.checkpointToleranceMin,
      schedule: schedule ?? defaultSchedule(route, at),
    });
    trips.value.unshift(trip);
    publishCtx('zone', 'VAULT');
    publishCtx('freeze', 'false');
    markDirty();
    return trips.value[0];
  }

  function requireActive(tripId) {
    const trip = tripById(tripId);
    if (!trip) throw new Error('Trip tidak ditemukan');
    if (trip.status !== 'active') throw new Error('Trip sudah ditutup');
    return trip;
  }

  function setZone(tripId, zone, opts = {}) {
    const trip = requireActive(tripId);
    takeOver(trip.deviceId, opts);
    if (tripSetZone(trip, zone, clock.now(), opName(opts))) {
      publishCtx('zone', zone);
      markDirty();
    }
    return trip;
  }

  function setFreeze(tripId, on, opts = {}) {
    const trip = requireActive(tripId);
    takeOver(trip.deviceId, opts);
    if (tripSetFreeze(trip, on, clock.now(), opName(opts))) {
      publishCtx('freeze', on ? 'true' : 'false');
      markDirty();
    }
    return trip;
  }

  /** Alasan Seal tidak bisa dijalankan (null = boleh). */
  function sealBlocker(trip) {
    if (!trip || trip.status !== 'active') return 'Tidak ada trip berjalan';
    if (trip.zone !== 'PREPARASI') return 'Seal hanya di zona Preparasi';
    const dev = devices[trip.deviceId];
    if (!dev || dev.status === 'offline' || dev.status === 'unknown') return 'Probe tidak tersambung';
    if (dev.lid) return 'Tutup kaset masih terbuka';
    if (trip.sealPendingAt) return 'Menunggu konfirmasi probe';
    return null;
  }

  function seal(tripId, opts = {}) {
    const trip = requireActive(tripId);
    const block = sealBlocker(trip);
    if (block) throw new Error(block);
    takeOver(trip.deviceId, opts);
    const at = clock.now();
    trip.sealPendingAt = at;
    tripLog(trip, at, 'cmd', 'Perintah seal dikirim', opName(opts));
    const res = publish(`${root()}/${trip.deviceId}/cmd`, 'seal', { qos: 1 });
    if (res && res.ok === false && !res.queued) {
      trip.sealPendingAt = null;
      throw new Error(res.reason || 'Perintah gagal dikirim');
    }
    markDirty();
    return res;
  }

  function command(deviceId, cmd, opts = {}) {
    if (!COMMANDS.includes(cmd)) throw new Error(`Perintah "${cmd}" tidak diizinkan`);
    const dev = devices[deviceId];
    if (!dev) throw new Error('Probe tidak ditemukan');
    const at = clock.now();
    const res = publish(`${root()}/${deviceId}/cmd`, cmd, { qos: 1 }) || { ok: true };
    const trip = activeTrip(deviceId);
    if (trip) {
      tripLog(trip, at, 'cmd', `Perintah ${cmd} dikirim${res.queued ? ' (ditahan broker sampai probe tersambung)' : ''}`, opName(opts));
      if (cmd === 'tare' && (trip.sealedAt || trip.sealPendingAt)) {
        trip.sealedAt = null;
        trip.sealPendingAt = null;
        trip.baseline = null;
        tripLog(trip, at, 'seal', 'Tare menghapus seal di probe; jalankan Seal lagi', opName(opts));
      }
    }
    markDirty();
    return res;
  }

  function closeTrip(tripId, opts = {}) {
    const trip = requireActive(tripId);
    takeOver(trip.deviceId, opts);
    tripClose(trip, clock.now(), opName(opts), opts.note);
    markDirty();
    return trip;
  }

  function ack(alertId, { note = '', by } = {}) {
    const alert = alertById(alertId);
    if (!alert) throw new Error('Alert tidak ditemukan');
    if (alert.status === 'acked') return alert;
    const at = clock.now();
    alert.status = 'acked';
    alert.ackAt = at;
    alert.ackBy = by || settings.prefs.operatorName || 'Operator';
    alert.note = note.trim();
    const trip = tripById(alert.tripId);
    if (trip) tripLog(trip, at, 'ack', `Alert ${alert.id} di-acknowledge${alert.note ? ' · ' + alert.note : ''}`, alert.ackBy);
    markDirty();
    return alert;
  }

  function recomputeActive() {
    for (const t of activeTrips.value) {
      const r = tripRecompute(t, settings.rules);
      if (r.becameHigh && !t.alertId) createAlert(t, clock.now());
    }
    markDirty();
  }

  // ------------------------------------------------------------ perangkat
  function registerDevice(def, { silent = false } = {}) {
    const at = clock.now();
    if (devices[def.id]) throw new Error(`ID ${def.id} sudah dipakai`);
    devices[def.id] = makeDevice(def, at);
    if (sim.value) {
      const full = { fw: 'sim-v1.0', rssiBase: -62, noiseSd: 1.3, routes: ['R01'], ...def };
      sim.value.addProbe(full, at, 0);
      if (def.autopilot) sim.value.setAutopilot(def.id, true);
    }
    if (!silent) markDirty();
    return devices[def.id];
  }

  function updateDevice(id, patch) {
    const dev = devices[id];
    if (!dev) return;
    for (const k of ['name', 'depot', 'notes', 'hasBattery']) if (k in patch) dev[k] = patch[k];
    // Probe virtual ikut berubah agar telemetri baterai sesuai dengan data perangkat
    if ('hasBattery' in patch) sim.value?.probe(id)?.setParam('hasBattery', !!patch.hasBattery);
    simUi.rev += 1;
    markDirty();
  }

  function removeDevice(id) {
    if (activeTrip(id)) throw new Error('Tutup trip yang berjalan sebelum menghapus probe');
    delete devices[id];
    telemetry.delete(id);
    delete telemetryRev[id];
    sim.value?.removeProbe(id);
    markDirty();
  }

  function deviceStatus(id) {
    return devices[id]?.status ?? 'unknown';
  }

  // ----------------------------------------------------------- simulator
  const operatorApi = {
    startTrip: (o) => startTrip(o),
    setZone: (id, z, o) => setZone(id, z, o),
    setFreeze: (id, on, o) => setFreeze(id, on, o),
    seal: (id, o) => {
      try {
        return seal(id, o);
      } catch (err) {
        return { ok: false, reason: err.message };
      }
    },
    closeTrip: (id, o) => closeTrip(id, o),
    command: (dev, cmd, o) => command(dev, cmd, o),
    activeTrip: (dev) => activeTrip(dev),
    tripById: (id) => tripById(id),
    deviceStatus: (id) => deviceStatus(id),
    weight: (code) => settings.rules.weights?.[code], // bobot aturan skor saat ini (keterangan skenario)
    updateDevice: (id, patch) => updateDevice(id, patch), // nama/depo probe dari skenario JSON
    deviceRoutes: (id) => devices[id]?.routes,
    toleranceMin: () => settings.rules.checkpointToleranceMin, // toleransi checkpoint (rencana C3 autopilot)
  };

  function simAct(id, action, ...args) {
    sim.value?.act(id, action, ...args);
    if (devices[id] && sim.value?.unit(id)) devices[id].simAuto = sim.value.unit(id).auto;
    simUi.rev += 1;
  }

  function simSetAutopilot(id, on) {
    sim.value?.setAutopilot(id, on);
    if (devices[id]) devices[id].simAuto = on;
    simUi.rev += 1;
  }

  function refreshSimUi() {
    simUi.rev += 1;
    const sc = sim.value?.scenario;
    simUi.scenario = sc
      ? { key: sc.key, id: sc.id, title: sc.title, idx: sc.idx, total: sc.steps.length, caption: sc.caption, done: sc.done, gate: !!sc.gate, nextAt: sc.nextAt, json: !!sc.json }
      : null;
  }

  /** Parameter fisik probe virtual (panel Simulator > Parameter). */
  function simParam(id, key, value) {
    const v = sim.value?.act(id, 'param', key, value);
    if (key === 'hasBattery' && devices[id]) {
      devices[id].hasBattery = !!value;
      markDirty();
    }
    simUi.rev += 1;
    return v;
  }

  /** Parameter probe kembali ke nilai awalnya. */
  function simResetParams(id) {
    const p = sim.value?.probe(id);
    if (!p) return null;
    const wasCal = p.nvs.calibrated !== false;
    const v = p.resetParams();
    if (!wasCal) pushSerial(id, '[OK] cal: faktor kalibrasi tersimpan di NVS (simulasi). Seal dihapus, jalankan seal lagi.');
    if (devices[id] && devices[id].hasBattery !== v.hasBattery) {
      devices[id].hasBattery = v.hasBattery;
      markDirty();
    }
    simUi.rev += 1;
    return v;
  }

  /** Kalibrasi timbangan probe virtual (false = seperti firmware alat fisik yang baru di-flash). */
  function simCalibrate(id, on) {
    const p = sim.value?.probe(id);
    if (!p) return null;
    const res = sim.value.act(id, 'calibrate', on);
    const trip = activeTrip(id);
    if (trip && (trip.sealedAt || trip.sealPendingAt)) {
      const at = clock.now();
      trip.sealedAt = null;
      trip.sealPendingAt = null;
      trip.baseline = null;
      tripLog(trip, at, 'seal', on ? 'Kalibrasi ulang menghapus seal di probe; jalankan Seal lagi' : 'Timbangan probe belum dikalibrasi; seal tidak aktif');
      markDirty();
    }
    simUi.rev += 1;
    return res;
  }

  /** Skenario langkah manual: lanjut ke langkah berikutnya. */
  function simNextStep() {
    const ok = sim.value?.nextStep() ?? false;
    refreshSimUi();
    return ok;
  }

  function simRunScenario(id, key) {
    const ok = sim.value?.runScenarioKey(id, key);
    if (ok && devices[id]) devices[id].simAuto = false;
    refreshSimUi();
    return ok;
  }

  function simStopScenario() {
    sim.value?.stopScenario();
    refreshSimUi();
  }

  /** Skenario dari JSON (Pengaturan › Skenario). `scn` hasil parseScenario. */
  function simRunJson(scn) {
    if (!sim.value) return { ok: false, reason: 'Simulator belum berjalan' };
    if (!devices[scn.probe] || !sim.value.has(scn.probe)) {
      const ids = Object.keys(devices).sort();
      return { ok: false, reason: `Probe ${scn.probe} tidak ada di armada (${ids.length ? `${ids[0]}–${ids.at(-1)}` : 'kosong'})` };
    }
    devices[scn.probe].simAuto = false;
    const res = sim.value.runJsonScenario(scn);
    refreshSimUi();
    return res;
  }

  function pushSerial(id, line) {
    if (!simUi.serial[id]) simUi.serial[id] = [];
    const arr = simUi.serial[id];
    arr.push({ at: clock.now(), line });
    if (arr.length > 40) arr.splice(0, arr.length - 40);
  }

  // ----------------------------------------------------------- persistensi
  function snapshot() {
    const ev = events.value.slice(-MAX_EVENTS).map((e) => (source.value === 'sim' && e.source === 'probe' ? { ...e, raw: null } : e));
    const tel = {};
    const now = clock.now();
    for (const [id, buf] of telemetry) {
      tel[id] = buf
        .filter((p) => now - p.t <= TELEMETRY_SAVE_MS)
        .map((p) => [p.t, p.lux, p.g, p.ax, p.ay, p.az, p.rssi]);
    }
    const simState = {};
    if (sim.value) for (const id of Object.keys(devices)) {
      const p = sim.value.probe(id);
      if (p) simState[id] = p.exportState();
    }
    return {
      v: DATA_VERSION,
      source: source.value,
      savedAt: now,
      devices: Object.values(devices),
      trips: trips.value,
      events: ev,
      alerts: alerts.value,
      counters: { ...counters },
      seen: Object.fromEntries([...seen].map(([id, set]) => [id, [...set].slice(-300)])),
      telemetry: tel,
      sim: simState,
      demo: { ...demoInfo },
    };
  }

  // Disimpan terkompresi: di Chrome semua halaman file:// berbagi satu kuota localStorage dengan dashboard utama
  // (lihat lib/storage.js). Bila tetap gagal (kuota penuh), simpan versi yang lebih ramping.
  function save() {
    if (!ready.value) return;
    const key = `data:${source.value}`;
    const snap = snapshot();
    if (!saveCompressed(key, snap)) {
      snap.events = snap.events.slice(-2500);
      snap.telemetry = {};
      saveCompressed(key, snap);
    }
    dirty = false;
  }

  function resetState() {
    for (const k of Object.keys(devices)) delete devices[k];
    for (const k of Object.keys(telemetryRev)) delete telemetryRev[k];
    trips.value = [];
    events.value = [];
    alerts.value = [];
    Object.assign(counters, { dayCounters: {}, alertSeq: 0, serverSeq: 0 });
    telemetry.clear();
    seen.clear();
    Object.assign(conn, { state: 'idle', detail: '', at: null, messages: 0, lastMessageAt: null, parseErrors: 0 });
  }

  function restore(snap) {
    for (const d of snap.devices || []) devices[d.id] = { ...makeDevice(d, d.addedAt), ...d };
    trips.value = snap.trips || [];
    events.value = (snap.events || []).map((e) => markRaw(e));
    alerts.value = snap.alerts || [];
    Object.assign(counters, snap.counters || {});
    for (const [id, arr] of Object.entries(snap.seen || {})) seen.set(id, new Set(arr));
    for (const [id, rows] of Object.entries(snap.telemetry || {})) {
      telemetry.set(
        id,
        rows.map(([t, lux, g, ax, ay, az, rssi]) => ({
          t,
          lux,
          g,
          ax,
          ay,
          az,
          rssi,
          amag: ax != null && ay != null && az != null ? Math.sqrt(ax * ax + ay * ay + az * az) : null,
        })),
      );
      telemetryRev[id] = 1;
    }
  }

  // -------------------------------------------------------------- start
  function stopTransport() {
    if (transport) transport.stop();
    transport = null;
    if (sim.value) sim.value.stop();
    sim.value = null;
  }

  /** Definisi probe virtual: dari armada contoh bila ID-nya dikenal, selain itu nilai umum. */
  function defFor(d) {
    return probeDefById(d.id) || { fw: 'sim-v1.0', rssiBase: -62, noiseSd: 1.3, routes: ['R01'] };
  }

  function initSim({ fresh = false } = {}) {
    const now = Date.now();
    const demo = settings.sim.demo;
    let snap = fresh ? null : loadJson('data:sim');
    if (snap && (snap.v !== DATA_VERSION || now - snap.savedAt > SNAPSHOT_MAX_AGE || now < snap.savedAt)) snap = null;
    resetState();
    let warmFrom = now - WARMUP_MS;
    if (snap) {
      restore(snap);
      warmFrom = Math.max(snap.savedAt, now - WARMUP_MS);
      // Trip autopilot yang terlalu lama tanpa simulator ditutup otomatis
      if (now - snap.savedAt > WARMUP_MS) {
        for (const t of activeTrips.value) {
          if (devices[t.deviceId]?.simAuto) tripClose(t, snap.savedAt + 1000, 'Sistem', 'ditutup otomatis: simulator tidak berjalan');
        }
      }
      Object.assign(demoInfo, snap.demo || { probes: Object.keys(devices).length, days: 30, seed: 0, at: snap.savedAt });
    } else {
      const probes = buildProbeDefs(demo.probes);
      const hist = generateHistory({
        now,
        rules: settings.rules,
        until: warmFrom - 3 * 60e3,
        probes,
        days: demo.days,
        seed: demo.seed,
        anomaly: (base) => anomalyTable(settings.sim, base),
      });
      for (const p of probes) devices[p.id] = makeDevice(p, now - (demo.days + 10) * 86400e3);
      Object.assign(demoInfo, { probes: probes.length, days: demo.days, seed: demo.seed, at: now });
      trips.value = hist.trips.slice().reverse();
      events.value = hist.events.map((e) => markRaw(e));
      alerts.value = hist.alerts.slice().reverse();
      counters.dayCounters = { ...hist.dayCounters };
      counters.alertSeq = hist.alertSeq;
      for (const e of hist.events) {
        if (e.seq == null) continue;
        if (!seen.has(e.deviceId)) seen.set(e.deviceId, new Set());
        seen.get(e.deviceId).add(e.seq);
        const d = devices[e.deviceId];
        d.eventsTotal += 1;
        d.lastEventAt = e.at;
      }
    }

    const seqByProbe = {};
    for (const e of events.value) if (e.seq != null) seqByProbe[e.deviceId] = Math.max(seqByProbe[e.deviceId] || 0, e.seq);
    const defs = Object.values(devices).map((d) => {
      const base = defFor(d);
      return { ...base, id: d.id, name: d.name, hasBattery: d.hasBattery, autopilot: snap ? d.simAuto : base.autopilot };
    });
    sim.value = new Simulator({
      defs,
      onMessage: ingest,
      operator: operatorApi,
      clock,
      seed: now % 100000,
      seqByProbe,
      settings: settings.sim,
      // Pesan simulator (skenario dimulai/selesai, autopilot dimatikan) disembunyikan di mode video; galat tetap tampil
      onNotice: (text, o = {}) => !clock.warming && bus.emit('notice', { tone: o.tone || 'info', title: text, sim: !o.important }),
      onSerial: (id, line) => pushSerial(id, line),
      startAt: warmFrom,
    });
    const s = sim.value;
    if (snap) {
      for (const d of Object.values(devices)) {
        const p = s.probe(d.id);
        if (p) p.importState(snap.sim?.[d.id], d.t, now);
      }
    } else {
      // Probe contoh mulai dalam mode Armed (menunggu di depo); probe01 di meja demo mode Live
      for (const [id, u] of s.units) {
        if (u.auto) {
          u.probe.nvs.mode = 'armed';
          u.probe.mode = 'armed';
          u.probe.world.load = 150;
        }
      }
      scriptPrototypeWarmup(s, warmFrom);
    }
    transport = {
      kind: 'sim',
      publish: (topic, payload) => s.publish(topic, payload),
      stop: () => s.stop(),
    };
    if (snap) s.fastForward(warmFrom, now, (t) => watchdog(t));
    else {
      // Satu insiden contoh: tutup kaset dibuka di Transit beberapa menit sebelum halaman tampil,
      // sehingga alur alert (banner, notifikasi, acknowledge) langsung terlihat. Data simulasi.
      const mid = now - 4 * 60e3;
      s.fastForward(warmFrom, mid, (t) => watchdog(t));
      const inc = demo.incident ? stageDemoIncident(s) : null;
      s.fastForward(mid + 200, mid + 45e3, (t) => watchdog(t));
      if (inc) inc.setLid(false);
      s.fastForward(mid + 45e3 + 200, now, (t) => watchdog(t));
    }
    const proto = s.unit('probe01');
    if (proto && !snap) {
      proto.auto = false;
      proto.plan = null;
    }
    s.start();
    Object.assign(conn, { state: 'connected', detail: 'Simulator bawaan', at: now });
  }

  function stageDemoIncident(s) {
    const cand = activeTrips.value.filter((t) => t.zone === 'TRANSIT' && t.sealedAt && t.deviceId !== 'probe01' && devices[t.deviceId]?.simAuto && t.score === 0);
    if (!cand.length) return null;
    const p = s.probe(cand[cand.length - 1].deviceId);
    if (!p) return null;
    p.setLid(true);
    return p;
  }

  /** Probe01 (prototipe) menjalani trip demo sampai zona Transit sebelum halaman tampil. */
  function scriptPrototypeWarmup(s, warmFrom) {
    const u = s.unit('probe01');
    if (!u) return;
    const p = u.probe;
    let tripId = null;
    const off = 9 * 60e3;
    u.auto = true;
    u.plan = {
      idx: 0,
      steps: [
        {
          t: off,
          run: (now) => {
            p.setLoad(150);
            const t = startTrip({
              deviceId: 'probe01',
              routeId: 'R00',
              operator: settings.prefs.operatorName,
              schedule: [
                { zone: 'PREPARASI', due: now + 15 * 60e3 },
                { zone: 'TRANSIT', due: now + 30 * 60e3 },
                { zone: 'ATM', due: now + 150 * 60e3 },
              ],
            });
            tripId = t.id;
          },
        },
        { t: off + 70e3, run: () => setZone(tripId, 'PREPARASI') },
        { t: off + 95e3, run: () => p.setLid(true) },
        { t: off + 115e3, run: () => command('probe01', 'tare') },
        { t: off + 140e3, run: () => p.setLoad(1150) },
        { t: off + 190e3, run: () => p.setLid(false) },
        { t: off + 215e3, run: () => operatorApi.seal(tripId) },
        { t: off + 290e3, run: () => setZone(tripId, 'TRANSIT') },
        { t: off + 320e3, run: (now) => p.nudge(now, 0.32) },
        { t: off + 330e3, run: () => (u.auto = false) },
      ],
    };
    u.elapsed = 0;
    u.idleUntil = warmFrom;
  }

  function init() {
    stopTransport();
    applyFirmware(settings.sim.firmware); // ambang probe virtual dari Pengaturan > Ambang probe
    ready.value = false;
    initSim();
    ready.value = true;
    if (!timers.length) {
      timers.push(setInterval(() => watchdog(), 1000));
      timers.push(setInterval(() => dirty && save(), 8000));
      timers.push(setInterval(refreshSimUi, 400));
      if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', () => save());
        document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
      }
    }
  }

  /** Membuat ulang data demo dengan parameter di Pengaturan > Simulator > Data demo. */
  function resetDemo() {
    stopTransport();
    ready.value = false;
    simUi.serial = {};
    initSim({ fresh: true });
    ready.value = true;
    save();
  }

  /** Menghapus semua data lokal (data + pengaturan). Halaman perlu dimuat ulang sesudahnya. */
  function wipeLocal() {
    stopTransport();
    ready.value = false; // cegah save() saat beforeunload menulis data lagi
    removeKey('data:sim');
    removeKey('settings');
    removeKey('skenario');
  }

  function exportSnapshot() {
    const snap = snapshot();
    snap.events = snap.events.map((e) => (e.raw ? e : { ...e, raw: e.seq != null ? eventToJson(e) : null }));
    return snap;
  }

  return {
    // state
    source,
    devices,
    trips,
    events,
    alerts,
    counters,
    telemetryRev,
    conn,
    ready,
    sim,
    simUi,
    // getters
    deviceList,
    activeTrips,
    activeTripByDevice,
    openAlerts,
    tripById,
    alertById,
    activeTrip,
    telemetryOf,
    deviceStatus,
    sealBlocker,
    // aksi
    init,
    ingest,
    watchdog,
    startTrip,
    setZone,
    setFreeze,
    seal,
    command,
    closeTrip,
    ack,
    recomputeActive,
    registerDevice,
    updateDevice,
    removeDevice,
    resetDemo,
    wipeLocal,
    save,
    exportSnapshot,
    simAct,
    simSetAutopilot,
    simRunScenario,
    simStopScenario,
    simRunJson,
    simParam,
    simResetParams,
    simCalibrate,
    simNextStep,
    demoInfo,
  };
});
