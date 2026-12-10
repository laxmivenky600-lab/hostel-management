import React, { useState } from 'react';
import { X } from 'lucide-react';
import { getTodayIstDate } from '../utils/formatters.js';

export default function MarkLeftModal({ student, onClose, onConfirm }) {
  const [leavingDate, setLeavingDate] = useState(getTodayIstDate);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onConfirm(student.id, { leaving_date: leavingDate, reason });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to mark student as Left.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-red-800">Mark Student as Left</h2>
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

          <p className="text-slate-700 text-base">
            Mark <span className="font-bold">{student.full_name}</span> (Room{' '}
            {student.room_number}) as Left? Future monthly fees and reminders will stop,
            while all past records and unpaid dues remain preserved.
          </p>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Leaving Date *
            </label>
            <input
              type="date"
              required
              value={leavingDate}
              onChange={(e) => setLeavingDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Reason (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Semester break / Completed course"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
            />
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
              className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-600 disabled:opacity-60 text-white font-bold"
            >
              {saving ? 'Updating...' : 'Confirm Left'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
