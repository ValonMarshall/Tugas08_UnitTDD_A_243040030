import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { submitEnrollment } from '../src/submitEnrollment.js';
import { createDoubles } from '../support/doubles.js';

describe('BASE baseline', () => {
  it('BASE modul mengekspor submitEnrollment dan doubles dapat dibuat', () => {
    assert.equal(typeof submitEnrollment, 'function');
    const d = createDoubles();
    assert.equal(d.mutatingCalls(), 0);
    assert.equal(d.state.enrollments.length, 0);
  });
});
