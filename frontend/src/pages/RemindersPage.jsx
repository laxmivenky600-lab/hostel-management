import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Send
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR
} from '../utils/formatters.js';

export default function RemindersPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingAll, setSendingAll] = useState(false);
  const [sendingFeeId, setSendingFeeId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadStatus() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/reminders/status');
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Could not load WhatsApp reminder status.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStatus();
  }, []);

  async function handleSendAllDue() {
    setSendingAll(true);
    setNotice('');
    setError('');
    try {
      const res = await apiRequest('/reminders/run-due', { method: 'POST' });
      setNotice(res.message);
      await loadStatus();
    } catch (err) {
      setError(err.message || 'Could not send reminders.');
      await loadStatus();
    } finally {
      setSendingAll(false);
    }
  }

  async function handleSendSingle(feeId) {
    setSendingFeeId(feeId);
    setNotice('');
    setError('');
    try {
      const res = await apiRequest(`/reminders/send/${feeId}`, { method: 'POST' });
      setNotice(res.message);
      await loadStatus();
    } catch (err) {
      setError(err.message || 'Could not send reminder.');
      await loadStatus();
    } finally {
      setSendingFeeId(null);
    }
  }

  const config = data?.config;
  const eligible = data?.eligibleFees || [];
  const logs = data?.logs || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">
            WhatsApp Fee Reminders
          </h1>
          <p className="text-slate-600">
            Automatic daily reminders at 8:30 AM for unpaid due fees (WhatsApp Cloud API).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/settings/voice-reminder"
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white border border-slate-300 text-navy-800 font-semibold hover:bg-slate-50"
          >
            Voice Reminder Settings
          </Link>
          <button
            type="button"
            onClick={handleSendAllDue}
            disabled={sendingAll || !config?.configured || eligible.length === 0}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold shadow-sm"
          >
            <Send className="w-4 h-4" />
            <span>{sendingAll ? 'Sending...' : 'Send Due Reminders Now'}</span>
          </button>
        </div>
      </div>

      {/* Configuration Banner */}
      {!loading && config && (
        <div
          className={`p-5 rounded-2xl border flex items-start gap-3 ${
            config.configured
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          {config.configured ? (
            <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5 text-emerald-700" />
          ) : (
            <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5 text-amber-700" />
          )}
          <div className="space-y-1">
            {config.configured ? (
              <>
                <p className="font-bold text-base">
                  WhatsApp Business Cloud API is Connected
                </p>
                <p className="text-sm">
                  API Version: <strong>{config.apiVersion}</strong> &bull; Mode:{' '}
                  <strong>
                    {config.useTemplate
                      ? `Template (${config.templateName})`
                      : 'Direct Text'}
                  </strong>
                </p>
              </>
            ) : (
              <>
                <p className="font-bold text-base">
                  WhatsApp Business Cloud API is Not Configured
                </p>
                <p className="text-sm">
                  No WhatsApp messages will be sent until you add{' '}
                  <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">
                    WHATSAPP_ACCESS_TOKEN
                  </code>{' '}
                  and{' '}
                  <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">
                    WHATSAPP_PHONE_NUMBER_ID
                  </code>{' '}
                  in <code className="font-mono">backend/.env</code> and restart the
                  backend server.
                </p>
              </>
            )}
          </div>
        </div>
      )}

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

      {/* Eligible Unpaid Due Fees */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-navy-900">
            Students Due for Reminder ({eligible.length})
          </h2>
          <span className="text-xs font-semibold text-slate-500">
            Includes previous unpaid months &bull; Paid months excluded automatically
          </span>
        </div>

        {loading ? (
          <p className="p-6 text-slate-600">Loading...</p>
        ) : eligible.length === 0 ? (
          <p className="p-6 text-slate-600">
            No students currently have due/overdue unpaid fees with WhatsApp enabled.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {eligible.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div>
                  <Link
                    to={`/students/${item.student_id}`}
                    className="font-bold text-navy-900 hover:underline text-base"
                  >
                    {item.full_name}
                  </Link>
                  <p className="text-sm text-slate-600">
                    Room {item.room_number} &bull; {item.mobile_number} &bull;{' '}
                    <strong>{formatBillingMonth(item.billing_month)}</strong> (Due{' '}
                    {formatDateDDMMYYYY(item.due_date)})
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-bold text-red-700 text-base">
                    {formatINR(item.outstanding_balance)}
                  </span>
                  {item.already_sent_today ? (
                    <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold">
                      Sent Today
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={sendingFeeId === item.id}
                      onClick={() => handleSendSingle(item.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-white text-sm font-bold"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>
                        {sendingFeeId === item.id ? 'Sending...' : 'Send Reminder'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Reminder History Logs */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-xl font-bold text-navy-900">Reminder History</h2>
        </div>

        {logs.length === 0 ? (
          <p className="p-6 text-slate-500">No reminder attempts logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Date</th>
                  <th className="p-4">Student</th>
                  <th className="p-4">Month</th>
                  <th className="p-4">Mobile</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="p-4 whitespace-nowrap">
                      {formatDateDDMMYYYY(log.reminder_date)}
                    </td>
                    <td className="p-4 font-bold text-navy-900">{log.full_name}</td>
                    <td className="p-4">{formatBillingMonth(log.billing_month)}</td>
                    <td className="p-4">{log.recipient_mobile}</td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          log.status === 'Sent'
                            ? 'bg-emerald-100 text-emerald-800'
                            : log.status === 'Not Configured'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="p-4 text-slate-600 max-w-md">
                      {log.error_message || log.message_preview}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
