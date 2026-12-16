// Probe virtual: meniru perilaku firmware wokwi/sketch.ino (sim-v1.0) sedekat mungkin,
// lalu mengeluarkan pesan MQTT dengan topik dan format JSON yang sama persis dengan firmware.
// Edisi simulasi: ambang dibaca dari FIRMWARE (reaktif, bisa diubah di Pengaturan > Ambang probe) setiap
// kali dipakai, dan tiap probe punya parameter lingkungan sendiri (params, kalibrasi, noise, sinyal, baterai).
import { FIRMWARE as FW } from '../domain/constants.js';

const SENSOR_IDS = ['mpu6050', 'hx711', 'lux'];
const keepaliveTimeoutMs = () => FW.keepaliveS * 1.5 * 1000; // broker memutus setelah 1,5× keepalive

// Parameter fisik per probe yang bisa diatur di panel Simulator > Parameter. Nilai bawaan sama dengan
// perilaku dashboard utama (tombol bocor cahaya 45 lx, goyang 0,35 g, guncang 3 puncak sekitar 1,95–2,3 g).
export const PROBE_PARAMS = {
  leakLx: { def: 45, min: 5, max: 300, step: 5 },
  nudgeG: { def: 0.35, min: 0.05, max: 1.5, step: 0.05 },
  shockPeakG: { def: 2.1, min: 1.2, max: 7.5, step: 0.1 },
  shockCount: { def: 3, min: 1, max: 8, step: 1 },
  roomLux: { def: 260, min: 0, max: 2000, step: 10 },
  noiseSd: { def: 0.9, min: 0, max: 20, step: 0.1 },
  rssiBase: { def: -60, min: -95, max: -30, step: 1 },
  bat: { def: 4050, min: 3300, max: 4200, step: 10 },
};
const clampParam = (key, v) => {
  const p = PROBE_PARAMS[key];
  if (!p || typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.min(p.max, Math.max(p.min, v));
};

const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

export class VirtualProbe {
  constructor(def, { now, rng, root = 'pc' }) {
    this.def = def;
    this.baseDef = { noiseSd: def.noiseSd, rssiBase: def.rssiBase, hasBattery: !!def.hasBattery, batStart: def.batStart, roomLux: def.roomLux };
    this.id = def.id;
    this.rng = rng;
    this.root = root;
    this.out = [];
    // Data di NVS (bertahan saat reboot/daya putus)
    this.nvs = {
      seq: def.eventSeqStart ?? 0,
      cal: def.cal ?? 0.42,
      calibrated: true, // false = seperti firmware alat fisik yang baru di-flash (faktor kalibrasi 0)
      tareG: 0,
      sealed: false,
      base: 0,
      noise: 0,
      mode: def.mode ?? 'live',
    };
    this.params = { leakLx: PROBE_PARAMS.leakLx.def, nudgeG: PROBE_PARAMS.nudgeG.def, shockPeakG: PROBE_PARAMS.shockPeakG.def, shockCount: PROBE_PARAMS.shockCount.def };
    // Dunia fisik di sekitar probe
    this.world = {
      reedOpen: false,
      lightLeak: 0,
      roomLux: def.roomLux ?? 260,
      load: def.initialLoad ?? 0,
      tamperOpen: false,
      powered: true,
      wifi: true,
      pert: { x: 0, y: 0, z: 0 },
      pertTarget: { x: 0, y: 0, z: 0 },
      pertUntil: 0,
      impulses: [],
    };
    this.failing = { mpu6050: false, hx711: false, lux: false };
    this.bat = def.hasBattery ? def.batStart ?? 4050 : 0;
    this.rssi = def.rssiBase ?? -60;
    this.sessionUp = false;
    this.lastPacketAt = now;
    this.lwtAt = null;
    this.queue = []; // antrean event (RTC, 32)
    this.pendingCmds = []; // perintah QoS 1 yang ditahan broker (sesi persisten)
    this.dropped = 0;
    this.lastTelAt = 0;
    this.telSeq = 0;
    this.boot(now, 'power');
  }

  // ------------------------------------------------------------------ boot
  boot(now, cause) {
    if (cause !== 'wake') this.bootAt = now; // uptime disimpan di RTC: lanjut setelah deep sleep
    this.mode = this.nvs.mode;
    this.sealed = this.nvs.sealed;
    this.baseline = this.nvs.base;
    this.noise = this.nvs.noise;
    if (cause !== 'wake') {
      this.telSeq = 0; // RTC hilang saat reset atau daya putus
      this.queue = [];
      this.lidOpen = false;
      this.reedStable = false;
      this.tamperStable = false;
      this.lux = 2;
      this.luxHigh = false;
      this.gf = { x: 0, y: 0, z: 1 };
      this.amag = 1;
      this.acc = { x: 0, y: 0, z: 1 };
      this.hxBuf = [];
      this.grams = this.world.load;
      this.stableRef = NaN;
      this.stableSince = now;
      this.c2Active = false;
      this.lastMotionAt = -1e12;
      this.lastMotionEvtAt = -1e12;
      this.everMoved = false;
      this.shockReady = true;
      this.shockTimes = [];
      this.shockPeak = 0;
      this.failCount = { mpu6050: 0, hx711: 0, lux: 0 };
      this.failReported = { mpu6050: false, hx711: false, lux: false };
    }
    this.awake = true;
    this.wokeAt = now;
    this.heartbeatSent = false;
    this.connectAt = now + 1600 + this.rng.float(0, 1400); // Wi-Fi + MQTT handshake
    this.sessionUp = false;
    this.clientId = `pc-${this.id}-${Math.floor(this.rng.float(0, 0xffff)).toString(16).padStart(4, '0')}`;
    this.nextTimerWakeAt = null;
  }

  upS(now) {
    return Math.max(0, Math.floor((now - this.bootAt) / 1000));
  }

  topic(kind) {
    return `${this.root}/${this.id}/${kind}`;
  }

  publish(kind, payload, { retain = false, qos = 0 } = {}, now) {
    this.out.push({ topic: this.topic(kind), payload, retain, qos });
    this.lastPacketAt = now;
  }

  // -------------------------------------------------- manipulasi fisik/sim
  setLid(open) {
    this.world.reedOpen = open;
  }
  setLightLeak(lx) {
    this.world.lightLeak = Math.max(0, lx);
  }
  setLoad(g) {
    this.world.load = Math.max(0, g);
  }
  setTamper(open) {
    this.world.tamperOpen = open;
  }
  setPower(on, now) {
    if (on === this.world.powered) return;
    this.world.powered = on;
    if (!on) {
      if (this.sessionUp) this.lwtAt = this.lastPacketAt + keepaliveTimeoutMs();
      this.sessionUp = false;
      this.awake = false;
    } else {
      this.boot(now, 'power');
    }
  }
  setWifi(on, now) {
    if (on === this.world.wifi) return;
    this.world.wifi = on;
    if (!on && this.sessionUp) {
      this.sessionUp = false;
      this.lwtAt = this.lastPacketAt + keepaliveTimeoutMs();
    }
    if (on) this.connectAt = Math.max(this.connectAt || 0, now + 1500 + this.rng.float(0, 1000));
  }
  /** Meniru mengetik di Serial Monitor: membangunkan probe yang tidur. */
  wakeBySerial(now) {
    this.wakeTrigger('serial', now);
  }
  setFailing(sensor, on) {
    if (SENSOR_IDS.includes(sensor)) this.failing[sensor] = on;
  }
  /** Gerakan halus (diangkat/dibawa): deviasi `level` g selama `ms`. */
  nudge(now, level = 0.35, ms = 1600) {
    const a = this.rng.float(0, Math.PI * 2);
    this.world.pertTarget = { x: Math.cos(a) * level, y: Math.sin(a) * level * 0.6, z: level * 0.3 };
    this.world.pertUntil = now + ms;
    this.wakeTrigger('int', now);
  }
  /** Satu puncak guncangan: |a| sekitar params.shockPeakG −0,15/+0,2 g (bawaan 2,1 g → 1,95–2,3 g). */
  shock(now, at = now) {
    const base = this.params.shockPeakG - 1;
    this.world.impulses.push({ at, until: at + 260, z: base + this.rng.float(-0.15, 0.2) });
    this.wakeTrigger('int', at);
  }

  /** Mengubah parameter lingkungan/probe (panel Simulator > Parameter). Mengembalikan nilai yang dipakai. */
  setParam(key, value) {
    if (key === 'hasBattery') {
      this.def.hasBattery = !!value;
      if (this.def.hasBattery && !(this.bat > 0)) this.bat = this.def.batStart ?? PROBE_PARAMS.bat.def;
      return this.def.hasBattery;
    }
    const v = clampParam(key, value);
    if (v === null) return null;
    if (key === 'roomLux') this.world.roomLux = v;
    else if (key === 'noiseSd') this.def.noiseSd = v;
    else if (key === 'rssiBase') this.def.rssiBase = v;
    else if (key === 'bat') {
      if (!this.def.hasBattery) return null;
      this.bat = v;
    } else if (key === 'shockCount') this.params.shockCount = Math.round(v);
    else this.params[key] = v;
    return v;
  }

  /** Semua parameter kembali ke nilai awal probe ini (definisi armada contoh dan bawaan PROBE_PARAMS). */
  resetParams() {
    const b = this.baseDef;
    for (const k of ['leakLx', 'nudgeG', 'shockPeakG', 'shockCount']) this.params[k] = PROBE_PARAMS[k].def;
    this.world.roomLux = b.roomLux ?? PROBE_PARAMS.roomLux.def;
    this.def.noiseSd = b.noiseSd;
    this.def.rssiBase = b.rssiBase;
    this.def.hasBattery = b.hasBattery;
    this.bat = b.hasBattery ? b.batStart ?? PROBE_PARAMS.bat.def : 0;
    if (this.nvs.calibrated === false) this.setCalibrated(true);
    return this.paramValues();
  }

  /** Nilai parameter saat ini (untuk panel). */
  paramValues() {
    return {
      ...this.params,
      roomLux: this.world.roomLux,
      noiseSd: this.def.noiseSd ?? PROBE_PARAMS.noiseSd.def,
      rssiBase: this.def.rssiBase ?? PROBE_PARAMS.rssiBase.def,
      hasBattery: !!this.def.hasBattery,
      bat: Math.round(this.bat),
      calibrated: this.nvs.calibrated !== false,
    };
  }

  /**
   * Kalibrasi timbangan. false meniru firmware alat fisik (hw-v1.0) yang baru di-flash: telemetri
   * "g": null dan "cal": 0, Seal ditolak, C2 tidak dinilai. true meniru perintah Serial "cal <gram>":
   * faktor tersimpan di NVS dan seal lama dihapus, sama seperti firmware.
   */
  setCalibrated(on) {
    this.nvs.calibrated = !!on;
    this.sealed = false;
    this.c2Active = false;
    this.hxBuf = [];
    Object.assign(this.nvs, { sealed: false });
    return this.nvs.calibrated;
  }

  // ---------------------------------------------------------- perintah MQTT
  command(cmd, now) {
    const c = String(cmd).trim().toLowerCase();
    if (!this.sessionUp) {
      // Sesi MQTT persisten: broker menahan perintah QoS 1 sampai probe tersambung lagi
      this.pendingCmds.push(c);
      return { ok: true, queued: true };
    }
    return this.execCommand(c, now);
  }

  execCommand(c, now) {
    if (c === 'tare') {
      if (this.failing.hx711) return { ok: false, reason: 'HX711 tidak merespons' };
      const samples = Array.from({ length: 16 }, () => this.readGrams(true));
      this.nvs.tareG += samples.reduce((s, v) => s + v, 0) / samples.length;
      this.hxBuf = [];
      this.sealed = false;
      this.nvs.sealed = false;
      this.c2Active = false;
      return { ok: true };
    }
    if (c === 'seal') {
      if (this.lidOpen) return { ok: false, reason: 'Tutup harus tertutup sebelum seal' };
      if (this.nvs.calibrated === false) return { ok: false, reason: 'timbangan belum dikalibrasi: tare lalu cal <gram>' };
      if (this.failing.hx711) return { ok: false, reason: 'HX711 tidak merespons' };
      const samples = Array.from({ length: 16 }, () => this.readGrams(true));
      const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
      const sd = Math.sqrt(samples.reduce((s, v) => s + (v - mean) ** 2, 0) / samples.length);
      this.baseline = mean;
      this.noise = sd;
      this.sealed = true;
      this.c2Active = false;
      Object.assign(this.nvs, { base: mean, noise: sd, sealed: true });
      return { ok: true };
    }
    if (c === 'mode live' || c === 'mode armed') {
      this.mode = c.endsWith('live') ? 'live' : 'armed';
      this.nvs.mode = this.mode;
      this.wokeAt = now;
      return { ok: true };
    }
    if (c === 'reboot') {
      // ESP.restart(): koneksi lama tidak ditutup rapi, Last Will sesi lama terkirim setelah keepalive habis
      if (this.sessionUp) this.lwtAt = this.lastPacketAt + keepaliveTimeoutMs();
      this.boot(now, 'reboot');
      return { ok: true };
    }
    return { ok: false, reason: 'Perintah tidak dikenal' };
  }

  // ------------------------------------------------------------- sensor
  readGrams(raw = false) {
    const noiseSd = this.def.noiseSd ?? 0.9;
    const res = this.def.resolution ?? 0.1;
    let g = this.world.load - this.nvs.tareG + this.rng.gauss(0, noiseSd);
    g = Math.round(g / res) * res;
    return raw ? g : g;
  }

  sampleSensors(now, dt) {
    const w = this.world;
    // Cahaya: di dalam kaset tertutup sekitar 1,5–3 lx; terbuka mengikuti cahaya ruangan
    if (!this.failing.lux) {
      const target = w.reedOpen ? w.roomLux : 2 + w.lightLeak;
      const k = Math.min(1, dt / 350);
      this.lux = this.lux + (target - this.lux) * k + this.rng.gauss(0, w.reedOpen ? 3 : 0.12);
      this.lux = Math.max(0, this.lux);
      this.failCount.lux = 0;
      if (this.failReported.lux) this.failReported.lux = false;
    } else this.sensorFail('lux', now);

    // Akselerasi: gravitasi + gangguan + impuls guncangan
    if (!this.failing.mpu6050) {
      const p = w.pert;
      const t = now < w.pertUntil ? w.pertTarget : { x: 0, y: 0, z: 0 };
      const k = Math.min(1, dt / 220);
      p.x += (t.x - p.x) * k;
      p.y += (t.y - p.y) * k;
      p.z += (t.z - p.z) * k;
      let iz = 0;
      w.impulses = w.impulses.filter((im) => now < im.until);
      for (const im of w.impulses) if (now >= im.at) iz += im.z;
      const jitter = now < w.pertUntil ? 0.06 : 0.004;
      const x = p.x + this.rng.gauss(0, jitter);
      const y = p.y + this.rng.gauss(0, jitter);
      const z = 1 + p.z + iz + this.rng.gauss(0, jitter);
      this.acc = { x, y, z };
      this.amag = Math.sqrt(x * x + y * y + z * z);
      const dx = x - this.gf.x;
      const dy = y - this.gf.y;
      const dz = z - this.gf.z;
      this.gf.x += 0.05 * dx;
      this.gf.y += 0.05 * dy;
      this.gf.z += 0.05 * dz;
      this.dev = Math.sqrt(dx * dx + dy * dy + dz * dz);
      this.failCount.mpu6050 = 0;
      this.failReported.mpu6050 = false;
    } else {
      this.dev = -1;
      this.sensorFail('mpu6050', now);
    }

    // Berat: rata-rata bergerak 8 sampel seperti firmware
    if (!this.failing.hx711) {
      this.hxBuf.push(this.readGrams());
      if (this.hxBuf.length > 8) this.hxBuf.shift();
      this.grams = this.hxBuf.reduce((s, v) => s + v, 0) / this.hxBuf.length;
      this.failCount.hx711 = 0;
      this.failReported.hx711 = false;
    } else {
      this.sensorFail('hx711', now);
    }

    // Baterai: turun perlahan, lebih cepat di mode Live
    if (this.def.hasBattery) {
      const drain = (this.mode === 'live' ? 0.6 : 0.08) / 60000; // mV per ms
      this.bat = Math.max(3300, this.bat - drain * dt);
    }
    // RSSI: jalan acak di sekitar nilai dasar
    const base = this.def.rssiBase ?? -60;
    this.rssi += this.rng.gauss(0, 0.35) + (base - this.rssi) * 0.02;
  }

  sensorFail(sensor, now) {
    this.failCount[sensor] = Math.min(255, (this.failCount[sensor] || 0) + 1);
    if (this.failCount[sensor] >= FW.failN && !this.failReported[sensor]) {
      this.failReported[sensor] = true;
      this.pushEvent(now, 'SENSOR_FAIL', this.failCount[sensor], { sensor });
    }
  }

  // ---------------------------------------------------------------- event
  pushEvent(now, type, value, extra = {}) {
    this.nvs.seq += 1;
    const e = { seq: this.nvs.seq, type, value, ...extra, up: this.upS(now) };
    if (this.queue.length >= FW.eventQueue) {
      this.queue.shift();
      this.dropped += 1;
    }
    this.queue.push(e);
  }

  eventJson(e) {
    let s = `{"seq":${e.seq},"type":"${e.type}","value":${e.value}`;
    switch (e.type) {
      case 'LID_OPEN':
      case 'LID_CLOSE':
        s += `,"reed":${e.reed},"lux":${e.lux},"src":"${e.src}"`;
        break;
      case 'WEIGHT_DELTA':
        s += `,"g":${e.g},"base":${e.base}`;
        break;
      case 'MOTION':
        s += `,"int":${e.int}`;
        break;
      case 'SHOCK':
        s += `,"peak_mg":${e.peak_mg}`;
        break;
      case 'SENSOR_FAIL':
        s += `,"sensor":"${e.sensor}"`;
        break;
      default:
        break;
    }
    return s + `,"up":${e.up}}`;
  }

  // --------------------------------------------------------------- aturan
  evalEdges(now) {
    const reed = this.world.reedOpen;
    this.reedStable = reed;
    const wantHigh = this.luxHigh ? this.lux > FW.luxOpen - FW.luxHyst : this.lux > FW.luxOpen;
    this.luxHigh = wantHigh;
    const open = this.reedStable || this.luxHigh;
    if (open !== this.lidOpen) {
      this.lidOpen = open;
      this.pushEvent(now, open ? 'LID_OPEN' : 'LID_CLOSE', open ? 1 : 0, {
        reed: this.reedStable ? 1 : 0,
        lux: Math.round(this.lux),
        src: open && !this.reedStable ? 'lux' : 'reed',
      });
    }
    if (this.world.tamperOpen !== this.tamperStable) {
      this.tamperStable = this.world.tamperOpen;
      this.pushEvent(now, 'TAMPER', this.tamperStable ? 1 : 0);
    }
  }

  evalMotion(now) {
    if (this.dev < 0) return;
    if (this.dev > FW.motionG) {
      this.lastMotionAt = now;
      if (!this.everMoved || now - this.lastMotionEvtAt >= FW.motionGapMs) {
        this.everMoved = true;
        this.lastMotionEvtAt = now;
        this.pushEvent(now, 'MOTION', Math.round(this.dev * 1000), { int: this.dev > 0.25 ? 1 : 0 });
      }
    }
    if (this.shockReady && this.amag >= FW.shockG) {
      this.shockReady = false;
      if (this.shockTimes.length < FW.shockN) this.shockTimes.push(now);
    } else if (!this.shockReady && this.amag < FW.shockRearmG) {
      this.shockReady = true;
    }
    if (!this.shockReady && this.amag > this.shockPeak) this.shockPeak = this.amag;
    while (this.shockTimes.length && now - this.shockTimes[0] > FW.shockWindowMs) {
      this.shockTimes.shift();
      if (!this.shockTimes.length && this.shockReady) this.shockPeak = 0;
    }
    if (this.shockTimes.length >= FW.shockN && this.shockReady) {
      this.pushEvent(now, 'SHOCK', this.shockTimes.length, { peak_mg: Math.round(this.shockPeak * 1000) });
      this.shockTimes = [];
      this.shockPeak = 0;
    }
  }

  evalWeight(now) {
    if (this.failing.hx711 || !Number.isFinite(this.grams) || this.nvs.calibrated === false) return;
    const band = Math.max(2 * this.noise, 1.5 / Math.abs(this.nvs.cal || 0.42));
    if (!Number.isFinite(this.stableRef) || Math.abs(this.grams - this.stableRef) > band) {
      this.stableRef = this.grams;
      this.stableSince = now;
    }
    if (!this.sealed) return;
    const still = now - this.lastMotionAt >= FW.stillMs && now - this.stableSince >= FW.stillMs;
    const thr = Math.max(FW.c2Pct * Math.abs(this.baseline), FW.c2NoiseFactor * this.noise, FW.c2MinG);
    const delta = this.grams - this.baseline;
    if (!this.c2Active && still && Math.abs(delta) >= thr) {
      this.c2Active = true;
      this.pushEvent(now, 'WEIGHT_DELTA', Math.round(delta), {
        g: Math.round(this.grams),
        base: Math.round(this.baseline),
      });
    } else if (this.c2Active && still && Math.abs(delta) < 0.5 * thr) {
      this.c2Active = false;
    }
  }

  telemetryJson(now) {
    this.telSeq += 1;
    const cal = this.nvs.calibrated === false ? 0 : 1;
    const g = (this.failing.hx711 && this.failReported.hx711) || !cal ? 'null' : r1(this.grams).toFixed(1);
    const bat = this.def.hasBattery ? Math.round(this.bat) : 0;
    return (
      `{"seq":${this.telSeq},"lux":${r1(this.lux).toFixed(1)},"g":${g},` +
      `"ax":${r3(this.acc.x).toFixed(3)},"ay":${r3(this.acc.y).toFixed(3)},"az":${r3(this.acc.z).toFixed(3)},` +
      `"lid":${this.lidOpen ? 1 : 0},"reed":${this.reedStable ? 1 : 0},"tamper":${this.tamperStable ? 1 : 0},` +
      `"bat":${bat},"rssi":${this.world.wifi ? Math.round(this.rssi) : 0},"up":${this.upS(now)},` +
      `"mode":"${this.mode}","sealed":${this.sealed ? 1 : 0},"cal":${cal}}`
    );
  }

  // ------------------------------------------------------- mode Armed/tidur
  wakeTrigger(source, now) {
    if (!this.world.powered || this.awake) return;
    this.boot(now, 'wake');
    this.wakeCause = source;
  }

  goSleep(now) {
    if (this.sessionUp) {
      this.publish('status', 'sleeping', { retain: true, qos: 1 }, now);
      this.sessionUp = false; // DISCONNECT bersih: Last Will tidak terkirim
    }
    this.awake = false;
    this.sleptAt = now;
    this.nextTimerWakeAt = now + FW.heartbeatS * 1000;
  }

  // ----------------------------------------------------------------- tick
  tick(now, dt) {
    this.out = [];
    const w = this.world;

    // Last Will dikirim broker bila sesi putus tidak normal
    if (this.lwtAt && now >= this.lwtAt) {
      this.lwtAt = null;
      this.out.push({ topic: this.topic('status'), payload: 'offline', retain: true, qos: 1, fromBroker: true });
    }
    if (!w.powered) return this.out;

    if (!this.awake) {
      // ext1 ANY_HIGH: reed, tamper, INT MPU6050 (pin yang sudah HIGH tidak dipakai lagi)
      if (w.reedOpen && !this.reedStable) this.wakeTrigger('reed', now);
      else if (w.tamperOpen && !this.tamperStable) this.wakeTrigger('tamper', now);
      else if (this.nextTimerWakeAt && now >= this.nextTimerWakeAt) this.wakeTrigger('timer', now);
      if (!this.awake) return this.out;
    }

    this.sampleSensors(now, dt);
    this.evalEdges(now);
    this.evalMotion(now);
    this.evalWeight(now);

    // Koneksi Wi-Fi + MQTT
    if (!this.sessionUp && w.wifi && now >= this.connectAt) {
      this.sessionUp = true;
      this.publish('status', 'online', { retain: true, qos: 1 }, now);
      const held = this.pendingCmds.splice(0);
      for (const c of held) this.execCommand(c, now);
    }

    if (this.sessionUp) {
      // Event QoS 1 dari antrean (dikirim berurutan; PUBACK diasumsikan diterima)
      let budget = 3;
      while (this.queue.length && budget-- > 0) {
        const e = this.queue.shift();
        this.publish('event', this.eventJson(e), { qos: 1 }, now);
      }
      if (this.mode === 'live' && now - this.lastTelAt >= FW.telemetryMs) {
        this.lastTelAt = now;
        this.publish('telemetry', this.telemetryJson(now), {}, now);
      }
      if (this.mode === 'armed' && !this.heartbeatSent && now - this.wokeAt > 1500) {
        this.heartbeatSent = true;
        this.publish('telemetry', this.telemetryJson(now), {}, now);
      }
    }

    if (this.mode === 'armed') {
      const awakeFor = now - this.wokeAt;
      const done = this.queue.length === 0 && this.heartbeatSent && awakeFor > 3000;
      if (done || awakeFor > 20000) this.goSleep(now);
    }
    return this.out;
  }

  /** Keadaan fisik + NVS untuk disimpan bersama data dashboard. */
  exportState() {
    const w = this.world;
    return {
      world: {
        reedOpen: w.reedOpen,
        lightLeak: w.lightLeak,
        roomLux: w.roomLux,
        load: w.load,
        tamperOpen: w.tamperOpen,
        powered: w.powered,
        wifi: w.wifi,
      },
      failing: { ...this.failing },
      nvs: { ...this.nvs },
      bat: this.bat,
      params: { ...this.params },
      def: { noiseSd: this.def.noiseSd, rssiBase: this.def.rssiBase, hasBattery: !!this.def.hasBattery },
    };
  }

  /**
   * Melanjutkan keadaan setelah halaman dimuat ulang (bukan reboot probe), agar probe
   * virtual tidak memicu event palsu. `st` dari exportState(), `t` telemetri terakhir.
   */
  importState(st, t, now) {
    if (st) {
      Object.assign(this.world, st.world || {});
      Object.assign(this.failing, st.failing || {});
      Object.assign(this.nvs, st.nvs || {});
      Object.assign(this.params, st.params || {});
      if (st.def) for (const k of ['noiseSd', 'rssiBase', 'hasBattery']) if (st.def[k] !== undefined) this.def[k] = st.def[k];
      if (st.bat) this.bat = st.bat;
    } else if (t) {
      const g0 = Number.isFinite(t.g) ? t.g : 0;
      this.world.load = g0 + this.nvs.tareG;
      this.world.reedOpen = !!t.reed;
      this.world.lightLeak = t.lid && !t.reed ? 40 : 0;
      this.world.tamperOpen = !!t.tamper;
      this.nvs.mode = t.mode === 'armed' ? 'armed' : 'live';
      this.nvs.sealed = !!t.sealed;
      this.nvs.base = g0;
      this.nvs.noise = this.def.noiseSd ?? 0.9;
    }
    this.mode = this.nvs.mode;
    this.sealed = this.nvs.sealed;
    this.baseline = this.nvs.base;
    this.noise = this.nvs.noise;
    const g = this.world.load - this.nvs.tareG;
    this.hxBuf = Array(8).fill(g);
    this.grams = g;
    this.reedStable = this.world.reedOpen;
    this.tamperStable = this.world.tamperOpen;
    this.lux = this.world.reedOpen ? this.world.roomLux : 2 + this.world.lightLeak;
    this.luxHigh = this.lux > FW.luxOpen;
    this.lidOpen = this.reedStable || this.luxHigh;
    if (t && Number.isFinite(t.up)) this.bootAt = now - t.up * 1000;
    if (t && Number.isFinite(t.seq)) this.telSeq = t.seq;
    if (!this.world.powered) {
      this.awake = false;
      this.sessionUp = false;
    }
  }

  /** Ringkasan keadaan fisik untuk panel simulator. */
  snapshot() {
    return {
      powered: this.world.powered,
      wifi: this.world.wifi,
      awake: this.awake,
      sessionUp: this.sessionUp,
      mode: this.mode,
      reedOpen: this.world.reedOpen,
      lightLeak: this.world.lightLeak,
      load: this.world.load,
      tamperOpen: this.world.tamperOpen,
      failing: { ...this.failing },
      queue: this.queue.length,
      dropped: this.dropped,
      sealed: this.sealed,
      lidOpen: this.lidOpen,
      lwtPending: !!this.lwtAt,
      lwtAt: this.lwtAt,
      nextTimerWakeAt: this.nextTimerWakeAt,
      params: this.paramValues(),
    };
  }
}
