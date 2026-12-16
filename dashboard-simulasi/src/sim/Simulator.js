// Simulator armada: menjalankan probe virtual, "autopilot" operator untuk probe contoh,
// skenario demo A–D (sesuai wokwi/PANDUAN.md), dan percepatan waktu. Edisi simulasi menambah
// peluang anomali per kode, parameter fisik per probe, serta tempo dan langkah manual skenario.
// Simulator hanya berkomunikasi lewat pesan MQTT tiruan (onMessage) dan aksi operator
// (callback ke store), persis seperti probe nyata + operator di dashboard.
import { VirtualProbe } from './VirtualProbe.js';
import { createRng } from '../lib/rng.js';
import { OPERATORS, routeById } from '../data/fleet.js';
import { SCENARIOS } from './scenarios.js';
import { buildJsonSteps } from './jsonScenario.js';
import { anomalyTable } from './anomaly.js';
import { FIRMWARE as FW } from '../domain/constants.js';

const TICK_MS = 200;
const CONTAINER_G = 150;
// Aksi yang hanya mengubah lingkungan/parameter probe, bukan mengendalikan trip: autopilot tetap jalan.
const PASSIVE_ACTIONS = new Set(['param', 'calibrate']);

export class Simulator {
  constructor({ defs, onMessage, operator, clock, seed = 7, seqByProbe = {}, settings, onNotice, onSerial, startAt }) {
    this.onMessage = onMessage;
    this.operator = operator;
    this.clock = clock;
    this.settings = settings; // settings.sim (reaktif dari store): speed, autopilot, anomaly, tempo skenario, dst.
    this.onNotice = onNotice || (() => {});
    this.onSerial = onSerial || (() => {});
    this.rng = createRng(seed);
    this.units = new Map();
    this.timer = null;
    this.lastTick = 0;
    this.scenario = null;
    const now = startAt ?? clock.now();
    this.warmIdleMax = 35;
    for (const def of defs) this.addProbe(def, now, seqByProbe[def.id] ?? 0);
  }

  // ------------------------------------------------------------ armada
  addProbe(def, now = this.clock.now(), seqStart = 0) {
    const probe = new VirtualProbe({ ...def, eventSeqStart: seqStart }, { now, rng: this.rng.fork(def.id + now) });
    this.units.set(def.id, {
      def,
      probe,
      auto: !!def.autopilot,
      plan: null,
      idleUntil: null,
      elapsed: 0,
    });
    return probe;
  }

  removeProbe(id) {
    const u = this.units.get(id);
    if (!u) return;
    // Probe dimatikan: Last Will tidak dikirim karena dihapus dari armada
    this.units.delete(id);
  }

  has(id) {
    return this.units.has(id);
  }

  probe(id) {
    return this.units.get(id)?.probe ?? null;
  }

  unit(id) {
    return this.units.get(id) ?? null;
  }

  // ------------------------------------------------------------- jalan
  start() {
    if (this.timer) return;
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.step(Date.now()), TICK_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.stopScenario(true);
  }

  step(now) {
    const dt = Math.min(1000, Math.max(0, now - this.lastTick)) || TICK_MS;
    this.lastTick = now;
    this.tick(now, dt);
  }

  tick(now, dt, { warm = false } = {}) {
    const speed = warm ? 1 : this.settings.speed || 1;
    for (const [id, u] of this.units) {
      if (u.auto && (warm || this.settings.autopilot)) this.runAutopilot(id, u, now, dt * speed);
      const msgs = u.probe.tick(now, dt);
      for (const m of msgs) this.onMessage(m.topic, m.payload, { at: now, retain: m.retain, qos: m.qos });
    }
    if (this.scenario && !warm) this.runScenario(now);
  }

  /** Mempercepat waktu dari `from` sampai `to` (pemanasan saat dashboard dibuka). */
  fastForward(from, to, onTick) {
    const prev = this.clock.now;
    let t = from;
    this.clock.warming = true;
    this.clock.now = () => t;
    try {
      let nextWatch = from;
      for (; t <= to; t += TICK_MS) {
        this.tick(t, TICK_MS, { warm: true });
        if (t >= nextWatch) {
          onTick?.(t);
          nextWatch = t + 1000;
        }
      }
    } finally {
      this.clock.now = prev;
      this.clock.warming = false;
    }
  }

  // ---------------------------------------------------- perintah dashboard
  /** Pesan dari dashboard ke "broker". Hanya pc/{id}/cmd yang diteruskan ke probe. */
  publish(topic, payload) {
    const parts = topic.split('/');
    if (parts.length === 3 && parts[2] === 'cmd') {
      const p = this.probe(parts[1]);
      if (!p) return { ok: false, reason: 'Probe tidak dikenal' };
      const res = p.command(payload, this.clock.now());
      this.serialForCommand(parts[1], String(payload), res, p);
      return res;
    }
    return { ok: true };
  }

  serialForCommand(id, cmd, res, p) {
    const c = cmd.trim().toLowerCase();
    if (res.queued) return this.onSerial(id, `[MQTT] perintah "${c}" ditahan broker sampai probe tersambung`);
    if (!res.ok) return this.onSerial(id, `[DITOLAK] ${res.reason}`);
    if (c === 'seal') {
      const thr = Math.max(FW.c2Pct * Math.abs(p.baseline), FW.c2NoiseFactor * p.noise, FW.c2MinG);
      this.onSerial(id, `[OK] seal: baseline ${p.baseline.toFixed(1)} g, noise ${p.noise.toFixed(2)} g, ambang C2 ${thr.toFixed(1)} g`);
    } else if (c === 'tare') this.onSerial(id, '[OK] tare. Baseline dihapus, jalankan "seal" lagi.');
    else if (c.startsWith('mode')) this.onSerial(id, `[INFO] mode = ${c.slice(5).toUpperCase()}`);
    else if (c === 'reboot') this.onSerial(id, '=== PhantomCassette probe - reboot ===');
  }

  // ---------------------------------------------------- manipulasi fisik
  act(id, action, ...args) {
    const u = this.units.get(id);
    if (!u) return;
    const p = u.probe;
    const now = this.clock.now();
    if (u.auto && !this.scenario && !PASSIVE_ACTIONS.has(action)) {
      u.auto = false;
      u.plan = null;
      this.onNotice(`Autopilot ${id} dimatikan karena dikendalikan manual`);
    }
    switch (action) {
      case 'lid':
        p.setLid(args[0]);
        break;
      case 'light':
        p.setLightLeak(args[0]);
        break;
      case 'load':
        p.setLoad(args[0]);
        break;
      case 'nudge':
        p.nudge(now, args[0] ?? p.params.nudgeG);
        break;
      case 'shake':
        for (let i = 0; i < p.params.shockCount; i++) p.shock(now, now + i * 700);
        break;
      case 'tamper':
        p.setTamper(args[0]);
        break;
      case 'power':
        p.setPower(args[0], now);
        this.onSerial(id, args[0] ? '=== Daya kembali: probe boot ===' : '[SIM] daya probe dicabut');
        break;
      case 'wifi':
        p.setWifi(args[0], now);
        this.onSerial(id, args[0] ? '[NET] Wi-Fi tersambung lagi' : '[NET] Wi-Fi putus');
        break;
      case 'fail':
        p.setFailing(args[0], args[1]);
        break;
      case 'wake':
        p.wakeBySerial(now);
        this.onSerial(id, '[SIM] bangun: input Serial Monitor');
        break;
      case 'param':
        return p.setParam(args[0], args[1]);
      case 'calibrate': {
        const on = p.setCalibrated(args[0]);
        this.onSerial(
          id,
          on
            ? '[OK] cal: faktor kalibrasi tersimpan di NVS (simulasi). Seal dihapus, jalankan seal lagi.'
            : '[PERINGATAN] timbangan belum dikalibrasi: kosongkan wadah > tare > beban acuan > cal <gram>',
        );
        return on;
      }
      case 'restore':
        p.setPower(true, now);
        p.setWifi(true, now);
        p.setTamper(false);
        p.setLid(false);
        p.setLightLeak(0);
        for (const s of ['mpu6050', 'hx711', 'lux']) p.setFailing(s, false);
        break;
      default:
        break;
    }
  }

  setAutopilot(id, on) {
    const u = this.units.get(id);
    if (!u) return;
    u.auto = on;
    u.plan = null;
    u.idleUntil = on ? this.clock.now() + 5000 : null;
  }

  // ---------------------------------------------------------- autopilot
  runAutopilot(id, u, now, simDt) {
    if (!u.plan) {
      const trip = this.operator.activeTrip(id);
      if (trip) {
        u.plan = this.buildPlan(id, u, now, trip.zone, trip);
        u.elapsed = 0;
      } else {
        if (u.idleUntil == null) u.idleUntil = now + this.rng.float(0.5, this.warmIdleMax) * 60e3;
        if (now < u.idleUntil) return;
        u.idleUntil = null;
        u.plan = this.buildPlan(id, u, now, 'START', null);
        u.elapsed = 0;
      }
    }
    u.elapsed += simDt;
    const plan = u.plan;
    if (plan.aborted?.()) {
      u.plan = null;
      u.idleUntil = now + (this.rng.float(3, 12) * 60e3) / (this.settings.speed || 1);
      return;
    }
    while (plan.idx < plan.steps.length && plan.steps[plan.idx].t <= u.elapsed) {
      const s = plan.steps[plan.idx++];
      try {
        s.run(now);
      } catch (err) {
        console.warn('[autopilot]', id, err);
      }
    }
    if (plan.idx >= plan.steps.length) {
      u.plan = null;
      u.idleUntil = now + (this.rng.float(6, 35) * 60e3) / (this.settings.speed || 1);
    }
  }

  buildPlan(id, u, startNow, fromZone, trip) {
    const rng = this.rng;
    const p = u.probe;
    const op = this.operator;
    const has = Object.fromEntries(Object.entries(anomalyTable(this.settings)).map(([c, pr]) => [c, rng.chance(pr)]));
    const speed = this.settings.speed || 1;
    const route = routeById(rng.pick(u.def.routes || ['R01'])) || routeById('R01');
    const steps = [];
    let t = 0;
    const add = (dt, run) => {
      t += dt;
      steps.push({ t, run });
    };
    const S = (a, b) => rng.float(a, b) * 1000;
    const contents = Math.round(rng.float(600, 1400) / 50) * 50;
    let tripId = trip?.id ?? null;
    // Hanya trip yang masih berjalan: bila operator sudah menutupnya, langkah autopilot berhenti.
    const getTrip = () => {
      const t = tripId ? op.tripById(tripId) : null;
      return t && t.status === 'active' ? t : null;
    };
    let closing = false;
    const zoneOrder = ['START', 'VAULT', 'PREPARASI', 'TRANSIT', 'ATM'];
    const NEW_TRIP_ATM_MIN = 10 + 15 + route.transitMin + 8; // batas ATM trip baru: Preparasi 10, Transit +15, ATM +rute+8 menit
    const from = zoneOrder.indexOf(fromZone);

    let tripStartSim = 0; // waktu rencana saat trip baru dimulai
    if (from <= 0) {
      if (p.sealed || p.nvs?.sealed) {
        // Probe masih ter-seal dari trip sebelumnya yang ditutup di tengah jalan (ditutup operator, atau
        // otomatis saat dashboard dibuka lagi). Kaset dikosongkan dan di-tare dulu di luar trip, supaya
        // perubahan berat itu tidak terbaca sebagai C2 di trip baru. Jeda dalam waktu jam (sensor waktu nyata).
        add(0, (now) => {
          p.setLid(false);
          p.setTamper(false);
          p.nudge(now, 0.2); // membangunkan probe yang tidur agar perintah tare segera dijalankan
          op.command(id, 'tare', { auto: true });
        });
        add(5000 * speed, () => p.setLoad(CONTAINER_G));
        add((FW.stillMs + 4000) * speed, () => {});
      }
      tripStartSim = t;
      add(0, (now) => {
        p.setLid(false);
        p.setTamper(false);
        p.setLoad(CONTAINER_G);
        const prepDue = (10 * 60e3) / speed;
        const transitDue = prepDue + (15 * 60e3) / speed;
        const atmDue = (NEW_TRIP_ATM_MIN * 60e3) / speed;
        const tr = op.startTrip({
          deviceId: id,
          routeId: route.id,
          operator: rng.pick(OPERATORS),
          schedule: [
            { zone: 'PREPARASI', due: now + prepDue },
            { zone: 'TRANSIT', due: now + transitDue },
            { zone: 'ATM', due: now + atmDue },
          ],
          auto: true,
        });
        tripId = tr?.id ?? null;
        op.command(id, 'mode live', { auto: true });
      });
      add(S(25, 60), (now) => p.nudge(now, rng.float(0.15, 0.5)));
    }
    if (from <= 1) {
      add(S(60, 180), () => getTrip() && op.setZone(tripId, 'PREPARASI', { auto: true }));
    }
    if (from <= 2) {
      const sealed = !!trip?.sealedAt;
      if (!sealed) {
        add(S(20, 50), () => p.setLid(true));
        add(S(15, 30), () => op.command(id, 'tare', { auto: true }));
        add(S(20, 45), () => p.setLoad(CONTAINER_G + contents));
        add(S(40, 90), () => p.setLid(false));
        add(S(12, 30), () => getTrip() && op.seal(tripId, { auto: true }));
      }
      add(S(40, 100), () => getTrip() && op.setZone(tripId, 'TRANSIT', { auto: true }));
    }
    if (from <= 3) {
      // Transit
      const t0 = t;
      let D = route.transitMin * rng.float(0.8, 1.2) * 60e3;
      if (has.C3) {
        // Tahan di transit sampai melewati batas ATM + toleransi. Untuk trip baru, trip baru dibuat di
        // langkah pertama rencana, jadi batas ATM dihitung dari jadwal yang sama dengan langkah itu.
        const tr = getTrip();
        const atm = tr?.schedule.find((s) => s.zone === 'ATM');
        const tolSim = (tr?.toleranceMin ?? op.toleranceMin?.() ?? 5) * 60e3 * speed;
        const atmDueSim = atm ? (atm.due - startNow) * speed : tripStartSim + NEW_TRIP_ATM_MIN * 60e3;
        D = Math.max(D, atmDueSim + tolSim - t0 + rng.float(2, 8) * 60e3);
      }
      const at = (frac, run) => steps.push({ t: t0 + D * frac, run });
      // Jendela beku ditentukan lebih dulu agar goyangan biasa tidak jatuh sesaat sebelum beku aktif.
      // Sensor berjalan di waktu nyata, sedangkan rencana dipadatkan sesuai kecepatan; tanpa jeda ini
      // gerakan yang masih berlangsung (atau tertahan JEDA_EVENT_GERAK_MS) bisa terkirim saat beku dan
      // terhitung C4 walau trip itu tidak direncanakan beranomali (terlihat pada kecepatan 10× dan 20×).
      const freeze = has.C4 || rng.chance(0.5) ? { f0: rng.float(0.3, 0.55), len: (rng.float(2, 5) * 60e3) / D } : null;
      const quiet = (FW.motionGapMs + 3000) * speed; // dalam waktu rencana
      for (let f = rng.float(0.03, 0.1); f < 0.97; f += rng.float(40, 150) / (D / 1000)) {
        if (freeze && f < freeze.f0 && (freeze.f0 - f) * D < quiet) continue;
        at(f, (now) => {
          const tr = getTrip();
          if (tr && !tr.freeze) p.nudge(now, rng.float(0.12, 0.6));
        });
      }
      if (freeze) {
        const { f0, len } = freeze;
        at(f0, () => getTrip() && op.setFreeze(tripId, true, { auto: true }));
        if (has.C4) at(f0 + len * rng.float(0.3, 0.8), (now) => p.nudge(now, rng.float(0.2, 0.7)));
        at(f0 + len, () => getTrip() && op.setFreeze(tripId, false, { auto: true }));
      }
      if (has.C1) {
        const f = rng.float(0.2, 0.75);
        const viaLux = rng.chance(0.3);
        at(f, () => (viaLux ? p.setLightLeak(rng.float(30, 70)) : p.setLid(true)));
        if (rng.chance(0.6)) at(f + 60e3 / D, () => p.setLoad(Math.max(CONTAINER_G, p.world.load - Math.round(rng.float(40, 400) / 10) * 10)));
        at(f + rng.float(100, 180) * 1e3 / D, () => (viaLux ? p.setLightLeak(0) : p.setLid(false)));
      } else if (has.C2) {
        at(rng.float(0.2, 0.8), () => p.setLoad(p.world.load + (rng.chance(0.7) ? -1 : 1) * rng.int(35, 70)));
      }
      if (has.C5) {
        at(rng.float(0.1, 0.9), (now) => {
          // Puncak berjarak 0,5–0,9 dtk satu sama lain (kumulatif). Jarak acak per puncak dari waktu awal
          // bisa membuat dua puncak hampir menempel dan terbaca sebagai satu, sehingga SHOCK tidak terkirim.
          const n = Math.max(FW.shockN, 3);
          for (let i = 0, at2 = now; i < n; i++, at2 += rng.float(500, 900)) p.shock(now, at2);
        });
      }
      if (has.C7) {
        const f = rng.float(0.2, 0.8);
        at(f, () => p.setTamper(true));
        at(f + rng.float(40, 200) * 1e3 / D, () => p.setTamper(false));
      }
      if (has.C9) {
        const s = rng.pick(['lux', 'hx711', 'mpu6050']);
        const f = rng.float(0.1, 0.9);
        at(f, () => p.setFailing(s, true));
        // 2,5 dtk waktu jam (sensor dibaca tiap tick waktu nyata), supaya GAGAL_N tercapai di kecepatan berapa pun
        at(f + (Math.max(2500, (FW.failN + 2) * 250) * speed) / D, () => p.setFailing(s, false));
      }
      steps.sort((a, b) => a.t - b.t);
      t = t0 + D;
      add(0, () => getTrip() && op.setZone(tripId, 'ATM', { auto: true }));
    }
    // ATM dan penutupan trip
    if (has.C8) {
      add(S(10, 20), (now) => p.setWifi(false, now));
      // Wi-Fi mati cukup lama dalam waktu jam agar broker sempat mengirim Last Will (1,5 × keepalive)
      add(Math.max(S(85, 110), (FW.keepaliveS * 1500 + rng.float(10, 25) * 1000) * speed), (now) => p.setWifi(true, now));
      add(S(30, 60), () => getTrip() && ((closing = true), op.closeTrip(tripId, { auto: true })));
    } else {
      add(S(90, 220), () => getTrip() && ((closing = true), op.closeTrip(tripId, { auto: true })));
    }
    // Serah terima di ATM: kaset dibuka dan dikosongkan setelah trip ditutup (tidak dinilai)
    add(S(20, 60), () => p.setLid(true));
    add(S(30, 90), () => p.setLoad(CONTAINER_G));
    add(S(30, 80), () => p.setLid(false));
    add(S(5, 15), () => op.command(id, 'mode armed', { auto: true }));
    steps.sort((a, b) => a.t - b.t);
    // Trip ditutup/diambil alih operator sebelum langkah tutup milik rencana ini: rencana dibatalkan.
    return { steps, idx: 0, aborted: () => !!tripId && !closing && !getTrip() };
  }

  // ----------------------------------------------------------- skenario
  runScenarioKey(id, key) {
    const def = SCENARIOS[key];
    const u = this.units.get(id);
    if (!def || !u) return false;
    this.stopScenario(true);
    if (u.auto) {
      u.auto = false;
      u.plan = null;
    }
    const steps = def.build({ id, probe: u.probe, op: this.operator, sim: this });
    this.scenario = { key, id, title: def.title, steps, idx: 0, nextAt: this.clock.now() + 400, caption: 'Menyiapkan…', done: false, gate: false };
    this.onNotice(`Skenario ${def.title} dimulai`);
    return true;
  }

  /**
   * Skenario dari JSON (sudah diperiksa parseScenario). Jeda di file dipakai apa adanya: tempo dan langkah
   * manual di pengaturan tidak berlaku; langkah dengan tunggu_tombol menunggu nextStep().
   */
  runJsonScenario(scn) {
    const u = this.units.get(scn.probe);
    if (!u) return { ok: false, reason: `Probe ${scn.probe} tidak ada di armada` };
    this.stopScenario(true);
    if (u.auto) {
      u.auto = false;
      u.plan = null;
    }
    const notify = (text) => this.onNotice(text, { tone: 'warning', important: true });
    const steps = buildJsonSteps(scn, { id: scn.probe, probe: u.probe, op: this.operator, sim: this, notify });
    this.scenario = { key: 'json', id: scn.probe, title: scn.nama, steps, idx: 0, nextAt: this.clock.now() + 200, caption: 'Menyiapkan…', done: false, gate: false, json: true };
    this.onNotice(`Skenario ${scn.nama} dimulai`);
    return { ok: true };
  }

  runScenario(now) {
    const sc = this.scenario;
    if (!sc || sc.done) return;
    if (!sc.json && sc.gate && !this.settings.scenarioManual) sc.gate = false; // langkah manual dimatikan di tengah skenario
    if (sc.gate) return; // menunggu tombol Lanjut
    if (now < sc.nextAt) return;
    const s = sc.steps[sc.idx];
    if (!s) {
      sc.done = true;
      const result = sc.steps.at(-1)?.result;
      sc.caption = (typeof result === 'function' ? result() : result) || 'Selesai';
      this.onNotice(`Skenario ${sc.title} selesai`);
      return;
    }
    if (s.waitFor && !s.waitFor(now)) {
      if (!s.waitStart) s.waitStart = now;
      if (now - s.waitStart < (s.timeout ?? 60000)) return;
    }
    try {
      s.run?.(now);
    } catch (err) {
      console.warn('[skenario]', err);
    }
    sc.caption = s.caption;
    sc.idx += 1;
    // Tempo memperpanjang jeda (1×, 2×, 4×). Jeda bawaan sudah memberi waktu sensor stabil, jadi
    // tempo tidak pernah dipercepat. Langkah manual menunggu tombol Lanjut, lalu tetap menunggu jeda itu.
    // Skenario JSON: jeda dari file tanpa tempo; gerbang per langkah (tunggu_tombol atau "manual": true).
    sc.nextAt = now + (s.after ?? 2600) * (sc.json ? 1 : this.settings.scenarioTempo || 1);
    sc.gate = sc.json ? !!sc.steps[sc.idx]?.gate : !!this.settings.scenarioManual && sc.idx < sc.steps.length;
  }

  /** Langkah manual: izinkan langkah berikutnya (berjalan setelah jeda langkah sebelumnya habis). */
  nextStep() {
    const sc = this.scenario;
    if (!sc || sc.done || !sc.gate) return false;
    sc.gate = false;
    return true;
  }

  stopScenario(silent = false) {
    if (this.scenario && !silent && !this.scenario.done) this.onNotice('Skenario dihentikan');
    this.scenario = null;
  }
}
