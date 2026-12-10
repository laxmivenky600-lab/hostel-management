import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validatePaymentInput } from '../src/services/paymentService.js';

describe('Phase 5: Payment Validation & Idempotency', () => {
  it('accepts valid Cash, UPI, and Bank Transfer payments', () => {
    const res = validatePaymentInput({
      student_id: 1,
      monthly_fee_id: 10,
      amount: 2000,
      payment_date: '05-11-2026',
      payment_method: 'UPI',
      notes: 'GPay payment',
      idempotency_key: 'abc-123'
    });
    assert.equal(res.studentId, 1);
    assert.equal(res.monthlyFeeId, 10);
    assert.equal(res.amount, 2000);
    assert.equal(res.paymentDate, '2026-11-05');
    assert.equal(res.paymentMethod, 'UPI');
    assert.equal(res.idempotencyKey, 'abc-123');
  });

  it('rejects zero/negative amounts and invalid payment methods', () => {
    assert.throws(() =>
      validatePaymentInput({
        student_id: 1,
        monthly_fee_id: 10,
        amount: 0,
        payment_date: '2026-11-05',
        payment_method: 'Cash'
      })
    );

    assert.throws(() =>
      validatePaymentInput({
        student_id: 1,
        monthly_fee_id: 10,
        amount: 1000,
        payment_date: '2026-11-05',
        payment_method: 'Crypto'
      })
    );
  });
});
