/**
 * Date & billing month helpers (timezone-safe UTC date math using YYYY-MM-DD strings).
 */

export function parseIsoDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    throw new Error('Date string is required');
  }
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      throw new Error(`Invalid calendar date: ${trimmed}`);
    }
    return { year, month, day };
  }

  const ddmmyyyyMatch = /^(\d{2})-(\d{2})-(\d{4})$/.exec(trimmed);
  if (ddmmyyyyMatch) {
    const day = Number(ddmmyyyyMatch[1]);
    const month = Number(ddmmyyyyMatch[2]);
    const year = Number(ddmmyyyyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      throw new Error(`Invalid calendar date: ${trimmed}`);
    }
    return { year, month, day };
  }

  throw new Error(`Invalid date format "${dateStr}". Expected YYYY-MM-DD or DD-MM-YYYY.`);
}

export function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

export function normalizeToIsoDate(dateStr) {
  const { year, month, day } = parseIsoDate(dateStr);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatToDDMMYYYY(dateStr) {
  if (!dateStr) return '';
  const { year, month, day } = parseIsoDate(String(dateStr).slice(0, 10));
  return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${String(year).padStart(4, '0')}`;
}

export function getTodayIsoDate(referenceDate = new Date()) {
  // Always compute current date in Asia/Kolkata (IST) regardless of server OS timezone
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(referenceDate);

  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function toBillingMonth(year, month) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function parseBillingMonth(billingMonth) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(billingMonth || '').trim());
  if (!match) {
    throw new Error(`Invalid billing month "${billingMonth}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in billing month "${billingMonth}".`);
  }
  return { year, month };
}

/**
 * Calculates the individual monthly due date for a student in a specific billing month.
 * Example: joined 31-01-2026 -> Feb 2026 due date is 28-02-2026 (29 in leap year), Apr is 30-04-2026.
 */
export function calculateIndividualDueDate(joiningDateStr, billingMonth) {
  const join = parseIsoDate(joiningDateStr);
  const { year, month } = parseBillingMonth(billingMonth);
  const maxDay = getDaysInMonth(year, month);
  const dueDay = Math.min(join.day, maxDay);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
}

/**
 * Iterates billing months inclusive from startMonth to endMonth (YYYY-MM).
 */
export function listBillingMonthsBetween(startMonth, endMonth) {
  const start = parseBillingMonth(startMonth);
  const end = parseBillingMonth(endMonth);
  const months = [];
  let y = start.year;
  let m = start.month;

  while (y < end.year || (y === end.year && m <= end.month)) {
    months.push(toBillingMonth(y, m));
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

export function formatBillingMonthLabel(billingMonth) {
  const { year, month } = parseBillingMonth(billingMonth);
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  return `${monthNames[month - 1]} ${year}`;
}
