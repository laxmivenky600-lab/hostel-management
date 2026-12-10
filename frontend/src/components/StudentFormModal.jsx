import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export default function StudentFormModal({ student, onClose, onSave }) {
  const isEditing = Boolean(student);
  const [form, setForm] = useState({
    student_code: '',
    full_name: '',
    mobile_number: '',
    parent_mobile_number: '',
    room_number: '',
    joining_date: new Date().toISOString().slice(0, 10),
    monthly_fee: '',
    whatsapp_reminder: true,
    voice_call_reminder: true,
    voice_call_consent: true,
    notes: ''
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (student) {
      setForm({
        student_code: student.student_code || '',
        full_name: student.full_name || '',
        mobile_number: student.mobile_number || '',
        parent_mobile_number: student.parent_mobile_number || '',
        room_number: student.room_number || '',
        joining_date: String(student.joining_date || '').slice(0, 10),
        monthly_fee: String(student.monthly_fee ?? ''),
        whatsapp_reminder: Boolean(student.whatsapp_reminder),
        voice_call_reminder:
          student.voice_call_reminder !== undefined
            ? Boolean(student.voice_call_reminder)
            : true,
        voice_call_consent:
          student.voice_call_consent !== undefined
            ? Boolean(student.voice_call_consent)
            : true,
        notes: student.notes || ''
      });
    }
  }, [student]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave({
        ...form,
        monthly_fee: Number(form.monthly_fee),
        status: student?.status || 'Active',
        leaving_date: student?.leaving_date || null
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save student.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg my-8">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-navy-900">
            {isEditing ? 'Edit Student Details' : 'Add New Student'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Student ID (Optional)
              </label>
              <input
                type="text"
                value={form.student_code}
                onChange={(e) => setForm({ ...form, student_code: e.target.value })}
                placeholder="Auto (e.g. HST-001)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Room Number *
              </label>
              <input
                type="text"
                required
                value={form.room_number}
                onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                placeholder="e.g. 101"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Student Full Name *
            </label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="e.g. Ramesh Kumar"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Mobile Number *
              </label>
              <input
                type="tel"
                required
                value={form.mobile_number}
                onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
                placeholder="10-digit mobile"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Parent Mobile (Optional)
              </label>
              <input
                type="tel"
                value={form.parent_mobile_number}
                onChange={(e) =>
                  setForm({ ...form, parent_mobile_number: e.target.value })
                }
                placeholder="Parent phone"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Joining Date *
              </label>
              <input
                type="date"
                required
                value={form.joining_date}
                onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
              <p className="text-xs text-slate-500 mt-1">
                Monthly due date will follow this day every month.
              </p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Monthly Hostel Fee (₹) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={form.monthly_fee}
                onChange={(e) => setForm({ ...form, monthly_fee: e.target.value })}
                placeholder="e.g. 5000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <p className="font-semibold text-slate-800 text-sm">
                WhatsApp Fee Reminders
              </p>
              <p className="text-xs text-slate-600">
                Send automatic WhatsApp messages to this student
              </p>
            </div>
            <input
              type="checkbox"
              checked={form.whatsapp_reminder}
              onChange={(e) =>
                setForm({ ...form, whatsapp_reminder: e.target.checked })
              }
              className="w-5 h-5 accent-navy-800"
            />
          </div>

          <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-slate-800 text-sm">
                  Automated Voice Call Reminders
                </p>
                <p className="text-xs text-slate-600">
                  Play your saved voice reminder via phone call when fees are due
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.voice_call_reminder}
                onChange={(e) =>
                  setForm({ ...form, voice_call_reminder: e.target.checked })
                }
                className="w-5 h-5 accent-navy-800"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 border-t border-slate-200">
              <input
                type="checkbox"
                checked={form.voice_call_consent}
                onChange={(e) =>
                  setForm({ ...form, voice_call_consent: e.target.checked })
                }
                className="w-4 h-4 accent-navy-800"
              />
              <span>Student/parent gave consent for automated fee calls (DND compliant)</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-navy-800 hover:bg-navy-700 disabled:opacity-60 text-white font-bold"
            >
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
