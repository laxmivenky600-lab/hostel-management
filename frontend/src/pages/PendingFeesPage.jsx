import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Search, IndianRupee, Edit3 } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR
} from '../utils/formatters.js';
import AdjustFeeModal from '../components/AdjustFeeModal.jsx';

export default function PendingFeesPage() {
  const [fees, setFees] = useState([]);
  const [status, setStatus] = useState('Unpaid');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adjustingFee, setAdjustingFee] = useState(null);

  async function loadFees(st = status, q = search) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status: st, search: q });
      const res = await apiRequest(`/fees?${params.toString()}`);
      setFees(res.data.fees || []);
    } catch (err) {
      setError(err.message || 'Could not load fee records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadFees(status, search);
  }, [status]);

  async function handleGenerateFees() {
    setSyncing(true);
    setNotice('');
    setError('');
    try {
      const res = await apiRequest('/fees/generate', { method: 'POST', body: {} });
      setNotice(res.message);
      await loadFees(status, search);
    } catch (err) {
      setError(err.message || 'Failed to generate monthly fees.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleAdjustFee(feeId, payload) {
    const res = await apiRequest(`/fees/${feeId}/adjust`, {
      method: 'PATCH',
      body: payload
    });
    setNotice(res.message);
    await loadFees(status, search);
  }

  const totalOutstanding = fees.reduce(
    (sum, f) => sum + Number(f.outstanding_balance || 0),
    0
  );

  function statusBadge(st) {
    if (st === 'Paid') return 'bg-emerald-100 text-emerald-800';
    if (st === 'Partially Paid') return 'bg-amber-100 text-amber-800';
    return 'bg-red-100 text-red-800';
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">
            Monthly Fees &amp; Pending Dues
          </h1>
          <p className="text-slate-600">
            Each month is tracked separately using every student&apos;s individual due date.
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerateFees}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-800 hover:bg-navy-700 disabled:opacity-60 text-white font-bold"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing...' : 'Sync Monthly Fees'}</span>
        </button>
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
          {error}
        </div>
      )}

      {/* Filter & Search */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadFees(status, search);
        }}
        className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, mobile, or room..."
            className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300"
          />
        </div>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-4 py-3 rounded-xl border border-slate-300 bg-white font-semibold"
        >
          <option value="Unpaid">Due Unpaid (Pending + Partial)</option>
          <option value="Pending">Due Pending Only</option>
          <option value="Partially Paid">Due Partially Paid Only</option>
          <option value="Paid">Paid Only</option>
          <option value="Upcoming">Upcoming (Scheduled Future)</option>
          <option value="All">All Records</option>
        </select>

        <button
          type="submit"
          className="px-6 py-3 rounded-xl bg-navy-800 text-white font-bold"
        >
          Filter
        </button>
      </form>

      {/* Summary Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-700 font-semibold">
          Showing {fees.length} monthly fee record(s)
        </span>
        <span className="text-lg font-bold text-red-700">
          Total Balance Shown: {formatINR(totalOutstanding)}
        </span>
      </div>

      {/* Records */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600">
          Loading fee records...
        </div>
      ) : fees.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600">
          No fee records match this filter.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                <th className="p-4">Student</th>
                <th className="p-4">Month</th>
                <th className="p-4">Due Date</th>
                <th className="p-4">Fee</th>
                <th className="p-4">Paid</th>
                <th className="p-4">Balance</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm sm:text-base">
              {fees.map((fee) => (
                <tr key={fee.id} className="hover:bg-slate-50">
                  <td className="p-4">
                    <Link
                      to={`/students/${fee.student_id}`}
                      className="font-bold text-navy-900 hover:underline"
                    >
                      {fee.full_name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      Room {fee.room_number} &bull; {fee.mobile_number}
                    </p>
                  </td>
                  <td className="p-4 font-semibold">
                    {formatBillingMonth(fee.billing_month)}
                  </td>
                  <td className="p-4">{formatDateDDMMYYYY(fee.due_date)}</td>
                  <td className="p-4 font-medium">{formatINR(fee.total_fee)}</td>
                  <td className="p-4 text-emerald-700 font-medium">
                    {formatINR(fee.paid_amount)}
                  </td>
                  <td className="p-4 font-bold text-red-700">
                    {formatINR(fee.outstanding_balance)}
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusBadge(
                        fee.payment_status
                      )}`}
                    >
                      {fee.payment_status}
                    </span>
                  </td>
                  <td className="p-4 text-right space-x-2 whitespace-nowrap">
                    {fee.payment_status !== 'Paid' && (
                      <Link
                        to={`/payments?studentId=${fee.student_id}&feeId=${fee.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        Pay
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setAdjustingFee(fee)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adjustingFee && (
        <AdjustFeeModal
          fee={adjustingFee}
          onClose={() => setAdjustingFee(null)}
          onSave={handleAdjustFee}
        />
      )}
    </div>
  );
}
