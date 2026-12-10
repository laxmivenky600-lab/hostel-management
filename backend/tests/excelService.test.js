import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { parseStudentsExcelBuffer } from '../src/services/excelService.js';

describe('Phase 7: Excel Import Parsing', () => {
  it('parses student rows cleanly from an ExcelJS workbook buffer', async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Students');
    sheet.addRow([
      'Student Name',
      'Mobile Number',
      'Parent Mobile',
      'Room Number',
      'Joining Date',
      'Monthly Fee',
      'WhatsApp Reminder'
    ]);
    sheet.addRow([
      'Amit Sharma',
      '9876543210',
      '9123456789',
      '204',
      '05-11-2026',
      5000,
      'ON'
    ]);
    sheet.addRow([
      'Vikram Patel',
      '9988776655',
      '',
      '205',
      '12-11-2026',
      5500,
      'OFF'
    ]);

    const buffer = await wb.xlsx.writeBuffer();
    const rows = await parseStudentsExcelBuffer(buffer);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].full_name, 'Amit Sharma');
    assert.equal(rows[0].whatsapp_reminder, true);
    assert.equal(rows[1].full_name, 'Vikram Patel');
    assert.equal(rows[1].whatsapp_reminder, false);
  });
});
