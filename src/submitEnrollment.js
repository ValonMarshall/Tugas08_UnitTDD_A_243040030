// Scope key = mahasiswa + term (U8-R02).
function scopeOf({ studentId, term }) {
  return JSON.stringify([studentId, term]);
}

// Fingerprint deterministik: urutan field tetap, sehingga urutan properti objek tidak berpengaruh (U8-R02).
function fingerprintOf({ studentId, classId, term }) {
  return JSON.stringify([studentId, classId, term]);
}

export async function submitEnrollment(request, ports) {
  const { studentId, classId, term, idempotencyKey } = request;
  const { idempotency, seat, enrollment } = ports;

  const scope = scopeOf(request);
  const fingerprint = fingerprintOf(request);

  // Replay (U8-R04): key + scope sama -> kembalikan hasil pertama tanpa efek tambahan.
  const prior = await idempotency.find(scope, idempotencyKey);
  if (prior) {
    // Konflik payload (U8-R05): key sama tetapi fingerprint berbeda.
    if (prior.fingerprint !== fingerprint) return { code: 'IDEMPOTENCY_CONFLICT' };
    return { ...prior.result };
  }

  const claim = await idempotency.reserve(scope, idempotencyKey, fingerprint);
  const seatResult = await seat.tryReserve(classId);
  if (seatResult.status === 'FULL') {
    // Kelas penuh (U8-R06): lepas klaim sementara agar key dapat dicoba lagi; bukan hasil sukses.
    await idempotency.abort(claim.token);
    return { code: 'CLASS_FULL' };
  }
  const saved = await enrollment.save({ studentId, classId, term });

  const result = { code: 'OK', enrollmentId: saved.enrollmentId };
  await idempotency.complete(claim.token, result);
  return result;
}
