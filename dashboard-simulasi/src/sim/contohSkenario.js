// Contoh skenario JSON (Pengaturan › Skenario › Unduh contoh). Isi yang sama ada di
// contoh-skenario/skenario-video.json pada folder paket; tests/simulasi.test.mjs memeriksa keduanya sama.
export const EXAMPLE_FILE = 'skenario-video.json';

export const EXAMPLE_TEXT = `{
  "format": "phantomcassette/skenario",
  "versi": 1,
  "nama": "Kaset dibobol saat kendaraan berhenti",
  "keterangan": "Trip Vault Kemayoran ke ATM Sudirman 04. Saat kendaraan berhenti kaset digerakkan, tutup dibuka, isi diambil 350 g, lalu tutup ditutup lagi. Setiba di ATM, kabel daya probe dicabut.",
  "probe": "probe01",
  "awal": {
    "nama_probe": "Kaset KD-01",
    "depo": "Depo Kemayoran",
    "trip_baru": true,
    "rute": "R01",
    "operator": "Rina Wulandari",
    "isi_gram": 1000,
    "zona": "TRANSIT"
  },
  "langkah": [
    { "jeda": 5, "aksi": "jendela_beku", "aktif": true, "ket": "Kendaraan berhenti, jendela beku aktif" },
    { "jeda": 4, "aksi": "gerak", "detik": 2, "ket": "Kaset digerakkan" },
    { "jeda": 8, "aksi": "lid_terbuka", "ket": "Tutup kaset dibuka" },
    { "jeda": 4, "aksi": "berat", "gram": -350, "ket": "Isi kaset diambil 350 g" },
    { "jeda": 8, "aksi": "lid_tertutup", "ket": "Tutup kaset ditutup lagi" },
    { "jeda": 6, "aksi": "jendela_beku", "aktif": false, "ket": "Kendaraan jalan lagi" },
    { "jeda": 8, "aksi": "zona", "ke": "ATM", "ket": "Kaset tiba di ATM" },
    { "jeda": 5, "aksi": "power_mati", "ket": "Kabel daya probe dicabut" }
  ]
}
`;
