import React, { useState } from 'react';
import { X } from 'lucide-react';
import { formatDateDDMMYYYY, getTodayIstDate } from '../utils/formatters.js';

export default function RejoinModal({ student, onClose, onConfirm }) {
  const [rejoiningDate, setRejoiningDate] = useState(getTodayIstDate);
  const [roomNumber, setRoomNumber] = useState(student.room_number || '');
  const [monthlyFee, setMonthlyFee] = useState(String(student.monthly_fee ?? ''));
  const [reason, setReason] = useState('');
  const [enableWhatsapp, setEnableWhatsapp] = useState(false);
  const [enableVoiceCall, setEnableVoiceCall] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onConfirm(student.id, {
        rejoining_date: rejoiningDate,
        room_number: roomNumber,
        monthly_fee: Number(monthlyFee),
        reason,
        whatsapp_reminder: enableWhatsapp,
        voice_call_reminder: enableVoiceCall
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not reactivate student.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md my-8">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-emerald-800">
            Rejoin / Reactivate Student
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">
              {error}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 space-y-1">
            <p className="font-bold text-navy-900">
              {student.full_name} ({student.student_code})
            </p>
            <p>
              First Joined: <strong>{formatDateDDMMYYYY(student.joining_date)}</strong>
              {(student.latest_leaving_date || student.leaving_date) && (
                <>
                  {' '}
                  &bull; Left:{' '}
                  <strong>
                    {formatDateDDMMYYYY(
                      student.latest_leaving_date || student.leaving_date
                    )}
                  </strong>
                </>
              )}
            </p>
            <p className="text-xs text-slate-600">
              Reactivates the same student record, keeps all previous fees/payments
              intact, and starts a new monthly fee cycle from the rejoining date.
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              New Rejoining Date *
            </label>
            <input
              type="date"
              required
              value={rejoiningDate}
              onChange={(e) => setRejoiningDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Room Number *
              </label>
              <input
                type="text"
                required
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Monthly Fee (₹) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={monthlyFee}
                onChange={(e) => setMonthlyFee(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Note / Reason (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Returned for new semester"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
            />
          </div>

          <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs font-bold uppercase text-slate-500">
              Reminders (Optional)
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={enableWhatsapp}
                onChange={(e) => setEnableWhatsapp(e.target.checked)}
                className="w-4 h-4 accent-navy-800"
              />
              <span>Enable WhatsApp Fee Reminders</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={enableVoiceCall}
                onChange={(e) => setEnableVoiceCall(e.target.checked)}
                className="w-4 h-4 accent-navy-800"
              />
              <span>Enable Automated Voice Call Reminders</span>
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold"
            >
              {saving ? 'Reactivating...' : 'Confirm Rejoin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
