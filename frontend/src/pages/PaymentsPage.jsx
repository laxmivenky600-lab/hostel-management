import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Banknote,
  BedDouble,
  Check,
  CheckCircle2,
  Landmark,
  Phone,
  Search,
  Smartphone,
  X
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR,
  getTodayIstDate
} from '../utils/formatters.js';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `pay_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const PAYMENT_METHODS = [
  { id: 'Cash', label: 'Cash', icon: Banknote },
  { id: 'UPI', label: 'UPI', icon: Smartphone },
  { id: 'Bank Transfer', label: 'Bank Transfer', icon: Landmark }
];

export default function PaymentsPage() {
  const [searchParams] = useSearchParams();
  const initialStudentId = searchParams.get('studentId') || '';
  const initialFeeId = searchParams.get('feeId') || '';

  const [studentQuery, setStudentQuery] = useState('');
  const [students, setStudents] = useState([]);
  const [searchingStudents, setSearchingStudents] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState(null);

  const [monthlyFees, setMonthlyFees] = useState([]);
  const [upcomingFees, setUpcomingFees] = useState([]);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [loadingFees, setLoadingFees] = useState(false);
  const [selectedFeeId, setSelectedFeeId] = useState(initialFeeId);

  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayIstDate);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);

  const [recentPayments, setRecentPayments] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const searchRequestSeq = useRef(0);

  async function fetchStudents(query) {
    const reqId = ++searchRequestSeq.current;
    setSearchingStudents(true);
    try {
      const params = new URLSearchParams({
        status: 'All',
        ...(query.trim() ? { search: query.trim() } : { limit: '12' })
      });
      const res = await apiRequest(`/students?${params.toString()}`);
      if (reqId === searchRequestSeq.current) {
        setStudents(res.data.students || []);
      }
    } catch (err) {
      if (reqId === searchRequestSeq.current) {
        setError(err.message || 'Could not search students.');
      }
    } finally {
      if (reqId === searchRequestSeq.current) {
        setSearchingStudents(false);
      }
    }
  }

  async function loadRecentPayments() {
    try {
      const res = await apiRequest('/payments?limit=15');
      setRecentPayments(res.data.payments || []);
    } catch {
      // Keep page usable if recent list fails silently
    }
  }

  async function loadStudentFees(studentId, preferredFeeId = '') {
    if (!studentId) {
      setMonthlyFees([]);
      setUpcomingFees([]);
      setSelectedFeeId('');
      setAmount('');
      return;
    }

    setLoadingFees(true);
    try {
      const res = await apiRequest(`/students/${studentId}/history`);
      if (res.data.student) {
        setSelectedStudent(res.data.student);
      }

      const unpaidAll = (res.data.monthlyFees || [])
        .filter((f) => f.payment_status !== 'Paid' && Number(f.outstanding_balance) > 0)
        .sort((a, b) => String(a.billing_month).localeCompare(String(b.billing_month)));

      const dueUnpaid = unpaidAll.filter((f) => !f.is_upcoming);
      const futureUnpaid = unpaidAll.filter((f) => f.is_upcoming);

      setMonthlyFees(dueUnpaid);
      setUpcomingFees(futureUnpaid);

      const targetList = dueUnpaid.length > 0 ? dueUnpaid : futureUnpaid;
      if (dueUnpaid.length === 0 && futureUnpaid.length > 0 && preferredFeeId) {
        setShowUpcoming(true);
      }

      if (
        preferredFeeId &&
        unpaidAll.some((f) => String(f.id) === String(preferredFeeId))
      ) {
        const match = unpaidAll.find((f) => String(f.id) === String(preferredFeeId));
        if (match.is_upcoming) setShowUpcoming(true);
        setSelectedFeeId(String(match.id));
        setAmount(String(match.outstanding_balance));
      } else if (dueUnpaid.length > 0) {
        setSelectedFeeId(String(dueUnpaid[0].id));
        setAmount(String(dueUnpaid[0].outstanding_balance));
      } else if (targetList.length === 0) {
        setSelectedFeeId('');
        setAmount('');
      } else {
        setSelectedFeeId('');
        setAmount('');
      }
    } catch (err) {
      setError(err.message || 'Could not load pending months for this student.');
    } finally {
      setLoadingFees(false);
    }
  }

  useEffect(() => {
    loadRecentPayments();
    if (initialStudentId) {
      loadStudentFees(initialStudentId, initialFeeId);
    }
  }, [initialStudentId, initialFeeId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchStudents(studentQuery);
    }, 180);
    return () => clearTimeout(timer);
  }, [studentQuery]);

  const displayedFees = useMemo(
    () => (showUpcoming ? [...monthlyFees, ...upcomingFees] : monthlyFees),
    [monthlyFees, upcomingFees, showUpcoming]
  );

  const selectedFee = useMemo(
    () =>
      [...monthlyFees, ...upcomingFees].find(
        (f) => String(f.id) === String(selectedFeeId)
      ) || null,
    [monthlyFees, upcomingFees, selectedFeeId]
  );

  const previousBalance = selectedFee ? Number(selectedFee.outstanding_balance || 0) : 0;
  const numericAmount = Math.max(0, Number(amount || 0));
  const remainingBalance = Math.max(0, previousBalance - numericAmount);

  function handleSelectStudent(student) {
    setSelectedStudent(student);
    setSuccessMsg('');
    setError('');
    setShowUpcoming(false);
    loadStudentFees(student.id);
  }

  function handleSelectMonth(fee) {
    setSelectedFeeId(String(fee.id));
    setAmount(String(fee.outstanding_balance));
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!selectedStudent || !selectedFeeId) {
      setError('Please select a student and a pending month.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/payments', {
        method: 'POST',
        body: {
          student_id: Number(selectedStudent.id),
          monthly_fee_id: Number(selectedFeeId),
          amount: Number(amount),
          payment_date: paymentDate,
          payment_method: paymentMethod,
          notes,
          idempotency_key: idempotencyKey
        }
      });

      setSuccessMsg(res.message || 'Payment saved.');
      setNotes('');
      setIdempotencyKey(createIdempotencyKey());
      await Promise.all([
        loadStudentFees(selectedStudent.id),
        fetchStudents(studentQuery),
        loadRecentPayments()
      ]);
    } catch (err) {
      setError(err.message || 'Failed to save payment.');
      if (err.status !== 409) {
        setIdempotencyKey(createIdempotencyKey());
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Collect Fee</h1>
      </div>

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-3 font-semibold">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Quick Payment Card */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-6">
          {/* Student Search Bar */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => {
                  setStudentQuery(e.target.value);
                  setError('');
                }}
                placeholder="Search student by name, mobile number, or room..."
                className="w-full pl-12 pr-10 py-3.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-600 text-base"
              />
              {studentQuery && (
                <button
                  type="button"
                  onClick={() => setStudentQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Selected Student Banner or Search Results */}
            {selectedStudent && !studentQuery.trim() ? (
              <div className="p-4 rounded-xl border-2 border-navy-800 bg-navy-50 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-navy-900 text-lg">
                    {selectedStudent.full_name}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700 mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <BedDouble className="w-4 h-4 text-navy-700" />
                      Room {selectedStudent.room_number}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-4 h-4 text-navy-700" />
                      {selectedStudent.mobile_number}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudent(null);
                    setMonthlyFees([]);
                    setUpcomingFees([]);
                    setSelectedFeeId('');
                    setAmount('');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Change
                </button>
              </div>
            ) : (
              <div>
                {searchingStudents ? (
                  <p className="text-sm text-slate-500 py-2">Searching students...</p>
                ) : students.length === 0 ? (
                  <p className="text-sm text-slate-500 py-3 px-4 bg-slate-50 rounded-xl">
                    No matching students found.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {students.map((s) => {
                      const isSelected =
                        selectedStudent && String(selectedStudent.id) === String(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handleSelectStudent(s)}
                          className={`text-left p-3.5 rounded-xl border-2 transition ${
                            isSelected
                              ? 'border-navy-800 bg-navy-50'
                              : 'border-slate-200 bg-white hover:border-navy-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-navy-900 truncate">
                              {s.full_name}
                            </span>
                            {Number(s.total_outstanding) > 0 && (
                              <span className="text-xs font-bold text-red-700 shrink-0">
                                {formatINR(s.total_outstanding)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-slate-600 mt-1">
                            <span className="inline-flex items-center gap-1">
                              <BedDouble className="w-3.5 h-3.5" />
                              Room {s.room_number}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5" />
                              {s.mobile_number}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pending Monthly Fee Cards */}
          {selectedStudent && (
            <form onSubmit={handleSubmit} className="space-y-5 pt-2 border-t border-slate-100">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-sm font-bold uppercase tracking-wide text-slate-600">
                    Pending Months
                  </span>
                  {upcomingFees.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowUpcoming((prev) => !prev)}
                      className="text-xs font-semibold text-navy-700 hover:underline"
                    >
                      {showUpcoming
                        ? 'Hide Upcoming'
                        : `Show Upcoming (${upcomingFees.length})`}
                    </button>
                  )}
                </div>

                {loadingFees ? (
                  <p className="text-sm text-slate-500">Loading pending months...</p>
                ) : displayedFees.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                    No pending fees for {selectedStudent.full_name}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {displayedFees.map((fee) => {
                      const active = String(fee.id) === String(selectedFeeId);
                      return (
                        <button
                          key={fee.id}
                          type="button"
                          onClick={() => handleSelectMonth(fee)}
                          className={`text-left p-4 rounded-xl border-2 transition ${
                            active
                              ? 'border-navy-800 bg-navy-50 ring-2 ring-navy-800/15'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-navy-900 text-base flex items-center gap-1.5">
                              {active && (
                                <Check className="w-4 h-4 text-navy-800 shrink-0" />
                              )}
                              {formatBillingMonth(fee.billing_month)}
                            </span>
                            <span
                              className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                                fee.is_upcoming
                                  ? 'bg-blue-100 text-blue-800'
                                  : fee.payment_status === 'Partially Paid'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {fee.is_upcoming ? 'Scheduled' : fee.payment_status}
                            </span>
                          </div>
                          <p className="text-xl font-bold text-slate-900 mt-2">
                            {formatINR(fee.outstanding_balance)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedFee && (
                <>
                  {/* Large Amount Input & Payment Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                        Amount Received
                      </label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-500">
                          ₹
                        </span>
                        <input
                          type="number"
                          required
                          min="1"
                          max={selectedFee.outstanding_balance}
                          step="0.01"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          placeholder="0"
                          className="w-full pl-10 pr-4 py-3.5 rounded-xl border-2 border-slate-300 focus:border-navy-800 focus:outline-none text-2xl sm:text-3xl font-bold text-navy-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                        Payment Date
                      </label>
                      <input
                        type="date"
                        required
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full px-4 py-4 rounded-xl border-2 border-slate-300 focus:border-navy-800 focus:outline-none font-semibold text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Payment Method Cards */}
                  <div>
                    <span className="block text-sm font-bold uppercase tracking-wide text-slate-600 mb-2">
                      Payment Method
                    </span>
                    <div className="grid grid-cols-3 gap-3">
                      {PAYMENT_METHODS.map((method) => {
                        const Icon = method.icon;
                        const active = paymentMethod === method.id;
                        return (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() => setPaymentMethod(method.id)}
                            className={`flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl border-2 font-bold text-sm sm:text-base transition ${
                              active
                                ? 'border-navy-800 bg-navy-800 text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                            <span>{method.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Note */}
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional note (e.g. GPay ref or remarks)"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />

                  {/* Compact Payment Summary */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-3">
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">
                        Previous Balance
                      </p>
                      <p className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                        {formatINR(previousBalance)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">
                        Amount Received
                      </p>
                      <p className="text-base sm:text-lg font-bold text-emerald-700 mt-0.5">
                        {formatINR(numericAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">
                        Remaining Balance
                      </p>
                      <p className="text-base sm:text-lg font-bold text-red-700 mt-0.5">
                        {formatINR(remainingBalance)}
                      </p>
                    </div>
                  </div>

                  {/* Prominent Save Payment Button */}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-4 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold text-lg shadow-sm"
                  >
                    {submitting ? 'Saving Payment...' : 'Save Payment'}
                  </button>
                </>
              )}
            </form>
          )}
        </div>

        {/* Recent Payments Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-lg font-bold text-navy-900">Recent Payments</h2>
          </div>
          {recentPayments.length === 0 ? (
            <p className="p-5 text-slate-500 text-sm">No payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {recentPayments.map((p) => (
                <div key={p.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <Link
                      to={`/students/${p.student_id}`}
                      className="font-bold text-navy-900 hover:underline"
                    >
                      {p.full_name}
                    </Link>
                    <span className="font-bold text-emerald-700">
                      +{formatINR(p.amount)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {formatBillingMonth(p.billing_month)} &bull; {p.payment_method} &bull;{' '}
                    {formatDateDDMMYYYY(p.payment_date)}
                  </p>
                  {p.notes && (
                    <p className="text-xs text-slate-500 italic">{p.notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
