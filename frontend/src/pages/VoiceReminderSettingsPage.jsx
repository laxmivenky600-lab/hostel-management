import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mic,
  Square,
  Play,
  Pause,
  RotateCcw,
  Save,
  Trash2,
  PhoneCall,
  CheckCircle2,
  AlertTriangle,
  Volume2,
  Send,
  ShieldCheck
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  formatBillingMonth,
  formatDateDDMMYYYY,
  formatINR
} from '../utils/formatters.js';

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds || 0)));
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4'
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export default function VoiceReminderSettingsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [draftBlob, setDraftBlob] = useState(null);
  const [draftUrl, setDraftUrl] = useState('');
  const [draftDuration, setDraftDuration] = useState(0);
  const [savedAudioUrl, setSavedAudioUrl] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);

  // Actions state
  const [savingAudio, setSavingAudio] = useState(false);
  const [deletingAudio, setDeletingAudio] = useState(false);
  const [togglingCalls, setTogglingCalls] = useState(false);
  const [testMobile, setTestMobile] = useState('');
  const [testingCall, setTestingCall] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState(null);
  const [runningDueCalls, setRunningDueCalls] = useState(false);
  const [callingFeeId, setCallingFeeId] = useState(null);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const startTimeRef = useRef(0);
  const audioRef = useRef(null);

  async function loadSavedAudioBlob() {
    try {
      const res = await fetch(`/api/voice-reminders/recording/audio?t=${Date.now()}`, {
        credentials: 'include'
      });
      if (!res.ok) {
        setSavedAudioUrl('');
        return;
      }
      const blob = await res.blob();
      setSavedAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch {
      setSavedAudioUrl('');
    }
  }

  async function loadSettings() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/voice-reminders/settings');
      setData(res.data);
      if (res.data?.settings?.recording_status === 'Saved') {
        await loadSavedAudioBlob();
      } else {
        setSavedAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return '';
        });
      }
    } catch (err) {
      setError(err.message || 'Could not load voice reminder settings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (draftUrl) URL.revokeObjectURL(draftUrl);
    };
  }, [draftUrl]);

  useEffect(() => {
    return () => {
      if (savedAudioUrl) URL.revokeObjectURL(savedAudioUrl);
    };
  }, [savedAudioUrl]);

  function stopTracks() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function handleStartRecording() {
    setError('');
    setNotice('');
    setIsPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(
        'Audio recording is not supported in this browser. Please use Chrome, Edge, or Android Chrome.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setError('Recording error occurred. Please try again.');
        stopTracks();
        setIsRecording(false);
        if (timerRef.current) clearInterval(timerRef.current);
      };

      recorder.onstop = () => {
        stopTracks();
        if (timerRef.current) clearInterval(timerRef.current);

        const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });

        if (blob.size === 0) {
          setError('Recorded audio was empty. Please speak into the microphone and try again.');
          return;
        }

        const objectUrl = URL.createObjectURL(blob);
        setDraftBlob(blob);
        setDraftUrl(objectUrl);
        setDraftDuration(elapsed);
      };

      startTimeRef.current = Date.now();
      setRecordingSeconds(0);
      setDraftBlob(null);
      if (draftUrl) {
        URL.revokeObjectURL(draftUrl);
        setDraftUrl('');
      }

      recorder.start(250);
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setRecordingSeconds(secs);
      }, 300);
    } catch (err) {
      stopTracks();
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError(
          'Microphone permission was denied. Please allow microphone access in your browser address bar and try again.'
        );
      } else if (err.name === 'NotFoundError') {
        setError('No microphone was found on this device.');
      } else {
        setError(err.message || 'Could not access microphone.');
      }
    }
  }

  function handleStopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }

  function handleDiscardDraft() {
    setIsPlaying(false);
    if (audioRef.current) audioRef.current.pause();
    if (draftUrl) URL.revokeObjectURL(draftUrl);
    setDraftBlob(null);
    setDraftUrl('');
    setDraftDuration(0);
    setRecordingSeconds(0);
  }

  async function handleSaveRecording() {
    if (!draftBlob) return;
    setSavingAudio(true);
    setError('');
    setNotice('');
    try {
      const formData = new FormData();
      const ext = (draftBlob.type || '').includes('ogg')
        ? 'ogg'
        : (draftBlob.type || '').includes('mp4')
        ? 'm4a'
        : 'webm';
      formData.append('audio', draftBlob, `voice-reminder.${ext}`);
      formData.append('duration_seconds', String(draftDuration));

      const res = await apiRequest('/voice-reminders/recording', {
        method: 'POST',
        body: formData,
        isFormData: true
      });

      setNotice(res.message || 'Voice recording saved.');
      handleDiscardDraft();
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Failed to save recording.');
    } finally {
      setSavingAudio(false);
    }
  }

  async function handleDeleteRecording() {
    setDeletingAudio(true);
    setError('');
    setNotice('');
    setIsPlaying(false);
    if (audioRef.current) audioRef.current.pause();
    try {
      const res = await apiRequest('/voice-reminders/recording', { method: 'DELETE' });
      setNotice(res.message || 'Recording deleted.');
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Could not delete recording.');
    } finally {
      setDeletingAudio(false);
    }
  }

  async function handleToggleVoiceCalls() {
    if (!data?.settings) return;
    setTogglingCalls(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest('/voice-reminders/settings/toggle', {
        method: 'PATCH',
        body: { enabled: !data.settings.voice_calls_enabled }
      });
      setNotice(res.message);
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Failed to update voice call setting.');
    } finally {
      setTogglingCalls(false);
    }
  }

  async function handleTestExotelConnection() {
    setTestingConnection(true);
    setConnectionResult(null);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest('/voice-reminders/test-connection', {
        method: 'POST'
      });
      setConnectionResult({ ok: true, message: res.message });
    } catch (err) {
      setConnectionResult({
        ok: false,
        message: err.message || 'Exotel connection test failed.'
      });
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleTestCall(e) {
    e.preventDefault();
    setTestingCall(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest('/voice-reminders/test-call', {
        method: 'POST',
        body: { mobile_number: testMobile }
      });
      setNotice(res.message);
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Test call failed.');
      await loadSettings();
    } finally {
      setTestingCall(false);
    }
  }

  async function handleRunDueVoiceCalls() {
    setRunningDueCalls(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest('/voice-reminders/run-due', { method: 'POST' });
      setNotice(res.message);
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Could not run due voice calls.');
      await loadSettings();
    } finally {
      setRunningDueCalls(false);
    }
  }

  async function handleCallSingleFee(feeId) {
    setCallingFeeId(feeId);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest(`/voice-reminders/call/${feeId}`, { method: 'POST' });
      setNotice(res.message);
      await loadSettings();
    } catch (err) {
      setError(err.message || 'Could not place voice call.');
      await loadSettings();
    } finally {
      setCallingFeeId(null);
    }
  }

  function handlePlayPause() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }

  const settings = data?.settings;
  const provider = data?.provider;
  const eligible = data?.eligibleFees || [];
  const logs = data?.logs || [];

  const activeAudioUrl = draftUrl || savedAudioUrl;
  const isDraftMode = Boolean(draftUrl);
  const isSaved = settings?.recording_status === 'Saved';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Settings &rarr; Voice Reminder
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">
            Voice Reminder Calls
          </h1>
          <p className="text-slate-600">
            Record your own voice message once. Students with unpaid dues will hear this
            message on automated reminder calls.
          </p>
        </div>

        <Link
          to="/reminders"
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-navy-800 font-semibold hover:bg-slate-50"
        >
          WhatsApp Reminders
        </Link>
      </div>

      {/* Provider Mode / Safety Banner */}
      {!loading && provider && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            !provider.isLiveActive
              ? 'bg-blue-50 border-blue-200 text-blue-950'
              : provider.configured
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            {provider.isLiveActive && provider.configured ? (
              <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5 text-amber-700" />
            )}
            <div className="text-sm space-y-1">
              <p className="font-bold text-base">
                Voice Provider: {provider.providerName}
              </p>
              {!provider.isLiveActive ? (
                <p>
                  Running in safe <strong>Mock Mode</strong> — zero real calls or charges
                  will occur. To enable live calls later, add Exotel credentials and set{' '}
                  <code className="bg-blue-100 px-1 rounded font-mono">
                    VOICE_PROVIDER_MODE=exotel
                  </code>{' '}
                  and{' '}
                  <code className="bg-blue-100 px-1 rounded font-mono">
                    VOICE_LIVE_ENABLED=true
                  </code>{' '}
                  in <code className="font-mono">backend/.env</code>.
                </p>
              ) : provider.configured ? (
                <p>
                  Exotel credentials configured. Retries per fee/day:{' '}
                  <strong>{provider.maxRetries}</strong>.
                </p>
              ) : (
                <p>
                  Missing Exotel credentials in{' '}
                  <code className="font-mono">backend/.env</code>:{' '}
                  <strong>{provider.missingCredentials.join(', ')}</strong>.
                </p>
              )}
              {connectionResult && (
                <p
                  className={`font-semibold pt-1 ${
                    connectionResult.ok ? 'text-emerald-800' : 'text-red-700'
                  }`}
                >
                  {connectionResult.message}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestExotelConnection}
            disabled={testingConnection}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-navy-900 font-bold text-sm hover:bg-slate-50 shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {testingConnection ? 'Checking...' : 'Test Exotel Connection'}
            </span>
          </button>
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

      {/* Status & Master Enable/Disable Row */}
      {!loading && settings && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Recording Status */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase text-slate-500">
              Recording Status
            </p>
            <div className="mt-2 flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-sm font-bold ${
                  isSaved
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {settings.recording_status}
              </span>
              {isSaved && settings.duration_seconds !== null && (
                <span className="text-sm text-slate-600 font-medium">
                  ({formatDuration(settings.duration_seconds)})
                </span>
              )}
            </div>
            {isSaved && settings.file_size_bytes && (
              <p className="text-xs text-slate-500 mt-2">
                Format: {String(settings.playback_format || 'audio').toUpperCase()} &bull;{' '}
                {Math.max(1, Math.round(settings.file_size_bytes / 1024))} KB
              </p>
            )}
          </div>

          {/* Automated Voice Call Enable / Disable */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">
                Automated Voice Calls
              </p>
              <p className="text-lg font-bold text-navy-900 mt-1">
                {settings.voice_calls_enabled ? 'Enabled' : 'Disabled'}
              </p>
            </div>
            <button
              type="button"
              disabled={togglingCalls || (!settings.voice_calls_enabled && !isSaved)}
              onClick={handleToggleVoiceCalls}
              className={`mt-3 w-full py-2.5 px-4 rounded-xl font-bold text-sm ${
                settings.voice_calls_enabled
                  ? 'bg-red-50 border border-red-200 text-red-700 hover:bg-red-100'
                  : 'bg-navy-800 hover:bg-navy-700 text-white disabled:opacity-50'
              }`}
            >
              {togglingCalls
                ? 'Updating...'
                : settings.voice_calls_enabled
                ? 'Disable Voice Calls'
                : 'Enable Voice Calls'}
            </button>
          </div>

          {/* Last Successful / Attempted Call Status */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase text-slate-500">
              Last Call Status
            </p>
            <p className="text-lg font-bold text-slate-900 mt-2">
              {settings.last_call_status || 'No calls yet'}
            </p>
            {settings.last_call_at && (
              <p className="text-xs text-slate-600 mt-1">
                At: {formatDateDDMMYYYY(settings.last_call_at)}
              </p>
            )}
            {settings.last_call_error && (
              <p className="text-xs text-red-700 mt-1">{settings.last_call_error}</p>
            )}
          </div>
        </div>
      )}

      {/* Main Two-Column Controls: Voice Recorder + Test Call */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Voice Recorder Panel */}
        <section className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-xl font-bold text-navy-900 flex items-center gap-2">
              <Mic className="w-5 h-5 text-navy-800" />
              <span>Voice Recording Panel</span>
            </h2>
            {isRecording && (
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-100 text-red-800 text-sm font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                Recording: {formatDuration(recordingSeconds)}
              </span>
            )}
          </div>

          <p className="text-sm text-slate-600">
            Example message: &ldquo;Namaste, this is a friendly reminder from the hostel
            office. Your monthly hostel fee is due. Please pay at your earliest
            convenience. Thank you.&rdquo;
          </p>

          {/* Record / Stop Controls */}
          <div className="flex flex-wrap gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-navy-800 hover:bg-navy-700 text-white font-bold shadow-sm"
              >
                <Mic className="w-5 h-5" />
                <span>{isSaved || isDraftMode ? 'Record New Voice' : 'Record Voice'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-red-700 hover:bg-red-600 text-white font-bold shadow-sm"
              >
                <Square className="w-5 h-5" />
                <span>Stop Recording ({formatDuration(recordingSeconds)})</span>
              </button>
            )}

            {isDraftMode && !isRecording && (
              <>
                <button
                  type="button"
                  onClick={handleSaveRecording}
                  disabled={savingAudio}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold shadow-sm"
                >
                  <Save className="w-5 h-5" />
                  <span>{savingAudio ? 'Saving...' : 'Save Recording'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartRecording}
                  className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Re-record</span>
                </button>
              </>
            )}

            {isSaved && !isDraftMode && !isRecording && (
              <button
                type="button"
                onClick={handleDeleteRecording}
                disabled={deletingAudio}
                className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl border border-red-200 text-red-700 font-semibold hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingAudio ? 'Deleting...' : 'Delete Recording'}</span>
              </button>
            )}
          </div>

          {/* Audio Preview Player */}
          {activeAudioUrl && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-navy-900">
                  <Volume2 className="w-4 h-4" />
                  <span>
                    {isDraftMode
                      ? `New Recording Preview (${formatDuration(draftDuration)}) — Not Saved Yet`
                      : `Saved Voice Reminder (${formatDuration(settings?.duration_seconds)})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-800 text-white text-sm font-bold hover:bg-navy-700"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Pause' : 'Play Preview'}</span>
                </button>
              </div>

              <audio
                ref={audioRef}
                src={activeAudioUrl}
                controls
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                className="w-full"
              />
            </div>
          )}
        </section>

        {/* Test Call Panel */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h2 className="text-xl font-bold text-navy-900 flex items-center gap-2">
            <PhoneCall className="w-5 h-5 text-emerald-700" />
            <span>Test Call (Admin Only)</span>
          </h2>
          <p className="text-sm text-slate-600">
            Plays your saved Telugu/voice recording on the admin&apos;s verified phone
            number only.
          </p>

          {provider?.hasAdminVerifiedPhone ? (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
              Verified Admin Phone:{' '}
              <strong className="font-mono">{provider.maskedAdminPhone}</strong>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Set <code className="font-mono font-bold">ADMIN_VERIFIED_PHONE</code> in{' '}
              <code className="font-mono">backend/.env</code> to enable test calls.
            </div>
          )}

          <form onSubmit={handleTestCall} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Confirm Verified Number (Optional)
              </label>
              <input
                type="tel"
                value={testMobile}
                onChange={(e) => setTestMobile(e.target.value)}
                placeholder={
                  provider?.maskedAdminPhone || 'Matches ADMIN_VERIFIED_PHONE'
                }
                className="w-full px-4 py-3 rounded-xl border border-slate-300"
              />
            </div>

            <button
              type="submit"
              disabled={testingCall || !isSaved || !provider?.hasAdminVerifiedPhone}
              className="w-full py-3.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2"
            >
              <PhoneCall className="w-4 h-4" />
              <span>{testingCall ? 'Calling...' : 'Call Admin Verified Phone'}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={runningDueCalls || !settings?.voice_calls_enabled || !isSaved}
              onClick={handleRunDueVoiceCalls}
              className="w-full py-3 px-4 rounded-xl bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 text-sm"
            >
              <Send className="w-4 h-4" />
              <span>
                {runningDueCalls ? 'Calling Due Students...' : 'Run Due Voice Calls Now'}
              </span>
            </button>
          </div>
        </section>
      </div>

      {/* Eligible Students Due for Voice Calls */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-xl font-bold text-navy-900">
            Eligible Students for Voice Call ({eligible.length})
          </h2>
          <span className="text-xs text-slate-500 font-semibold">
            Only unpaid fees &bull; Voice Call ON &bull; Consent ON
          </span>
        </div>

        {eligible.length === 0 ? (
          <p className="p-6 text-slate-600">
            No students are currently eligible for voice reminder calls.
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
                  <span className="font-bold text-red-700">
                    {formatINR(item.outstanding_balance)}
                  </span>
                  {item.already_called_today ? (
                    <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold">
                      Called Today
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        callingFeeId === item.id ||
                        !settings?.voice_calls_enabled ||
                        !isSaved
                      }
                      onClick={() => handleCallSingleFee(item.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-white text-sm font-bold"
                    >
                      <PhoneCall className="w-4 h-4" />
                      <span>{callingFeeId === item.id ? 'Calling...' : 'Call Now'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Voice Call History */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-xl font-bold text-navy-900">Voice Call History</h2>
        </div>

        {logs.length === 0 ? (
          <p className="p-6 text-slate-500">No voice calls logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 font-bold">
                  <th className="p-4">Date</th>
                  <th className="p-4">Student / Type</th>
                  <th className="p-4">Phone</th>
                  <th className="p-4">Provider Call ID</th>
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
                    <td className="p-4 font-bold text-navy-900">
                      {log.full_name || 'Admin Test Call'}
                      {log.billing_month && (
                        <p className="text-xs text-slate-500 font-normal">
                          {formatBillingMonth(log.billing_month)}
                        </p>
                      )}
                    </td>
                    <td className="p-4">{log.recipient_mobile}</td>
                    <td className="p-4 font-mono text-xs text-slate-600">
                      {log.provider_message_id || '—'}
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          log.status === 'Completed' || log.status === 'Sent'
                            ? 'bg-emerald-100 text-emerald-800'
                            : log.status === 'Not Configured'
                            ? 'bg-amber-100 text-amber-800'
                            : log.status === 'Queued' || log.status === 'Ringing'
                            ? 'bg-blue-100 text-blue-800'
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
