import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFeeBalances,
  planMonthlyFeesForStudent
} from '../src/services/feeService.js';

describe('Phase 4: Individual Monthly Fee Generation Rules (Tests 1-7)', () => {
  it('Test 1 & 2: Individual due dates on 5th and 12th across separate months', () => {
    const studentA = {
      id: 1,
      joining_date: '2026-11-05',
      leaving_date: null,
      monthly_fee: 5000,
      status: 'Active'
    };
    const studentB = {
      id: 2,
      joining_date: '2026-11-12',
      leaving_date: null,
      monthly_fee: 6000,
      status: 'Active'
    };

    const planA = planMonthlyFeesForStudent(studentA, '2027-01');
    assert.equal(planA.length, 3);
    assert.deepEqual(
      planA.map((p) => [p.billing_month, p.due_date, p.total_fee]),
      [
        ['2026-11', '2026-11-05', 5000],
        ['2026-12', '2026-12-05', 5000],
        ['2027-01', '2027-01-05', 5000]
      ]
    );

    const planB = planMonthlyFeesForStudent(studentB, '2026-12');
    assert.deepEqual(
      planB.map((p) => [p.billing_month, p.due_date, p.total_fee]),
      [
        ['2026-11', '2026-11-12', 6000],
        ['2026-12', '2026-12-12', 6000]
      ]
    );
  });

  it('Test 3, 4, 5: Independent monthly balances & partial payment isolation', () => {
    // November: ₹5,000 fee, ₹2,000 paid -> ₹3,000 Partially Paid
    const novAfterPartial = computeFeeBalances(5000, 2000);
    assert.equal(novAfterPartial.outstanding_balance, 3000);
    assert.equal(novAfterPartial.payment_status, 'Partially Paid');

    // December generated independently: ₹5,000 fee, ₹0 paid -> ₹5,000 Pending
    const decInitial = computeFeeBalances(5000, 0);
    assert.equal(decInitial.outstanding_balance, 5000);
    assert.equal(decInitial.payment_status, 'Pending');

    // Total outstanding across Nov + Dec = ₹8,000
    assert.equal(
      novAfterPartial.outstanding_balance + decInitial.outstanding_balance,
      8000
    );

    // Paying ₹3,000 toward November settles ONLY November
    const novSettled = computeFeeBalances(5000, 2000 + 3000);
    assert.equal(novSettled.outstanding_balance, 0);
    assert.equal(novSettled.payment_status, 'Paid');
    assert.equal(decInitial.outstanding_balance, 5000);
    assert.equal(decInitial.payment_status, 'Pending');
  });

  it('Test 6: Student joined 31 January -> Feb due date clamps to 28/29 and Apr to 30', () => {
    const student31 = {
      id: 3,
      joining_date: '2026-01-31',
      leaving_date: null,
      monthly_fee: 5500,
      status: 'Active'
    };
    const plan = planMonthlyFeesForStudent(student31, '2026-04');
    assert.deepEqual(
      plan.map((p) => [p.billing_month, p.due_date]),
      [
        ['2026-01', '2026-01-31'],
        ['2026-02', '2026-02-28'],
        ['2026-03', '2026-03-31'],
        ['2026-04', '2026-04-30']
      ]
    );
  });

  it('Test 7: Student leaves hostel -> no new fee records generated after leaving date', () => {
    const leftStudent = {
      id: 4,
      joining_date: '2026-11-05',
      leaving_date: '2026-12-10',
      monthly_fee: 5000,
      status: 'Left'
    };
    // Nov (due 05-11) & Dec (due 05-12 <= 10-12) allowed; Jan 2027 (due 05-01 > 10-12) blocked!
    const plan = planMonthlyFeesForStudent(leftStudent, '2027-03');
    assert.deepEqual(
      plan.map((p) => p.billing_month),
      ['2026-11', '2026-12']
    );

    const leftBeforeDecDue = {
      id: 5,
      joining_date: '2026-11-20',
      leaving_date: '2026-12-10',
      monthly_fee: 5000,
      status: 'Left'
    };
    // Dec due date is 20-12-2026 > leaving_date 10-12-2026 -> only Nov generated
    const plan2 = planMonthlyFeesForStudent(leftBeforeDecDue, '2027-01');
    assert.deepEqual(
      plan2.map((p) => p.billing_month),
      ['2026-11']
    );
  });

  it('Rejoin cycle: uses rejoining_date cycle without charging gap months', () => {
    const rejoined = {
      id: 6,
      joining_date: '2026-10-05',
      leaving_date: null,
      rejoining_date: '2027-01-15',
      monthly_fee: 5000,
      status: 'Active'
    };
    const plan = planMonthlyFeesForStudent(rejoined, '2027-02');
    // Gap months (Nov/Dec) skipped; Jan & Feb use 15th cycle
    assert.deepEqual(
      plan.map((p) => [p.billing_month, p.due_date]),
      [
        ['2027-01', '2027-01-15'],
        ['2027-02', '2027-02-15']
      ]
    );
  });
});
