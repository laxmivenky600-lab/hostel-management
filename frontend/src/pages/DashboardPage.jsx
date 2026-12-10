import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  IndianRupee,
  AlertCircle,
  PieChart,
  CalendarClock,
  UserPlus,
  Search,
  Wallet,
  Clock,
  FileSpreadsheet,
  RefreshCw
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR
} from '../utils/formatters.js';

function StatCard({ title, value, subtitle, icon: Icon, accent = 'navy' }) {
  const accentStyles = {
    navy: 'bg-navy-50 text-navy-800',
    green: 'bg-emerald-50 text-emerald-800',
    red: 'bg-red-50 text-red-800',
    amber: 'bg-amber-50 text-amber-800',
    blue: 'bg-blue-50 text-blue-800'
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-600 uppercase tracking-wide">
            {title}
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2">{value}</p>
          {subtitle && <p className="text-sm text-slate-600 mt-1">{subtitle}</p>}
        </div>
        <div className={`p-3 rounded-xl shrink-0 ${accentStyles[accent]}`}>
          <Icon className="w-6 h-6" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadSummary() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/dashboard/summary');
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard summary.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSummary();
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600 text-lg">
        Loading dashboard...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-red-800 space-y-3">
        <p className="font-bold text-lg">Could not load dashboard</p>
        <p>{error}</p>
        <button
          type="button"
          onClick={loadSummary}
          className="px-4 py-2 bg-navy-800 text-white rounded-xl font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  const stats = data?.stats || {};
  const upcoming = data?.upcomingPayments || [];
  const overdue = data?.overduePayments || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">
            Hostel Dashboard
          </h1>
          <p className="text-slate-600 text-base">
            Today: <span className="font-semibold">{formatDateDDMMYYYY(data?.asOfDate)}</span>{' '}
            &bull; Current Month:{' '}
            <span className="font-semibold">{formatBillingMonth(data?.currentMonth)}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={loadSummary}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Quick Actions */}
      <section aria-label="Quick Actions">
        <h2 className="text-lg font-bold text-navy-900 mb-3">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <Link
            to="/students?action=add"
            className="flex flex-col items-center justify-center gap-2 bg-navy-800 hover:bg-navy-700 text-white rounded-2xl p-4 font-bold text-center shadow-sm"
          >
            <UserPlus className="w-7 h-7" />
            <span>Add Student</span>
          </Link>
          <Link
            to="/students?focus=search"
            className="flex flex-col items-center justify-center gap-2 bg-white hover:bg-slate-50 text-navy-800 border-2 border-navy-200 rounded-2xl p-4 font-bold text-center shadow-sm"
          >
            <Search className="w-7 h-7" />
            <span>Search Student</span>
          </Link>
          <Link
            to="/payments"
            className="flex flex-col items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-2xl p-4 font-bold text-center shadow-sm"
          >
            <Wallet className="w-7 h-7" />
            <span>Record Payment</span>
          </Link>
          <Link
            to="/pending-fees"
            className="flex flex-col items-center justify-center gap-2 bg-white hover:bg-slate-50 text-red-700 border-2 border-red-200 rounded-2xl p-4 font-bold text-center shadow-sm"
          >
            <Clock className="w-7 h-7" />
            <span>View Pending Fees</span>
          </Link>
          <Link
            to="/reports"
            className="col-span-2 sm:col-span-1 flex flex-col items-center justify-center gap-2 bg-white hover:bg-slate-50 text-navy-800 border-2 border-slate-200 rounded-2xl p-4 font-bold text-center shadow-sm"
          >
            <FileSpreadsheet className="w-7 h-7" />
            <span>View Reports</span>
          </Link>
        </div>
      </section>

      {/* Statistics Cards */}
      <section aria-label="Statistics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          title="Active Students"
          value={stats.totalActiveStudents ?? 0}
          subtitle="Currently staying"
          icon={Users}
          accent="navy"
        />
        <StatCard
          title="Collected This Month"
          value={formatINR(stats.totalCollectedThisMonth)}
          subtitle={formatBillingMonth(data?.currentMonth)}
          icon={IndianRupee}
          accent="green"
        />
        <StatCard
          title="Total Pending Fees"
          value={formatINR(stats.totalPendingFees)}
          subtitle={`${stats.pendingRecordsCount ?? 0} unpaid/partial records`}
          icon={AlertCircle}
          accent="red"
        />
        <StatCard
          title="Partially Paid Fees"
          value={formatINR(stats.partiallyPaidFees)}
          subtitle={`${stats.partiallyPaidCount ?? 0} partial records`}
          icon={PieChart}
          accent="amber"
        />
        <StatCard
          title="Upcoming (Next 7 Days)"
          value={stats.upcomingPaymentsCount ?? 0}
          subtitle={`Total ${formatINR(stats.upcomingPaymentsTotal)}`}
          icon={CalendarClock}
          accent="blue"
        />
      </section>

      {/* Upcoming & Overdue Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Fee Payments */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-lg font-bold text-navy-900">
              Upcoming Fee Payments (Next 7 Days)
            </h2>
            <Link
              to="/pending-fees"
              className="text-sm font-semibold text-navy-700 hover:underline"
            >
              See All
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="p-6 text-slate-600 text-base">
              No fee due dates coming up in the next 7 days.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcoming.map((item) => (
                <div
                  key={item.fee_id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div>
                    <Link
                      to={`/students/${item.student_id}`}
                      className="font-bold text-navy-900 hover:underline text-base"
                    >
                      {item.full_name}
                    </Link>
                    <p className="text-sm text-slate-600">
                      Room {item.room_number} &bull; Due: {formatDateDDMMYYYY(item.due_date)} &bull;{' '}
                      {formatBillingMonth(item.billing_month)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-slate-900 text-base">
                      {formatINR(item.outstanding_balance)}
                    </span>
                    <Link
                      to={`/payments?studentId=${item.student_id}&feeId=${item.fee_id}`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-600"
                    >
                      Pay
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Overdue Fee Payments */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-lg font-bold text-red-800">
              Overdue Fee Payments ({stats.overduePaymentsCount ?? 0})
            </h2>
            <Link
              to="/pending-fees"
              className="text-sm font-semibold text-navy-700 hover:underline"
            >
              See All
            </Link>
          </div>
          {overdue.length === 0 ? (
            <p className="p-6 text-slate-600 text-base">
              Great! No overdue hostel fees right now.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {overdue.map((item) => (
                <div
                  key={item.fee_id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div>
                    <Link
                      to={`/students/${item.student_id}`}
                      className="font-bold text-navy-900 hover:underline text-base"
                    >
                      {item.full_name}
                    </Link>
                    <p className="text-sm text-slate-600">
                      Room {item.room_number} &bull; Due was{' '}
                      <span className="text-red-700 font-semibold">
                        {formatDateDDMMYYYY(item.due_date)}
                      </span>{' '}
                      &bull; {formatBillingMonth(item.billing_month)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-red-700 text-base">
                      {formatINR(item.outstanding_balance)}
                    </span>
                    <Link
                      to={`/payments?studentId=${item.student_id}&feeId=${item.fee_id}`}
                      className="px-3 py-1.5 rounded-lg bg-navy-800 text-white text-sm font-semibold hover:bg-navy-700"
                    >
                      Collect
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
