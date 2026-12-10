import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Phone,
  BedDouble,
  Calendar,
  IndianRupee,
  MessageSquare,
  PhoneCall,
  UserX,
  UserCheck,
  History
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR
} from '../utils/formatters.js';
import MarkLeftModal from '../components/MarkLeftModal.jsx';
import RejoinModal from '../components/RejoinModal.jsx';

function getOrdinalSuffix(day) {
  if (day >= 11 && day <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export default function StudentProfilePage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showRejoinModal, setShowRejoinModal] = useState(false);

  async function loadHistory() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/students/${id}/history`);
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Could not load student fee history.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHistory();
  }, [id]);

  async function handleMarkLeft(studentId, payload) {
    const res = await apiRequest(`/students/${studentId}/leave`, {
      method: 'PATCH',
      body: payload
    });
    setNotice(res.message || 'Student marked as Left.');
    await loadHistory();
  }

  async function handleRejoin(studentId, payload) {
    const res = await apiRequest(`/students/${studentId}/rejoin`, {
      method: 'PATCH',
      body: payload
    });
    setNotice(res.message || 'Student reactivated.');
    await loadHistory();
  }

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600">
        Loading student profile...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-red-800">
        {error || 'Student not found.'}
      </div>
    );
  }

  const {
    student,
    totals,
    monthlyFees,
    payments,
    adjustments,
    statusHistory = []
  } = data;
  const effectiveCycleDate = student.rejoining_date || student.joining_date;
  const joinDay = Number(String(effectiveCycleDate).slice(8, 10));

  function badgeColor(st) {
    if (st === 'Paid') return 'bg-emerald-100 text-emerald-800';
    if (st === 'Partially Paid') return 'bg-amber-100 text-amber-800';
    return 'bg-red-100 text-red-800';
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link
          to="/students"
          className="inline-flex items-center gap-2 text-navy-800 font-semibold hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Students
        </Link>

        {student.status === 'Active' ? (
          <button
            type="button"
            onClick={() => setShowLeaveModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50"
          >
            <UserX className="w-4 h-4" />
            Mark as Left
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowRejoinModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold"
          >
            <UserCheck className="w-4 h-4" />
            Rejoin / Reactivate
          </button>
        )}
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
          {notice}
        </div>
      )}

      {/* Student Overview Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">
                {student.full_name}
              </h1>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                {student.student_code}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  student.status === 'Active'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {student.status}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-4 text-slate-700 text-sm sm:text-base">
              <span className="inline-flex items-center gap-1.5">
                <BedDouble className="w-4 h-4 text-navy-700" />
                Room <strong>{student.room_number}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-navy-700" />
                {student.mobile_number}
                {student.parent_mobile_number && ` (Parent: ${student.parent_mobile_number})`}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-navy-700" />
                First Joined: <strong>{formatDateDDMMYYYY(student.joining_date)}</strong>
                {student.rejoining_date &&
                  ` • Rejoined: ${formatDateDDMMYYYY(student.rejoining_date)}`}
                {student.leaving_date &&
                  ` • Left: ${formatDateDDMMYYYY(student.leaving_date)}`}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-navy-700" />
                WhatsApp:{' '}
                <strong>{student.whatsapp_reminder ? 'ON' : 'OFF'}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-navy-700" />
                Voice Call:{' '}
                <strong>
                  {student.voice_call_reminder ? 'ON' : 'OFF'}
                  {student.voice_call_consent ? '' : ' (No Consent)'}
                </strong>
              </span>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-xs uppercase text-slate-500 font-bold">
              Individual Due Date
            </p>
            <p className="text-lg font-bold text-navy-900">
              Every {getOrdinalSuffix(joinDay)} of month
            </p>
            {student.rejoining_date && (
              <p className="text-xs text-slate-500">
                Cycle active since rejoin ({formatDateDDMMYYYY(student.rejoining_date)})
              </p>
            )}
            <p className="text-sm text-slate-600">
              Monthly Fee: <strong>{formatINR(student.monthly_fee)}</strong>
            </p>
          </div>
        </div>

        {/* Summary Totals */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-5 border-t border-slate-100">
          <div className="p-4 rounded-xl bg-slate-50">
            <p className="text-xs font-bold uppercase text-slate-500">Total Billed</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {formatINR(totals.totalFee)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50">
            <p className="text-xs font-bold uppercase text-emerald-700">Total Paid</p>
            <p className="text-2xl font-bold text-emerald-800 mt-1">
              {formatINR(totals.totalPaid)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-red-50">
            <p className="text-xs font-bold uppercase text-red-700">
              Total Outstanding
            </p>
            <p className="text-2xl font-bold text-red-800 mt-1">
              {formatINR(totals.totalOutstanding)}
            </p>
            {student.rejoining_date && totals.previousStayOutstanding > 0 && (
              <p className="text-xs text-red-700 mt-1">
                Previous Stay: {formatINR(totals.previousStayOutstanding)} &bull; Current
                Stay: {formatINR(totals.currentStayOutstanding)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Stay & Status History */}
      {statusHistory.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <History className="w-5 h-5 text-navy-800" />
            <h2 className="text-xl font-bold text-navy-900">Stay &amp; Status History</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {statusHistory.map((ev) => (
              <div
                key={ev.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      ev.event_type === 'Joined'
                        ? 'bg-navy-100 text-navy-800'
                        : ev.event_type === 'Rejoined'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {ev.event_type}
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatDateDDMMYYYY(ev.event_date)}
                  </span>
                </div>
                <span className="text-sm text-slate-600">{ev.reason || '—'}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Month-Wise Fee History */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-navy-900">Month-Wise Fee History</h2>
          {totals.totalOutstanding > 0 && (
            <Link
              to={`/payments?studentId=${student.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-bold"
            >
              <IndianRupee className="w-4 h-4" />
              Record Payment
            </Link>
          )}
        </div>

        {monthlyFees.length === 0 ? (
          <p className="p-6 text-slate-500">No monthly fee records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Month</th>
                  <th className="p-4">Due Date</th>
                  <th className="p-4">Fee</th>
                  <th className="p-4">Paid</th>
                  <th className="p-4">Balance</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyFees.map((fee) => (
                  <tr key={fee.id}>
                    <td className="p-4 font-bold text-navy-900">
                      <span>{formatBillingMonth(fee.billing_month)}</span>
                      {student.rejoining_date && (
                        <span
                          className={`ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            fee.stay_period === 'Before Rejoin'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {fee.stay_period === 'Before Rejoin'
                            ? 'Previous Stay'
                            : 'After Rejoin'}
                        </span>
                      )}
                    </td>
                    <td className="p-4">{formatDateDDMMYYYY(fee.due_date)}</td>
                    <td className="p-4 font-medium">{formatINR(fee.total_fee)}</td>
                    <td className="p-4 font-medium text-emerald-700">
                      {formatINR(fee.paid_amount)}
                    </td>
                    <td className="p-4 font-bold text-red-700">
                      {formatINR(fee.outstanding_balance)}
                    </td>
                    <td className="p-4">
                      {fee.is_upcoming ? (
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                          Scheduled (Upcoming)
                        </span>
                      ) : (
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${badgeColor(
                            fee.payment_status
                          )}`}
                        >
                          {fee.payment_status}
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      {fee.payment_status !== 'Paid' ? (
                        <Link
                          to={`/payments?studentId=${student.id}&feeId=${fee.id}`}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-600"
                        >
                          Pay Now
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400 font-semibold">
                          Cleared
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payment Transaction History */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-xl font-bold text-navy-900">Payment Transactions</h2>
        </div>
        {payments.length === 0 ? (
          <p className="p-6 text-slate-500">No payments recorded for this student yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Payment Date</th>
                  <th className="p-4">For Month</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4">Method</th>
                  <th className="p-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="p-4 font-medium">
                      {formatDateDDMMYYYY(p.payment_date)}
                    </td>
                    <td className="p-4 font-semibold">
                      {formatBillingMonth(p.billing_month)}
                    </td>
                    <td className="p-4 font-bold text-emerald-700">
                      {formatINR(p.amount)}
                    </td>
                    <td className="p-4">{p.payment_method}</td>
                    <td className="p-4 text-slate-600">{p.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Fee Adjustments History */}
      {adjustments.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-xl font-bold text-navy-900">Fee Correction Log</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {adjustments.map((adj) => (
              <div key={adj.id} className="p-4 text-sm text-slate-700">
                <p className="font-semibold text-navy-900">
                  {formatBillingMonth(adj.billing_month)}: Fee changed from{' '}
                  {formatINR(adj.old_total_fee)} to {formatINR(adj.new_total_fee)} (Due:{' '}
                  {formatDateDDMMYYYY(adj.old_due_date)} →{' '}
                  {formatDateDDMMYYYY(adj.new_due_date)})
                </p>
                <p className="text-slate-600 mt-0.5">
                  Reason: {adj.reason}{' '}
                  {adj.changed_by_name && `• By ${adj.changed_by_name}`}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {showLeaveModal && (
        <MarkLeftModal
          student={student}
          onClose={() => setShowLeaveModal(false)}
          onConfirm={handleMarkLeft}
        />
      )}

      {showRejoinModal && (
        <RejoinModal
          student={student}
          onClose={() => setShowRejoinModal(false)}
          onConfirm={handleRejoin}
        />
      )}
    </div>
  );
}
