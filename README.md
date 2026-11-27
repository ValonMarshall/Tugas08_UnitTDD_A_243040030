# Tugas 08 – Pengujian Unit dan TDD: `submitEnrollment` (Portal KRS, paket U8 v1.0)

| | |
|---|---|
| Nama | Dion Marshall Avalon Adhiseputro |
| NPM | 243040030 |
| Kelas | A |
| Mata kuliah | IF21W0504 – Verifikasi dan Validasi Perangkat Lunak (Universitas Pasundan) |
| Versi paket kasus | U8 v1.0 (khusus latihan, bukan kebijakan akademik resmi) |

## Kebutuhan runtime
- Node.js ≥ 22 (diuji pada v22.23.5), npm 10.x, Git 2.43. Test runner: `node:test` bawaan Node (ESM).
- **Tanpa dependensi eksternal**, jadi tidak ada `node_modules`/lockfile. Tidak memakai jaringan atau database.

## Instalasi
```bash
git clone <folder-repo> submit-enrollment-u8   # atau ekstrak ZIP
cd submit-enrollment-u8
# tidak perlu `npm install` (tidak ada dependensi)
```

## Menjalankan
| Tujuan | Perintah |
|---|---|
| Seluruh test | `npm test` |
| Satu test (contoh UT03) | `npm run test:one -- "UT03 "` |
| Tiap test dijalankan sendiri, urutan acak | `npm run test:each` |
| Mutation (hapus pemeriksaan fingerprint) | `npm run mutation` |

`node:test` pada Node 22.23 tidak mendukung `--test-randomize`, sehingga pembuktian kemandirian test dilakukan dengan `npm run test:each` (setiap test dijalankan sendirian dalam urutan acak) ditambah fixture baru (`createDoubles()`) pada setiap test.

## Mutation
`npm run mutation` menyalin `src/`, `test/`, `support/` ke folder sementara, menghapus baris pemeriksaan fingerprint (`prior.fingerprint !== fingerprint`) pada salinan, menjalankan suite, lalu menjalankan suite pada kode asli. Mutation hanya dihitung **terdeteksi** bila ada `AssertionError` dan tidak ada galat sintaks/import/setup. Kode di `src/` tidak pernah diubah oleh skrip ini.

## Batas unit
- Unit: fungsi `submitEnrollment` (`src/submitEnrollment.js`).
- Dependensi (`idempotency`, `seat`, `enrollment`) diganti double dalam memori di `support/doubles.js`: **fake** (penyimpanan Map/Array), **stub** (`seats: 0` untuk kelas penuh, `failSave: n` untuk save gagal), **spy** (objek `calls` untuk menghitung panggilan port).
- Di luar cakupan: integrasi, antarmuka web, pembayaran, persetujuan PA, permintaan paralel. Pemanggilan bersifat berurutan; **atomisitas transaksi dan race condition pada storage tidak dibuktikan** oleh unit test ini (U8-R08).

## Interpretasi kontrak port (dokumen tugas tidak menetapkan bentuk persisnya)
- `idempotency.find(scope, key)` → `{ fingerprint, result }` atau `null` (hanya klaim yang sudah `complete`).
- `idempotency.reserve(scope, key, fingerprint)` → `{ token }` atau `{ conflict: true }`.
- `seat.tryReserve(classId)` → `{ status: 'RESERVED', reservation }` atau `{ status: 'FULL' }`.
- `enrollment.save(record)` → `{ enrollmentId, ... }` atau melempar galat.
- Scope key = `[studentId, term]`; fingerprint = `[studentId, classId, term]` (urutan tetap).

## Struktur
```
src/submitEnrollment.js    implementasi
support/doubles.js         fake/stub/spy dalam memori
test/baseline.test.js      baseline
test/submitEnrollment.test.js   skenario UT01–UT14
scripts/run-each.mjs, scripts/mutation.mjs
bukti/                     log teks hasil run (red/green/refactor, run bersih, urutan acak, mutation)
```

## Starter dan bantuan AI
- Tidak ada starter dari dosen; modul minimum dan baseline test dibuat sendiri (commit `d993b13`).
- Pengerjaan dibantu Claude (AI): penyusunan kode, test, skrip, dan draf laporan. Semua log di `bukti/` adalah keluaran nyata dari perintah yang dijalankan; riwayat Git tidak disusun ulang atau di-squash. Cara memeriksa: jalankan `git log --oneline`, `git show <hash>`, lalu `npm test` dan `npm run mutation` sendiri. Rincian ada di laporan.
