import ExcelJS from 'exceljs';
import { formatToDDMMYYYY, normalizeToIsoDate } from '../utils/dateUtils.js';
import { createStudent, listStudents } from './studentService.js';
import { generateFeesForStudentConnection } from './feeService.js';

function cellToString(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'object' && value.text) {
    return String(value.text).trim();
  }
  return String(value).trim();
}

export async function exportStudentsWorkbook() {
  const students = await listStudents({ status: 'All' });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hostel Management System';

  const sheet = workbook.addWorksheet('Students');
  sheet.columns = [
    { header: 'Student ID', key: 'student_code', width: 14 },
    { header: 'Student Name', key: 'full_name', width: 24 },
    { header: 'Mobile Number', key: 'mobile_number', width: 16 },
    { header: 'Parent Mobile', key: 'parent_mobile_number', width: 16 },
    { header: 'Room Number', key: 'room_number', width: 14 },
    { header: 'Joining Date', key: 'joining_date', width: 15 },
    { header: 'Monthly Fee (INR)', key: 'monthly_fee', width: 18 },
    { header: 'WhatsApp Reminder', key: 'whatsapp_reminder', width: 18 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Leaving Date', key: 'leaving_date', width: 15 },
    { header: 'Total Paid (INR)', key: 'total_paid', width: 18 },
    { header: 'Total Outstanding (INR)', key: 'total_outstanding', width: 22 }
  ];

  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F2544' }
  };

  for (const s of students) {
    sheet.addRow({
      student_code: s.student_code,
      full_name: s.full_name,
      mobile_number: s.mobile_number,
      parent_mobile_number: s.parent_mobile_number || '',
      room_number: s.room_number,
      joining_date: formatToDDMMYYYY(s.joining_date),
      monthly_fee: Number(s.monthly_fee),
      whatsapp_reminder: s.whatsapp_reminder ? 'ON' : 'OFF',
      status: s.status,
      leaving_date: s.leaving_date ? formatToDDMMYYYY(s.leaving_date) : '',
      total_paid: Number(s.total_paid || 0),
      total_outstanding: Number(s.total_outstanding || 0)
    });
  }

  return workbook;
}

export async function parseStudentsExcelBuffer(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('Excel file has no worksheets.');
  }

  const headerMap = {};
  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    const label = cellToString(cell.value).toLowerCase();
    headerMap[label] = colNumber;
  });

  function findCol(candidates) {
    for (const key of Object.keys(headerMap)) {
      if (candidates.some((c) => key.includes(c))) {
        return headerMap[key];
      }
    }
    return null;
  }

  const colCode = findCol(['student id', 'student_code', 'id']);
  const colName = findCol(['student name', 'full_name', 'name']);
  const colMobile = findCol(['mobile number', 'mobile', 'phone']);
  const colParent = findCol(['parent']);
  const colRoom = findCol(['room']);
  const colJoin = findCol(['joining date', 'join']);
  const colFee = findCol(['monthly fee', 'fee']);
  const colWhatsapp = findCol(['whatsapp']);

  if (!colName || !colMobile || !colRoom || !colJoin || !colFee) {
    throw new Error(
      'Missing required columns. Expected: Student Name, Mobile Number, Room Number, Joining Date, Monthly Fee.'
    );
  }

  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const name = cellToString(row.getCell(colName).value);
    if (!name) return;

    const rawJoin = cellToString(row.getCell(colJoin).value);
    const rawWa = colWhatsapp ? cellToString(row.getCell(colWhatsapp).value).toLowerCase() : 'on';

    rows.push({
      rowNumber,
      student_code: colCode ? cellToString(row.getCell(colCode).value) : '',
      full_name: name,
      mobile_number: cellToString(row.getCell(colMobile).value),
      parent_mobile_number: colParent ? cellToString(row.getCell(colParent).value) : '',
      room_number: cellToString(row.getCell(colRoom).value),
      joining_date: rawJoin,
      monthly_fee: Number(cellToString(row.getCell(colFee).value).replace(/[^\d.]/g, '')),
      whatsapp_reminder: rawWa !== 'off' && rawWa !== 'no' && rawWa !== '0'
    });
  });

  return rows;
}

export async function importStudentsFromBuffer(buffer) {
  const parsedRows = await parseStudentsExcelBuffer(buffer);
  const imported = [];
  const errors = [];

  for (const row of parsedRows) {
    try {
      const normalizedJoin = normalizeToIsoDate(row.joining_date);
      const student = await createStudent(
        {
          ...row,
          joining_date: normalizedJoin,
          status: 'Active'
        },
        async (connection, created) => {
          await generateFeesForStudentConnection(connection, created);
        }
      );
      imported.push(student);
    } catch (err) {
      errors.push({
        rowNumber: row.rowNumber,
        name: row.full_name,
        message: err.message
      });
    }
  }

  return {
    totalRows: parsedRows.length,
    importedCount: imported.length,
    failedCount: errors.length,
    errors
  };
}
