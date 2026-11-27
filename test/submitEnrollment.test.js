import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { submitEnrollment } from '../src/submitEnrollment.js';
import { createDoubles } from '../support/doubles.js';

const KEY = 'abcdefghijklmnop'; // 16 karakter
const req = (over = {}) => ({
  studentId: 'MHS001',
  classId: 'KLS001',
  term: '2026-GANJIL',
  idempotencyKey: KEY,
  ...over,
});

describe('submitEnrollment (U8 v1.0)', () => {
  it('UT01 key baru + kursi ada -> OK, 1 enrollment, 1 kursi diambil, hasil dicatat', async () => {
    // Data awal: KLS001 punya 2 kursi, belum ada klaim key.
    const d = createDoubles({ seats: 2 });
    // Aksi
    const result = await submitEnrollment(req(), d.ports);
    // Hasil
    assert.equal(result.code, 'OK');
    assert.equal(typeof result.enrollmentId, 'string');
    // Efek samping yang harus terjadi
    assert.equal(d.state.enrollments.length, 1);
    assert.equal(d.state.enrollments[0].enrollmentId, result.enrollmentId);
    assert.equal(d.state.enrollments[0].studentId, 'MHS001');
    assert.equal(d.state.enrollments[0].classId, 'KLS001');
    assert.equal(d.state.enrollments[0].term, '2026-GANJIL');
    assert.equal(d.seatsLeft('KLS001'), 1);
    assert.equal(d.completedClaims().length, 1);
    assert.deepEqual(d.completedClaims()[0].result, result);
    assert.ok(d.completedClaims()[0].fingerprint);
    // Efek samping yang tidak boleh terjadi
    assert.equal(d.calls.release, 0);
    assert.equal(d.pendingClaims().length, 0);
  });

  it('UT02 replay key + payload sama -> hasil pertama, tanpa efek tambahan', async () => {
    // Data awal: KLS001 punya 2 kursi; permintaan pertama sukses.
    const d = createDoubles({ seats: 2 });
    const first = await submitEnrollment(req(), d.ports);
    assert.equal(first.code, 'OK');
    // Aksi: kirim ulang permintaan yang sama persis.
    // Galat dari implementasi ditangkap supaya tidak menutupi pemeriksaan efek ganda di bawah.
    const second = await submitEnrollment(req(), d.ports).catch(() => null);
    // Efek samping yang tidak boleh terjadi: enrollment/kursi/hasil kedua (diperiksa lebih dulu).
    assert.equal(d.state.enrollments.length, 1, 'replay tidak boleh membuat enrollment kedua');
    assert.equal(d.seatsLeft('KLS001'), 1, 'replay tidak boleh mengambil kursi kedua');
    // Hasil: code dan enrollmentId sama dengan yang pertama.
    assert.deepEqual(second, first);
    assert.equal(d.calls.tryReserve, 1);
    assert.equal(d.calls.save, 1);
    assert.equal(d.calls.complete, 1);
    assert.equal(d.completedClaims().length, 1);
    assert.deepEqual(d.completedClaims()[0].result, first);
  });

  it('UT03 key sama, classId berbeda -> IDEMPOTENCY_CONFLICT, hasil pertama tidak berubah', async () => {
    // Data awal: KLS001 dan KLS002 masing-masing 2 kursi; permintaan pertama untuk KLS001 sukses.
    const d = createDoubles({ seats: 2 });
    const first = await submitEnrollment(req(), d.ports);
    assert.equal(first.code, 'OK');
    // Aksi: key sama (scope sama) tetapi classId berbeda -> fingerprint berbeda.
    const second = await submitEnrollment(req({ classId: 'KLS002' }), d.ports);
    // Hasil
    assert.equal(second.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(second.enrollmentId, undefined);
    // Efek samping yang tidak boleh terjadi: data kursi/enrollment dan hasil pertama berubah.
    assert.equal(d.state.enrollments.length, 1);
    assert.equal(d.seatsLeft('KLS001'), 1);
    assert.equal(d.seatsLeft('KLS002'), 2);
    assert.equal(d.calls.save, 1);
    assert.equal(d.completedClaims().length, 1);
    assert.deepEqual(d.completedClaims()[0].result, first);
  });

  it('UT04 kelas penuh -> CLASS_FULL, tanpa enrollment, kursi tidak berkurang, tidak disimpan sebagai sukses', async () => {
    // Data awal: KLS001 tidak punya kursi (stub kelas penuh).
    const d = createDoubles({ seats: 0 });
    // Aksi
    const result = await submitEnrollment(req(), d.ports).catch((e) => ({ thrown: e.message }));
    // Efek samping yang tidak boleh terjadi (diperiksa lebih dulu)
    assert.equal(d.state.enrollments.length, 0, 'tidak boleh ada enrollment');
    assert.equal(d.calls.save, 0);
    assert.equal(d.seatsLeft('KLS001'), 0);
    assert.equal(d.completedClaims().length, 0, 'kegagalan tidak boleh disimpan sebagai hasil sukses');
    assert.equal(d.pendingClaims().length, 0, 'klaim sementara dilepas');
    // Hasil
    assert.equal(result.code, 'CLASS_FULL');
    assert.equal(result.enrollmentId, undefined);
  });

  it('UT14 CLASS_FULL lalu kursi tersedia -> key yang sama dapat dicoba lagi dan berhasil', async () => {
    const d = createDoubles({ seats: 0 });
    const full = await submitEnrollment(req(), d.ports).catch((e) => ({ thrown: e.message }));
    assert.equal(full.code, 'CLASS_FULL');
    // Kursi menjadi tersedia, lalu retry dengan key yang sama.
    d.setSeats('KLS001', 1);
    const retry = await submitEnrollment(req(), d.ports);
    assert.equal(retry.code, 'OK');
    assert.equal(d.state.enrollments.length, 1);
    assert.equal(d.seatsLeft('KLS001'), 0);
    assert.equal(d.completedClaims().length, 1);
  });

  it('UT05 save gagal setelah reservasi -> SAVE_FAILED, kursi dilepas sekali, klaim key dibersihkan', async () => {
    // Data awal: KLS001 punya 2 kursi; enrollment.save disimulasikan melempar galat sekali (stub).
    const d = createDoubles({ seats: 2, failSave: 1 });
    // Aksi (galat tak terduga ditangkap agar efek samping tetap diperiksa)
    const result = await submitEnrollment(req(), d.ports).catch((e) => ({ thrown: e.message }));
    // Efek samping yang harus terjadi / tidak boleh terjadi
    assert.equal(d.calls.release, 1, 'release dipanggil tepat sekali');
    assert.equal(d.seatsLeft('KLS001'), 2, 'kursi kembali utuh');
    assert.equal(d.state.enrollments.length, 0);
    assert.equal(d.pendingClaims().length, 0, 'klaim key yang belum selesai dihapus');
    assert.equal(d.completedClaims().length, 0);
    assert.equal(d.calls.complete, 0);
    // Hasil
    assert.equal(result.code, 'SAVE_FAILED');
    assert.equal(result.enrollmentId, undefined);
  });

  it('UT06 retry setelah save gagal (key sama) -> berhasil tanpa kehilangan atau menggandakan kursi', async () => {
    const d = createDoubles({ seats: 2, failSave: 1 });
    const failed = await submitEnrollment(req(), d.ports).catch((e) => ({ thrown: e.message }));
    const retry = await submitEnrollment(req(), d.ports).catch((e) => ({ thrown: e.message }));
    assert.equal(failed.code, 'SAVE_FAILED');
    assert.equal(retry.code, 'OK');
    assert.equal(d.state.enrollments.length, 1, 'tepat satu enrollment');
    assert.equal(d.seatsLeft('KLS001'), 1, 'tepat satu kursi terpakai (2 - 1)');
    assert.equal(d.calls.release, 1);
    assert.equal(d.completedClaims().length, 1);
    assert.deepEqual(d.completedClaims()[0].result, retry);
  });

  it('UT07 panjang key 15 -> INVALID_KEY tanpa mutasi', async () => {
    const d = createDoubles({ seats: 2 });
    const key = 'a'.repeat(15);
    assert.equal(key.length, 15);
    const result = await submitEnrollment(req({ idempotencyKey: key }), d.ports);
    assert.equal(result.code, 'INVALID_KEY');
    assert.equal(d.mutatingCalls(), 0, 'tidak ada port pengubah data yang dipanggil');
    assert.equal(d.state.enrollments.length, 0);
    assert.equal(d.seatsLeft('KLS001'), 2);
    assert.equal(d.state.claims.size, 0);
  });

  it('UT08 panjang key 16 -> diterima jika syarat lain sah', async () => {
    const d = createDoubles({ seats: 2 });
    const key = 'b'.repeat(16);
    assert.equal(key.length, 16);
    const result = await submitEnrollment(req({ idempotencyKey: key }), d.ports);
    assert.equal(result.code, 'OK');
    assert.equal(d.state.enrollments.length, 1);
  });

  it('UT09 panjang key 64 -> diterima jika syarat lain sah', async () => {
    const d = createDoubles({ seats: 2 });
    const key = 'c'.repeat(64);
    assert.equal(key.length, 64);
    const result = await submitEnrollment(req({ idempotencyKey: key }), d.ports);
    assert.equal(result.code, 'OK');
    assert.equal(d.state.enrollments.length, 1);
  });

  it('UT10 panjang key 65 -> INVALID_KEY tanpa mutasi', async () => {
    const d = createDoubles({ seats: 2 });
    const key = 'd'.repeat(65);
    assert.equal(key.length, 65);
    const result = await submitEnrollment(req({ idempotencyKey: key }), d.ports);
    assert.equal(result.code, 'INVALID_KEY');
    assert.equal(d.mutatingCalls(), 0);
    assert.equal(d.state.enrollments.length, 0);
    assert.equal(d.seatsLeft('KLS001'), 2);
    assert.equal(d.state.claims.size, 0);
  });

  it('UT11 key sama pada mahasiswa atau term berbeda -> tidak saling mengambil hasil', async () => {
    const d = createDoubles({ seats: 5 });
    const a = await submitEnrollment(req(), d.ports);
    // Key sama, mahasiswa berbeda
    const b = await submitEnrollment(req({ studentId: 'MHS002' }), d.ports);
    // Key sama, term berbeda
    const c = await submitEnrollment(req({ term: '2027-GENAP' }), d.ports);
    for (const r of [a, b, c]) assert.equal(r.code, 'OK');
    assert.equal(new Set([a.enrollmentId, b.enrollmentId, c.enrollmentId]).size, 3, 'enrollmentId berbeda');
    assert.equal(d.state.enrollments.length, 3);
    assert.equal(d.seatsLeft('KLS001'), 2, 'tiga kursi terpakai (5 - 3)');
    assert.equal(d.completedClaims().length, 3);
  });

  it('UT12 replay tetap mengembalikan hasil pertama walau double seat sekarang menyatakan penuh', async () => {
    const d = createDoubles({ seats: 1 });
    const first = await submitEnrollment(req(), d.ports);
    assert.equal(first.code, 'OK');
    assert.equal(d.seatsLeft('KLS001'), 0); // kelas kini penuh
    const replay = await submitEnrollment(req(), d.ports);
    assert.deepEqual(replay, first);
    assert.equal(d.calls.tryReserve, 1, 'seat tidak ditanya lagi saat replay');
    assert.equal(d.state.enrollments.length, 1);
    assert.equal(d.calls.release, 0);
  });

  it('UT13 replay dengan urutan properti objek berbeda tetap dianggap payload sama (U8-R02)', async () => {
    const d = createDoubles({ seats: 2 });
    const first = await submitEnrollment(req(), d.ports);
    const reordered = { term: '2026-GANJIL', idempotencyKey: KEY, classId: 'KLS001', studentId: 'MHS001' };
    const replay = await submitEnrollment(reordered, d.ports);
    assert.deepEqual(replay, first);
    assert.equal(d.state.enrollments.length, 1);
    assert.equal(d.seatsLeft('KLS001'), 1);
  });
});
