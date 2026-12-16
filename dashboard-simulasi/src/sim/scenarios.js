// Skenario demo, diturunkan dari wokwi/PANDUAN.md dan Proposal Revisi 2 (3.3.1–3.3.3).
// Setiap langkah memakai aksi yang sama dengan operator/probe sungguhan.
// Edisi simulasi: bobot di keterangan langkah, waktu tunggu Last Will, dan teks hasil mengikuti
// aturan skor dan ambang yang sedang dipakai. Bila hasilnya berbeda dari acuan (nilai bawaan),
// teks hasil menyebut acuannya.
import { FIRMWARE as FW, TIERS } from '../domain/constants.js';
import { sortedCodes } from '../domain/rules.js';

const weightOf = (ctx, code) => ctx.op.weight?.(code) ?? '?';
const lwtS = () => Math.round(FW.keepaliveS * 1.5); // broker memutus setelah 1,5 × keepalive

/** Teks hasil dari trip yang sebenarnya; bila berbeda dari acuan nilai bawaan, acuannya ikut disebut. */
function outcome(ctx, ref, expected) {
  return () => {
    const t = ref.trip ? ctx.op.tripById(ref.trip) : null;
    const hint = expected.hint ? ` ${expected.hint}` : '';
    if (!t) return `Hasil acuan: ${expected.text}.${hint}`;
    const codes = sortedCodes(t.codes);
    const sum = codes.length ? ` · ${codes.join(' + ')} = ${t.rawScore}${t.rawScore > 100 ? ', dibatasi 100' : ''}` : '';
    const same = t.score === expected.score && codes.join() === expected.codes.join();
    const head = `Hasil: skor ${t.score} · ${TIERS[t.tier]?.label ?? t.tier}${sum}`;
    if (same) return `${head}${expected.tag ? ` (${expected.tag})` : ''}${hint ? `.${hint}` : ''}`;
    return `${head}. Berbeda dari acuan dengan nilai bawaan (${expected.text}): cek ambang probe virtual, aturan skor, atau parameter probe.${hint}`;
  };
}

function freshTrip({ id, probe, op }) {
  return (now) => {
    const cur = op.activeTrip(id);
    if (cur) op.closeTrip(cur.id, { note: 'ditutup untuk memulai skenario', auto: true });
    probe.setPower(true, now);
    probe.setWifi(true, now);
    probe.setTamper(false);
    probe.setLid(false);
    probe.setLightLeak(0);
    for (const s of ['mpu6050', 'hx711', 'lux']) probe.setFailing(s, false);
    probe.setLoad(150);
    op.command(id, 'tare', { auto: true }); // nol-kan wadah kosong; tare juga menghapus seal lama
    op.command(id, 'mode live', { auto: true });
    const t = op.startTrip({
      deviceId: id,
      routeId: 'R00',
      schedule: [
        { zone: 'PREPARASI', due: now + 15 * 60e3 },
        { zone: 'TRANSIT', due: now + 30 * 60e3 },
        { zone: 'ATM', due: now + 120 * 60e3 },
      ],
      auto: true,
    });
    return t?.id ?? null;
  };
}

function prepAndSeal(ctx, ref) {
  const { id, probe, op } = ctx;
  return [
    { caption: 'Zona → Preparasi', run: () => op.setZone(ref.trip, 'PREPARASI', { auto: true }) },
    { caption: 'Tutup kaset dibuka (diizinkan di Preparasi)', run: () => probe.setLid(true) },
    { caption: 'Tare dengan wadah kosong', run: () => op.command(id, 'tare', { auto: true }) },
    { caption: 'Isi kaset 1.000 g', run: () => probe.setLoad(1150), after: 3200 },
    { caption: 'Tutup kaset ditutup', run: () => probe.setLid(false) },
    { caption: 'Seal: probe mengambil baseline berat', run: () => op.seal(ref.trip, { auto: true }), after: 3600 },
    { caption: 'Zona → Transit', run: () => op.setZone(ref.trip, 'TRANSIT', { auto: true }) },
  ];
}

export const SCENARIOS = {
  A: {
    title: 'A · Trip normal',
    description: 'Alur trip lengkap tanpa pelanggaran. Hasil acuan dengan nilai bawaan: skor 0, Rendah (uji T10).',
    build(ctx) {
      const ref = { trip: null };
      const start = freshTrip(ctx);
      return [
        { caption: 'Trip baru dimulai di Vault', run: (now) => (ref.trip = start(now)), after: 2400 },
        ...prepAndSeal(ctx, ref),
        { caption: 'Kaset diangkat dan dibawa (jendela beku nonaktif)', run: (now) => ctx.probe.nudge(now, 0.3), after: 3200 },
        { caption: 'Zona → ATM', run: () => ctx.op.setZone(ref.trip, 'ATM', { auto: true }), after: 3000 },
        {
          caption: 'Trip ditutup',
          run: () => ctx.op.closeTrip(ref.trip, { auto: true }),
          result: outcome(ctx, ref, { score: 0, codes: [], text: 'skor 0 · Rendah', tag: 'uji T10' }),
        },
      ];
    },
  },
  B: {
    title: 'B · Trip mencurigakan',
    description: 'Tutup dibuka di Transit, isi berkurang 200 g, lalu bergerak saat jendela beku. Hasil acuan dengan nilai bawaan: skor 100, Tinggi, kode C1 C2 C4 (uji T11).',
    build(ctx) {
      const ref = { trip: null };
      const start = freshTrip(ctx);
      return [
        { caption: 'Trip baru dimulai di Vault', run: (now) => (ref.trip = start(now)), after: 2400 },
        ...prepAndSeal(ctx, ref),
        { caption: `Tutup dibuka di Transit → C1 (+${weightOf(ctx, 'C1')})`, run: () => ctx.probe.setLid(true), after: 3200 },
        { caption: `Isi dikurangi 200 g lalu didiamkan → C2 (+${weightOf(ctx, 'C2')})`, run: () => ctx.probe.setLoad(950), after: 5200 },
        { caption: 'Jendela beku diaktifkan', run: () => ctx.op.setFreeze(ref.trip, true, { auto: true }), after: 1400 },
        {
          caption: `Kaset digerakkan saat jendela beku → C4 (+${weightOf(ctx, 'C4')})`,
          run: (now) => ctx.probe.nudge(now, 0.5),
          after: 2600,
          result: outcome(ctx, ref, { score: 100, codes: ['C1', 'C2', 'C4'], text: 'skor 100 · Tinggi · C1 + C2 + C4', tag: 'uji T11' }),
        },
      ];
    },
  },
  C: {
    title: 'C · Mode Armed (decoy)',
    description: 'Probe tidur (deep sleep), bangun saat tutup dibuka, mengirim event, lalu tidur lagi.',
    build(ctx) {
      const { id, probe, op, sim } = ctx;
      return [
        {
          caption: 'Kondisi awal: tutup kaset tertutup',
          run: () => {
            probe.setLid(false);
            probe.setLightLeak(0);
          },
          after: 2600,
        },
        { caption: 'Perintah mode armed: probe mengirim "sleeping" lalu tidur', run: () => op.command(id, 'mode armed', { auto: true }), after: 7000 },
        { caption: 'Tutup dibuka: probe bangun (ext1 GPIO25) dan mengirim LID_OPEN', run: () => probe.setLid(true), after: 8000 },
        { caption: 'Antrean kosong: probe tidur lagi', after: 3000 },
        { caption: 'Tutup ditutup (tidak membangunkan probe; dikirim saat bangun berikutnya)', run: () => probe.setLid(false), after: 3000 },
        {
          caption: 'Dibangunkan lewat Serial Monitor, lalu mode live',
          run: (now) => {
            sim.act(id, 'wake');
            op.command(id, 'mode live', { auto: true });
            void now;
          },
          after: 3000,
          result: 'Probe kembali ke mode Live',
        },
      ];
    },
  },
  D: {
    title: 'D · Sabotase probe',
    description: 'Kompartemen dibongkar (C7), kabel sensor dilepas (C9), daya dicabut sehingga broker mengirim Last Will (C8).',
    build(ctx) {
      const { id, probe, op } = ctx;
      const ref = { trip: null };
      const start = freshTrip(ctx);
      return [
        { caption: 'Trip baru dimulai di Vault', run: (now) => (ref.trip = start(now)), after: 3200 },
        { caption: `Kompartemen probe dibuka → C7 (+${weightOf(ctx, 'C7')})`, run: () => probe.setTamper(true), after: 3000 },
        { caption: `Kabel MPU6050 dilepas → C9 (+${weightOf(ctx, 'C9')})`, run: () => probe.setFailing('mpu6050', true), after: 3000 },
        { caption: `Daya probe dicabut, menunggu Last Will (±${lwtS()} dtk)`, run: (now) => probe.setPower(false, now), after: 1000 },
        {
          caption: `Broker mengirim status offline → C8 (+${weightOf(ctx, 'C8')})`,
          waitFor: () => op.deviceStatus(id) === 'offline',
          timeout: lwtS() * 1000 + 35000,
          after: 1500,
          result: outcome(ctx, ref, { score: 100, codes: ['C7', 'C8', 'C9'], text: 'skor 100 · Tinggi · C7 + C8 + C9', hint: 'Pulihkan probe dari panel simulator.' }),
        },
      ];
    },
  },
};

export const SCENARIO_KEYS = Object.keys(SCENARIOS);
