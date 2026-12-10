import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateIndividualDueDate,
  formatToDDMMYYYY,
  listBillingMonthsBetween,
  normalizeToIsoDate
} from '../src/utils/dateUtils.js';

describe('Individual Monthly Due Date & Date Utilities', () => {
  it('Test 1: Student joined on 5 November -> due date is 5th of every month', () => {
    const joining = '2026-11-05';
    assert.equal(calculateIndividualDueDate(joining, '2026-11'), '2026-11-05');
    assert.equal(calculateIndividualDueDate(joining, '2026-12'), '2026-12-05');
    assert.equal(calculateIndividualDueDate(joining, '2027-01'), '2027-01-05');
    assert.equal(calculateIndividualDueDate(joining, '2027-02'), '2027-02-05');
  });

  it('Test 2: Student joined on 12 November -> due date is 12th of every month', () => {
    const joining = '2026-11-12';
    assert.equal(calculateIndividualDueDate(joining, '2026-11'), '2026-11-12');
    assert.equal(calculateIndividualDueDate(joining, '2026-12'), '2026-12-12');
    assert.equal(calculateIndividualDueDate(joining, '2027-02'), '2027-02-12');
  });

  it('Test 6: Student joined on 31 January -> February due date is last available day (28 or 29)', () => {
    const joiningNonLeap = '2026-01-31';
    assert.equal(calculateIndividualDueDate(joiningNonLeap, '2026-02'), '2026-02-28');
    assert.equal(calculateIndividualDueDate(joiningNonLeap, '2026-03'), '2026-03-31');
    assert.equal(calculateIndividualDueDate(joiningNonLeap, '2026-04'), '2026-04-30');

    const joiningLeap = '2028-01-31';
    assert.equal(calculateIndividualDueDate(joiningLeap, '2028-02'), '2028-02-29');
  });

  it('formats dates in DD-MM-YYYY and normalizes DD-MM-YYYY input', () => {
    assert.equal(formatToDDMMYYYY('2026-11-05'), '05-11-2026');
    assert.equal(normalizeToIsoDate('05-11-2026'), '2026-11-05');
  });

  it('lists billing months accurately across year boundaries', () => {
    assert.deepEqual(listBillingMonthsBetween('2026-11', '2027-02'), [
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02'
    ]);
  });
});
