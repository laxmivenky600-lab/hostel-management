import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentSearchCondition,
  validateStudentInput
} from '../src/services/studentService.js';

describe('Phase 3: Student Validation', () => {
  it('validates and normalizes valid student input', () => {
    const res = validateStudentInput({
      full_name: 'Ramesh Kumar',
      mobile_number: '98765 43210',
      room_number: '101',
      joining_date: '05-11-2026',
      monthly_fee: 5000
    });
    assert.equal(res.fullName, 'Ramesh Kumar');
    assert.equal(res.mobileNumber, '9876543210');
    assert.equal(res.joiningDate, '2026-11-05');
    assert.equal(res.monthlyFee, 5000);
    assert.equal(res.status, 'Active');
  });

  it('rejects negative or zero monthly fee and leaving before joining', () => {
    assert.throws(() =>
      validateStudentInput({
        full_name: 'Test',
        mobile_number: '9876543210',
        room_number: '102',
        joining_date: '2026-11-10',
        monthly_fee: 0
      })
    );

    assert.throws(() =>
      validateStudentInput({
        full_name: 'Test',
        mobile_number: '9876543210',
        room_number: '102',
        joining_date: '2026-11-10',
        leaving_date: '2026-11-05',
        status: 'Left',
        monthly_fee: 5000
      })
    );
  });

  it('builds safe SQL search conditions for name, phone with spaces, and room number', () => {
    const empty = buildStudentSearchCondition('   ');
    assert.equal(empty.sql, '');
    assert.deepEqual(empty.params, []);

    const byPhoneWithSpaces = buildStudentSearchCondition('98765 43210');
    assert.match(byPhoneWithSpaces.sql, /REPLACE/);
    assert.ok(byPhoneWithSpaces.params.includes('%9876543210%'));

    const byRoomPrefix = buildStudentSearchCondition('Room 101');
    assert.ok(byRoomPrefix.params.includes('%101%'));
    assert.equal(byRoomPrefix.params.some((p) => p === '%Room%'), false);
  });
});
