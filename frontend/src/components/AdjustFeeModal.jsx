import React, { useState } from 'react';
import { X } from 'lucide-react';
import { formatBillingMonth } from '../utils/formatters.js';

export default function AdjustFeeModal({ fee, onClose, onSave }) {
  const [totalFee, setTotalFee] = useState(String(fee.total_fee));
  const [dueDate, setDueDate] = useState(String(fee.due_date).slice(0, 10));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(fee.id, {
        total_fee: Number(totalFee),
        due_date: dueDate,
        reason
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not update fee record.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-navy-900">
            Correct Monthly Fee ({formatBillingMonth(fee.billing_month)})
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

          <p className="text-sm text-slate-600">
            Student: <strong className="text-slate-900">{fee.full_name}</strong> &bull;
            Already Paid: <strong>₹{fee.paid_amount}</strong>
          </p>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Total Monthly Fee (₹) *
            </label>
            <input
              type="number"
              required
              min={fee.paid_amount || 1}
              step="0.01"
              value={totalFee}
              onChange={(e) => setTotalFee(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Due Date *
            </label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Reason for Change *
            </label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Discount for 10 days absence / Room change"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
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
              className="px-5 py-2.5 rounded-xl bg-navy-800 hover:bg-navy-700 disabled:opacity-60 text-white font-bold"
            >
              {saving ? 'Saving...' : 'Save Correction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
