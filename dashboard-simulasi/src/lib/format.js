// Format angka dan waktu untuk locale Indonesia. Semua jam ditampilkan dalam WIB.
export const TIMEZONE = 'Asia/Jakarta';
export const TZ_LABEL = 'WIB';

const nfCache = new Map();
function nf(digits) {
  const key = digits;
  if (!nfCache.has(key)) {
    nfCache.set(
      key,
      new Intl.NumberFormat('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits }),
    );
  }
  return nfCache.get(key);
}

export const MINUS = '−';

export function fmtNum(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return '–';
  const s = nf(digits).format(Math.abs(n));
  return n < 0 && Number(s.replace(/\./g, '').replace(',', '.')) !== 0 ? MINUS + s : s;
}

/** Angka dengan paling banyak `max` desimal, tanpa nol di belakang (3 → "3", 2,4 → "2,4"). */
export function fmtMax(n, max = 2) {
  if (n == null || Number.isNaN(n)) return '–';
  const r = Number(n.toFixed(max));
  let d = 0;
  while (d < max && Number(r.toFixed(d)) !== r) d++;
  return fmtNum(r, d);
}

export function fmtSigned(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return '–';
  const s = nf(digits).format(Math.abs(n));
  if (n > 0) return '+' + s;
  if (n < 0) return MINUS + s;
  return s;
}

export function fmtPct(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return '–';
  return fmtNum(n * 100, digits) + '%';
}

export function fmtCompact(n) {
  if (n == null || Number.isNaN(n)) return '–';
  if (Math.abs(n) < 10000) return fmtNum(n);
  return new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

const timeFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const timeShortFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dateFmt = new Intl.DateTimeFormat('id-ID', { timeZone: TIMEZONE, day: 'numeric', month: 'short' });
const dateLongFmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const weekdayFmt = new Intl.DateTimeFormat('id-ID', { timeZone: TIMEZONE, weekday: 'short' });
const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

const colon = (s) => s.replace(/\./g, ':');

export const fmtTime = (t) => (t == null ? '–' : colon(timeFmt.format(t)));
export const fmtTimeShort = (t) => (t == null ? '–' : colon(timeShortFmt.format(t)));
export const fmtDate = (t) => (t == null ? '–' : dateFmt.format(t));
export const fmtDateLong = (t) => (t == null ? '–' : dateLongFmt.format(t));
export const fmtWeekday = (t) => weekdayFmt.format(t);
export const fmtDateTime = (t) => (t == null ? '–' : `${fmtDate(t)}, ${fmtTimeShort(t)}`);
export const fmtDateTimeFull = (t) => (t == null ? '–' : `${fmtDate(t)} ${new Date(t).getFullYear()}, ${fmtTime(t)} ${TZ_LABEL}`);

/** Kunci hari (YYYY-MM-DD) dalam WIB. */
export function dayKey(t) {
  const p = partsFmt.formatToParts(t);
  const g = (type) => p.find((x) => x.type === type).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

/** Jam (0–23) dalam WIB. */
export function hourOf(t) {
  const p = partsFmt.formatToParts(t);
  return Number(p.find((x) => x.type === 'hour').value) % 24;
}

/** Awal hari WIB (epoch ms) untuk waktu t. WIB = UTC+7 tanpa DST. */
export function startOfDayWib(t) {
  const off = 7 * 3600e3;
  return Math.floor((t + off) / 86400e3) * 86400e3 - off;
}

export function startOfHour(t) {
  return Math.floor(t / 3600e3) * 3600e3;
}

export function fmtDuration(ms, { short = false } = {}) {
  if (ms == null || Number.isNaN(ms)) return '–';
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  // Bentuk pendek untuk sel tabel dan angka besar: detik dibuang bila sudah lebih dari 1 menit
  if (h > 0) return `${h} j ${m} mnt`;
  if (m > 0) return short ? `${m} mnt` : `${m} mnt ${sec} dtk`;
  return `${sec} dtk`;
}

export function fmtUptime(sec) {
  if (sec == null || Number.isNaN(sec)) return '–';
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return (d > 0 ? `${d}h ` : '') + `${pad(h)}:${pad(m)}:${pad(ss)}`;
}

export function fmtRelative(t, now = Date.now()) {
  if (t == null) return '–';
  const diff = now - t;
  const abs = Math.abs(diff);
  const future = diff < 0;
  if (abs < 5000) return future ? 'sebentar lagi' : 'baru saja';
  let v;
  if (abs < 60e3) v = `${Math.round(abs / 1000)} dtk`;
  else if (abs < 3600e3) v = `${Math.round(abs / 60e3)} mnt`;
  else if (abs < 86400e3) v = `${Math.round(abs / 3600e3)} jam`;
  else if (abs < 7 * 86400e3) v = `${Math.round(abs / 86400e3)} hari`;
  else return fmtDate(t);
  return future ? `${v} lagi` : `${v} lalu`;
}

export function fmtGram(g, digits = 0) {
  if (g == null || Number.isNaN(g)) return '–';
  return `${fmtNum(g, digits)} g`;
}

export function fmtBattery(mv) {
  if (mv == null || mv < 500) return 'USB';
  return `${fmtNum(mv / 1000, 2)} V`;
}

/** Perkiraan persentase sel Li-ion 1S dari tegangan (kurva kasar, hanya untuk tampilan). */
export function batteryPct(mv) {
  if (mv == null || mv < 500) return null;
  const pts = [
    [3300, 0],
    [3500, 8],
    [3600, 18],
    [3700, 38],
    [3800, 55],
    [3900, 70],
    [4000, 82],
    [4100, 93],
    [4200, 100],
  ];
  if (mv <= pts[0][0]) return 0;
  for (let i = 1; i < pts.length; i++) {
    if (mv <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return Math.round(y0 + ((mv - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return 100;
}

export function plural(n, one, many = one) {
  return `${fmtNum(n)} ${n === 1 ? one : many}`;
}
