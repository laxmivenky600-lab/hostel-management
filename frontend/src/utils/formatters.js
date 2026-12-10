export function formatINR(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Number.isInteger(num) ? 0 : 2
  }).format(num);
}

export function formatDateDDMMYYYY(dateValue) {
  if (!dateValue) return '—';
  const str = String(dateValue).slice(0, 10);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (iso) {
    return `${iso[3]}-${iso[2]}-${iso[1]}`;
  }
  return str;
}

export function formatBillingMonth(billingMonth) {
  if (!billingMonth) return '—';
  const match = /^(\d{4})-(\d{2})$/.exec(String(billingMonth));
  if (!match) return billingMonth;
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthIndex = Number(match[2]) - 1;
  return `${monthNames[monthIndex] || match[2]} ${match[1]}`;
}

export function getTodayIstDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}
