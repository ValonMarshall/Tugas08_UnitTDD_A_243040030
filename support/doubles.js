// Test doubles dalam memori untuk semua port submitEnrollment (paket U8 v1.0).
// - FAKE : penyimpanan idempotency, seat, dan enrollment berbasis Map/Array (perilaku nyata, tanpa I/O).
// - STUB : opsi `seats: 0` memaksa kelas penuh; opsi `failSave: n` memaksa enrollment.save melempar galat n kali.
// - SPY  : objek `calls` menghitung pemanggilan tiap port untuk memeriksa efek samping.
// Setiap test memanggil createDoubles() sendiri -> fixture baru, tidak ada state bersama antar-test.

export function createDoubles({ seats = 1, failSave = 0 } = {}) {
  const state = {
    seats: new Map([['KLS001', seats], ['KLS002', seats]]),
    enrollments: [],
    claims: new Map(), // id -> { fingerprint, status: 'pending' | 'done', result }
    failSave,
    nextEnrollment: 1,
    nextToken: 1,
  };
  const calls = {
    find: 0, reserve: 0, complete: 0, abort: 0,
    tryReserve: 0, save: 0, release: 0,
  };
  const claimId = (scope, key) => JSON.stringify([scope, key]);

  const idempotency = {
    find(scope, key) {
      calls.find++;
      const e = state.claims.get(claimId(scope, key));
      if (!e || e.status !== 'done') return null;
      return { fingerprint: e.fingerprint, result: structuredClone(e.result) };
    },
    reserve(scope, key, fingerprint) {
      calls.reserve++;
      const id = claimId(scope, key);
      if (state.claims.has(id)) return { conflict: true };
      state.claims.set(id, { fingerprint, status: 'pending', result: null });
      return { token: { id, n: state.nextToken++ } };
    },
    complete(token, result) {
      calls.complete++;
      const e = state.claims.get(token.id);
      e.status = 'done';
      e.result = structuredClone(result);
    },
    abort(token) {
      calls.abort++;
      state.claims.delete(token.id);
    },
  };

  const seat = {
    tryReserve(classId) {
      calls.tryReserve++;
      const left = state.seats.get(classId) ?? 0;
      if (left <= 0) return { status: 'FULL' };
      state.seats.set(classId, left - 1);
      return { status: 'RESERVED', reservation: { classId } };
    },
    release(reservation) {
      calls.release++;
      state.seats.set(reservation.classId, state.seats.get(reservation.classId) + 1);
    },
  };

  const enrollment = {
    save(record) {
      calls.save++;
      if (state.failSave > 0) {
        state.failSave--;
        throw new Error('SIMULATED_SAVE_FAILURE');
      }
      const saved = { enrollmentId: `ENR${String(state.nextEnrollment++).padStart(3, '0')}`, ...record };
      state.enrollments.push(saved);
      return structuredClone(saved);
    },
  };

  return {
    ports: { idempotency, seat, enrollment },
    state,
    calls,
    seatsLeft: (classId) => state.seats.get(classId),
    setSeats: (classId, n) => state.seats.set(classId, n),
    completedClaims: () => [...state.claims.values()].filter((c) => c.status === 'done'),
    pendingClaims: () => [...state.claims.values()].filter((c) => c.status === 'pending'),
    // jumlah panggilan ke port yang mengubah data
    mutatingCalls: () => calls.reserve + calls.complete + calls.abort + calls.tryReserve + calls.save + calls.release,
  };
}
