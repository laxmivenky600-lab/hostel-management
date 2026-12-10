import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  UserPlus,
  Search,
  Edit3,
  UserX,
  UserCheck,
  Phone,
  BedDouble,
  Eye,
  MessageSquare,
  PhoneCall,
  Download,
  Upload
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { formatDateDDMMYYYY, formatINR } from '../utils/formatters.js';
import StudentFormModal from '../components/StudentFormModal.jsx';
import MarkLeftModal from '../components/MarkLeftModal.jsx';
import RejoinModal from '../components/RejoinModal.jsx';

export default function StudentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [showAddModal, setShowAddModal] = useState(
    searchParams.get('action') === 'add'
  );
  const [editingStudent, setEditingStudent] = useState(null);
  const [leavingStudent, setLeavingStudent] = useState(null);
  const [rejoiningStudent, setRejoiningStudent] = useState(null);

  const searchInputRef = useRef(null);
  const importInputRef = useRef(null);

  async function loadStudents(q = search, st = statusFilter) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ search: q, status: st });
      const res = await apiRequest(`/students?${params.toString()}`);
      setStudents(res.data.students || []);
    } catch (err) {
      setError(err.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadStudents(search, statusFilter);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, statusFilter]);

  useEffect(() => {
    if (searchParams.get('focus') === 'search' && searchInputRef.current) {
      searchInputRef.current.focus();
    }
    if (searchParams.get('action') === 'add') {
      setShowAddModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    loadStudents(search, statusFilter);
  }

  async function handleCreateStudent(payload) {
    const res = await apiRequest('/students', { method: 'POST', body: payload });
    setNotice(res.message || 'Student added.');
    await loadStudents(search, statusFilter);
  }

  async function handleUpdateStudent(payload) {
    const res = await apiRequest(`/students/${editingStudent.id}`, {
      method: 'PUT',
      body: payload
    });
    setNotice(res.message || 'Student updated.');
    await loadStudents(search, statusFilter);
  }

  async function handleMarkLeft(studentId, payload) {
    const res = await apiRequest(`/students/${studentId}/leave`, {
      method: 'PATCH',
      body: payload
    });
    setNotice(res.message || 'Student marked as Left.');
    await loadStudents(search, statusFilter);
  }

  async function handleRejoinStudent(studentId, payload) {
    const res = await apiRequest(`/students/${studentId}/rejoin`, {
      method: 'PATCH',
      body: payload
    });
    setNotice(res.message || 'Student reactivated.');
    await loadStudents(search, statusFilter);
  }

  async function handleToggleWhatsapp(student) {
    try {
      const res = await apiRequest(`/students/${student.id}/whatsapp`, {
        method: 'PATCH',
        body: { enabled: !student.whatsapp_reminder }
      });
      setNotice(res.message);
      await loadStudents(search, statusFilter);
    } catch (err) {
      setError(err.message || 'Failed to update WhatsApp setting.');
    }
  }

  async function handleToggleVoiceCall(student) {
    try {
      const res = await apiRequest(`/students/${student.id}/voice-call`, {
        method: 'PATCH',
        body: { enabled: !student.voice_call_reminder }
      });
      setNotice(res.message);
      await loadStudents(search, statusFilter);
    } catch (err) {
      setError(err.message || 'Failed to update Voice Call setting.');
    }
  }

  async function handleExportExcel() {
    try {
      const res = await fetch('/api/excel/students/export', {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hostel-students-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Could not export Excel file.');
    }
  }

  async function handleImportExcel(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest('/excel/students/import', {
        method: 'POST',
        body: formData,
        isFormData: true
      });
      setNotice(res.message || 'Students imported.');
      await loadStudents(search, statusFilter);
    } catch (err) {
      setError(err.message || 'Import failed.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Students</h1>
          <p className="text-slate-600">
            Manage hostel students, rooms, fees, and WhatsApp reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleImportExcel}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50"
          >
            <Upload className="w-4 h-4" />
            <span>Import Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-800 hover:bg-navy-700 text-white font-bold shadow-sm"
          >
            <UserPlus className="w-5 h-5" />
            <span>Add Student</span>
          </button>
        </div>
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

      {/* Search & Filter Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            ref={searchInputRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, phone number, or room..."
            className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-600"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-3 rounded-xl border border-slate-300 bg-white font-semibold text-slate-800"
        >
          <option value="Active">Active Students</option>
          <option value="Left">Left / Inactive</option>
          <option value="All">All Students</option>
        </select>

        <button
          type="submit"
          className="px-6 py-3 rounded-xl bg-navy-800 hover:bg-navy-700 text-white font-bold"
        >
          Search
        </button>
      </form>

      {/* Students List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600">
          Loading students...
        </div>
      ) : students.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-600">
          No students found. Click <strong>Add Student</strong> to get started.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {students.map((student) => (
            <div
              key={student.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        to={`/students/${student.id}`}
                        className="text-xl font-bold text-navy-900 hover:underline"
                      >
                        {student.full_name}
                      </Link>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {student.student_code}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-slate-600 mt-1 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="w-4 h-4" /> Room {student.room_number}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-4 h-4" /> {student.mobile_number}
                      </span>
                    </div>
                  </div>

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

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 text-sm bg-slate-50 rounded-xl p-3">
                  <div>
                    <p className="text-slate-500 text-xs">
                      {student.rejoining_date && student.status === 'Active'
                        ? 'Rejoined (Orig. Join)'
                        : 'Joined'}
                    </p>
                    <p className="font-semibold text-slate-900">
                      {student.rejoining_date && student.status === 'Active'
                        ? `${formatDateDDMMYYYY(student.rejoining_date)}`
                        : formatDateDDMMYYYY(student.joining_date)}
                    </p>
                    {student.rejoining_date && student.status === 'Active' && (
                      <p className="text-[11px] text-slate-500">
                        First: {formatDateDDMMYYYY(student.joining_date)}
                      </p>
                    )}
                    {student.status === 'Left' &&
                      (student.latest_leaving_date || student.leaving_date) && (
                        <p className="text-[11px] text-red-700 font-semibold">
                          Left:{' '}
                          {formatDateDDMMYYYY(
                            student.latest_leaving_date || student.leaving_date
                          )}
                        </p>
                      )}
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Monthly Fee</p>
                    <p className="font-bold text-navy-900">
                      {formatINR(student.monthly_fee)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Outstanding</p>
                    <p
                      className={`font-bold ${
                        Number(student.total_outstanding) > 0
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(student.total_outstanding)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {student.status === 'Active' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleWhatsapp(student)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        student.whatsapp_reminder
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      WhatsApp: {student.whatsapp_reminder ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVoiceCall(student)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        student.voice_call_reminder
                          ? 'bg-blue-50 border-blue-200 text-blue-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      Voice Call: {student.voice_call_reminder ? 'ON' : 'OFF'}
                    </button>
                  </div>
                ) : (
                  <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">
                    Reminders stopped (Inactive)
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/students/${student.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-800 text-sm font-semibold hover:bg-navy-100"
                  >
                    <Eye className="w-4 h-4" />
                    Profile &amp; Fees
                  </Link>
                  {student.status === 'Active' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditingStudent(student)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                      >
                        <Edit3 className="w-4 h-4" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeavingStudent(student)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50"
                      >
                        <UserX className="w-4 h-4" />
                        Mark as Left
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRejoiningStudent(student)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-bold"
                    >
                      <UserCheck className="w-4 h-4" />
                      Rejoin / Reactivate
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAddModal && (
        <StudentFormModal
          onClose={() => setShowAddModal(false)}
          onSave={handleCreateStudent}
        />
      )}

      {editingStudent && (
        <StudentFormModal
          student={editingStudent}
          onClose={() => setEditingStudent(null)}
          onSave={handleUpdateStudent}
        />
      )}

      {leavingStudent && (
        <MarkLeftModal
          student={leavingStudent}
          onClose={() => setLeavingStudent(null)}
          onConfirm={handleMarkLeft}
        />
      )}

      {rejoiningStudent && (
        <RejoinModal
          student={rejoiningStudent}
          onClose={() => setRejoiningStudent(null)}
          onConfirm={handleRejoinStudent}
        />
      )}
    </div>
  );
}
