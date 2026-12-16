// Mode video: tampilan tanpa label edisi simulasi, untuk rekaman layar. Data dan logikanya tidak berubah;
// yang diganti hanya teks dan elemen yang menandai simulasi (judul tab, ikon tab, sidebar, chip
// "Mode simulasi", panel kendali probe, nama rute/depo contoh, versi firmware, pelaku di log trip).
// Status disimpan di Pengaturan (prefs.video) dan disalin ke objek reaktif ini agar bisa dibaca
// dari store dan komponen mana pun.
import { reactive } from 'vue';

export const presentation = reactive({ video: false });

export const DEFAULT_OPERATOR = 'Operator Demo';
const VIDEO_OPERATOR = 'Operator Jaga';

// Teks data contoh yang menandai simulasi → teks yang tampil di mode video. Data tersimpan tidak diubah.
const TEXT = new Map([
  ['Lab IoT (meja demo)', 'Lab IoT'],
  ['Meja demo · Vault', 'Vault Lab IoT'],
  ['Meja demo · ATM', 'ATM Lab IoT'],
  ['Autopilot simulasi', 'Petugas lapangan'],
  ['Pengaturan simulasi', 'Sistem'],
  [DEFAULT_OPERATOR, VIDEO_OPERATOR],
]);
const LOG_TEXT = [
  ['ditutup otomatis: simulator tidak berjalan', 'ditutup otomatis: probe tidak melapor'],
  ['Ambang C2 probe virtual diubah', 'Ambang C2 diubah'],
  ['ditutup untuk memulai skenario', 'ditutup operator'],
];

// Ikon tab: titik biru seperti dashboard utama (mode video) atau oranye (edisi simulasi).
const icon = (dot) =>
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2315171c'/%3E%3Crect x='7' y='9' width='18' height='4' rx='2' fill='%23fff'/%3E%3Crect x='7' y='15' width='18' height='8' rx='2.5' fill='none' stroke='%23fff' stroke-width='2'/%3E%3Ccircle cx='12' cy='19' r='1.6' fill='%23" +
  dot +
  "'/%3E%3C/svg%3E";

export function setVideo(on) {
  presentation.video = !!on;
  if (typeof document === 'undefined') return;
  const link = document.querySelector('link[rel="icon"]');
  if (link) link.setAttribute('href', icon(presentation.video ? '338ced' : 'f59e0b'));
}

/** Akhiran judul tab. */
export const appTitle = () => (presentation.video ? 'PhantomCassette' : 'PhantomCassette Simulasi');

/** Teks data (depo, rute, pelaku) untuk ditampilkan. */
export function vt(s) {
  if (!presentation.video || typeof s !== 'string') return s;
  return TEXT.get(s) ?? s;
}

/** Teks log trip untuk ditampilkan. */
export function vlog(s) {
  if (!presentation.video || typeof s !== 'string') return s;
  let out = s;
  for (const [a, b] of LOG_TEXT) out = out.replace(a, b);
  return out;
}

/** Versi firmware: probe virtual meniru sim-v1.0; di mode video ditampilkan sebagai firmware alat (hw-v1.0). */
export function vfw(fw) {
  if (!presentation.video || typeof fw !== 'string') return fw;
  return fw.replace(/^sim-/, 'hw-').replace(/\s*\(ambang disesuaikan\)$/, '');
}

/** Nama operator dashboard. Nama bawaan "Operator Demo" diganti di mode video. */
export function operatorLabel(name) {
  const n = (name || '').trim() || 'Operator';
  return presentation.video && n === DEFAULT_OPERATOR ? VIDEO_OPERATOR : n;
}
