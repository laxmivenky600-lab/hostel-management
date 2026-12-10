import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR
} from '../utils/formatters.js';

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

export default function ReportsPage() {
  const now = new Date();
  const [month, setMonth] = useState('');
  const [exportMonth, setExportMonth] = useState(
    String(now.getMonth() + 1).padStart(2, '0')
  );
  const [exportYear, setExportYear] = useState(String(now.getFullYear()));
  const [exportingPayments, setExportingPayments] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const [tab, setTab] = useState('monthWise');
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const yearOptions = Array.from({ length: 6 }, (_, idx) =>
    String(now.getFullYear() - 2 + idx)
  );

  async function loadReports(selectedMonth = month) {
    setLoading(true);
    setError('');
    try {
      const qs = selectedMonth ? `?month=${encodeURIComponent(selectedMonth)}` : '';
      const res = await apiRequest(`/reports/summary${qs}`);
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReports(month);
  }, [month]);

  async function handleExportMonthPayments() {
    setError('');
    setExportNotice('');
    setExportingPayments(true);
    const billingMonth = `${exportYear}-${exportMonth}`;
    try {
      const res = await fetch(
        `/api/reports/export-payments?month=${encodeURIComponent(billingMonth)}`,
        { credentials: 'include' }
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(
          errJson?.message || `No payment transactions found for ${formatBillingMonth(billingMonth)}.`
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hostel-payments-${billingMonth}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setExportNotice(
        `Downloaded payment transactions Excel for ${formatBillingMonth(billingMonth)}.`
      );
    } catch (err) {
      setError(err.message || 'Could not export month payments.');
    } finally {
      setExportingPayments(false);
    }
  }

  async function handleExportFullReport() {
    setError('');
    setExportNotice('');
    try {
      const qs = month ? `?month=${encodeURIComponent(month)}` : '';
      const res = await fetch(`/api/reports/export${qs}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Report export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hostel-report-${month || 'all'}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Could not download Excel report.');
    }
  }

  const totals = data?.totals || {};
  const upcomingRecords = data?.upcomingRecords || [];
  const upcomingTotals = data?.upcomingTotals || { count: 0, totalScheduled: 0 };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">
            Reports &amp; Accounts
          </h1>
          <p className="text-slate-600">
            Showing due &amp; paid fees as of{' '}
            <strong>{formatDateDDMMYYYY(data?.asOfDate)}</strong> (IST). Future
            scheduled months are excluded from pending totals.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-3">
          {/* Month-Wise Payment Export: Month Selector directly above Export Excel button */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col gap-2.5 w-full sm:w-auto">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Month-Wise Payments Export
            </p>
            <div className="flex items-center gap-2">
              <select
                aria-label="Select Billing Month"
                value={exportMonth}
                onChange={(e) => {
                  setExportMonth(e.target.value);
                  setError('');
                  setExportNotice('');
                }}
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select Billing Year"
                value={exportYear}
                onChange={(e) => {
                  setExportYear(e.target.value);
                  setError('');
                  setExportNotice('');
                }}
                className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportMonthPayments}
              disabled={exportingPayments}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>
                {exportingPayments
                  ? 'Exporting...'
                  : `Export Excel (${formatBillingMonth(`${exportYear}-${exportMonth}`)})`}
              </span>
            </button>
          </div>

          {/* Screen Filter & Full Account Summary Export */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Filter report view by month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
            />
            {month && (
              <button
                type="button"
                onClick={() => setMonth('')}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
              >
                All Months
              </button>
            )}
            <button
              type="button"
              onClick={handleExportFullReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-navy-800 text-sm font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Full Report</span>
            </button>
          </div>
        </div>
      </div>

      {exportNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
          {exportNotice}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
          {error}
        </div>
      )}

      {/* Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-bold uppercase text-slate-500">
            Total Billed ({month ? formatBillingMonth(month) : 'All Time'})
          </p>
          <p className="text-2xl font-bold text-navy-900 mt-1">
            {formatINR(totals.totalBilled)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-bold uppercase text-emerald-700">
            Total Collected
          </p>
          <p className="text-2xl font-bold text-emerald-800 mt-1">
            {formatINR(totals.totalCollected)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-bold uppercase text-red-700">Total Pending</p>
          <p className="text-2xl font-bold text-red-800 mt-1">
            {formatINR(totals.totalPending)}
          </p>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'monthWise', label: 'Month-Wise Collection' },
          { key: 'paid', label: `Paid (${totals.paidCount ?? 0})` },
          { key: 'partial', label: `Partially Paid (${totals.partiallyPaidCount ?? 0})` },
          { key: 'pending', label: `Pending (${totals.pendingCount ?? 0})` },
          { key: 'students', label: 'Student-Wise Summary' },
          { key: 'payments', label: 'Payment History' }
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold border ${
              tab === item.key
                ? 'bg-navy-800 text-white border-navy-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600">
          Loading report data...
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          {tab === 'monthWise' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Month</th>
                  <th className="p-4">Billed</th>
                  <th className="p-4">Collected</th>
                  <th className="p-4">Pending</th>
                  <th className="p-4">Paid</th>
                  <th className="p-4">Partial</th>
                  <th className="p-4">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.monthWise || []).map((m) => (
                  <tr key={m.billing_month}>
                    <td className="p-4 font-bold text-navy-900">
                      {formatBillingMonth(m.billing_month)}
                    </td>
                    <td className="p-4">{formatINR(m.total_billed)}</td>
                    <td className="p-4 font-bold text-emerald-700">
                      {formatINR(m.total_collected)}
                    </td>
                    <td className="p-4 font-bold text-red-700">
                      {formatINR(m.total_pending)}
                    </td>
                    <td className="p-4">{m.paid_count}</td>
                    <td className="p-4">{m.partial_count}</td>
                    <td className="p-4">{m.pending_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {(tab === 'paid' || tab === 'partial' || tab === 'pending') && (
            <FeeStatusTable
              rows={
                tab === 'paid'
                  ? data?.paidRecords || []
                  : tab === 'partial'
                  ? data?.partiallyPaidRecords || []
                  : data?.pendingRecords || []
              }
            />
          )}

          {tab === 'students' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Student</th>
                  <th className="p-4">Room</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Total Billed</th>
                  <th className="p-4">Total Paid</th>
                  <th className="p-4">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.studentSummary || []).map((s) => (
                  <tr key={s.id}>
                    <td className="p-4">
                      <Link
                        to={`/students/${s.id}`}
                        className="font-bold text-navy-900 hover:underline"
                      >
                        {s.full_name}
                      </Link>
                      <p className="text-xs text-slate-500">{s.mobile_number}</p>
                    </td>
                    <td className="p-4">{s.room_number}</td>
                    <td className="p-4">{s.status}</td>
                    <td className="p-4">{formatINR(s.total_billed)}</td>
                    <td className="p-4 font-bold text-emerald-700">
                      {formatINR(s.total_paid)}
                    </td>
                    <td className="p-4 font-bold text-red-700">
                      {formatINR(s.total_outstanding)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'payments' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Date</th>
                  <th className="p-4">Student</th>
                  <th className="p-4">Month</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4">Method</th>
                  <th className="p-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.paymentHistory || []).map((p) => (
                  <tr key={p.id}>
                    <td className="p-4">{formatDateDDMMYYYY(p.payment_date)}</td>
                    <td className="p-4 font-bold text-navy-900">
                      <Link to={`/students/${p.student_id}`} className="hover:underline">
                        {p.full_name}
                      </Link>
                    </td>
                    <td className="p-4">{formatBillingMonth(p.billing_month)}</td>
                    <td className="p-4 font-bold text-emerald-700">
                      {formatINR(p.amount)}
                    </td>
                    <td className="p-4">{p.payment_method}</td>
                    <td className="p-4 text-slate-600">{p.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Optional Collapsed Section: Upcoming Fees (Future Scheduled Records) */}
      {!loading && upcomingRecords.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setShowUpcoming((prev) => !prev)}
            className="w-full px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50"
          >
            <div className="flex items-center gap-3">
              {showUpcoming ? (
                <ChevronDown className="w-5 h-5 text-navy-800 shrink-0" />
              ) : (
                <ChevronRight className="w-5 h-5 text-navy-800 shrink-0" />
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <CalendarClock className="w-5 h-5 text-blue-700" />
                  <h2 className="text-lg font-bold text-navy-900">Upcoming Fees</h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                    {upcomingTotals.count} Scheduled
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Scheduled for future due dates (not pending yet) &bull; Not included in
                  Pending Dues or Collection totals
                </p>
              </div>
            </div>
            <span className="font-bold text-blue-800 text-base shrink-0">
              {formatINR(upcomingTotals.totalScheduled)}
            </span>
          </button>

          {showUpcoming && (
            <div className="border-t border-slate-200 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                    <th className="p-4">Student</th>
                    <th className="p-4">Month</th>
                    <th className="p-4">Scheduled Due Date</th>
                    <th className="p-4">Scheduled Amount</th>
                    <th className="p-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {upcomingRecords.map((u) => (
                    <tr key={u.id}>
                      <td className="p-4">
                        <Link
                          to={`/students/${u.student_id}`}
                          className="font-bold text-navy-900 hover:underline"
                        >
                          {u.full_name}
                        </Link>
                        <p className="text-xs text-slate-500">Room {u.room_number}</p>
                      </td>
                      <td className="p-4 font-semibold">
                        {formatBillingMonth(u.billing_month)}
                      </td>
                      <td className="p-4">{formatDateDDMMYYYY(u.due_date)}</td>
                      <td className="p-4 font-bold text-slate-900">
                        {formatINR(u.outstanding_balance)}
                      </td>
                      <td className="p-4">
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                          Scheduled (Not Pending)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function FeeStatusTable({ rows }) {
  if (rows.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500 flex flex-col items-center gap-2">
        <FileSpreadsheet className="w-8 h-8 text-slate-400" />
        <p>No records in this category.</p>
      </div>
    );
  }
  return (
    <table className="w-full text-left border-collapse">
      <thead>
        <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
          <th className="p-4">Student</th>
          <th className="p-4">Month</th>
          <th className="p-4">Due Date</th>
          <th className="p-4">Fee</th>
          <th className="p-4">Paid</th>
          <th className="p-4">Balance</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="p-4">
              <Link
                to={`/students/${r.student_id}`}
                className="font-bold text-navy-900 hover:underline"
              >
                {r.full_name}
              </Link>
              <p className="text-xs text-slate-500">Room {r.room_number}</p>
            </td>
            <td className="p-4 font-semibold">
              {formatBillingMonth(r.billing_month)}
            </td>
            <td className="p-4">{formatDateDDMMYYYY(r.due_date)}</td>
            <td className="p-4">{formatINR(r.total_fee)}</td>
            <td className="p-4 text-emerald-700 font-semibold">
              {formatINR(r.paid_amount)}
            </td>
            <td className="p-4 text-red-700 font-bold">
              {formatINR(r.outstanding_balance)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
