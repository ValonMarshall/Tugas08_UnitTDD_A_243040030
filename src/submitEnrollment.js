// Implementasi minimum untuk jalur sukses key baru (U8-R03).
export async function submitEnrollment(request, ports) {
  const { studentId, classId, term, idempotencyKey } = request;
  const { idempotency, seat, enrollment } = ports;

  const scope = JSON.stringify([studentId, term]);
  const fingerprint = JSON.stringify([studentId, classId, term]);

  const claim = await idempotency.reserve(scope, idempotencyKey, fingerprint);
  const seatResult = await seat.tryReserve(classId);
  const saved = await enrollment.save({ studentId, classId, term });

  const result = { code: 'OK', enrollmentId: saved.enrollmentId };
  await idempotency.complete(claim.token, result);
  return result;
}
