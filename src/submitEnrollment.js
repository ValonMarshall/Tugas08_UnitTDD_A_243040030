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

  const claim = await idempotency.reserve(scope, idempotencyKey, fingerprint);
  await seat.tryReserve(classId);
  const saved = await enrollment.save({ studentId, classId, term });

  const result = { code: 'OK', enrollmentId: saved.enrollmentId };
  await idempotency.complete(claim.token, result);
  return result;
}
