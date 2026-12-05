'use client';

import React, { useState, useRef } from 'react';
import { Mic, MicOff, Camera, ArrowUp, Loader2, Check, RotateCcw, AlertCircle } from 'lucide-react';
import { getMealTypeForLocalDate } from '@/lib/mealTime';

export function QuickLogBar({
  dateParam,
  onMealsLogged,
  onUndoMeals,
}) {
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [pendingJobs, setPendingJobs] = useState([]);
  const [toast, setToast] = useState(null); // { type: 'success'|'error', message, mealIds?: string[], retryText?: string }
  const fileInputRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = (nextToast, durationMs = 6000) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(nextToast);
    if (durationMs > 0) {
      toastTimerRef.current = setTimeout(() => setToast(null), durationMs);
    }
  };

  const submitTextInBackground = async (rawText) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const label = trimmed.length > 36 ? `${trimmed.slice(0, 36)}...` : trimmed;
    setPendingJobs((prev) => [...prev, { id: jobId, label }]);

    try {
      const res = await fetch('/api/quick-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          type: getMealTypeForLocalDate(),
          dateParam: dateParam || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to log meal');
      }

      const loggedMeals = data.meals || [];
      onMealsLogged?.(loggedMeals);

      const totalCals = loggedMeals.reduce((sum, m) => sum + (m.calories || 0), 0);
      const summaryMsg =
        loggedMeals.length === 1
          ? `Logged ${loggedMeals[0].name} (+${totalCals} kcal)`
          : `Logged ${loggedMeals.length} meals (+${totalCals} kcal)`;

      showToast({
        type: 'success',
        message: summaryMsg,
        mealIds: loggedMeals.map((m) => m.id),
      });
    } catch (err) {
      console.error('QuickLogBar text error:', err);
      showToast({
        type: 'error',
        message: 'Could not log that meal.',
        retryText: trimmed,
      });
    } finally {
      setPendingJobs((prev) => prev.filter((j) => j.id !== jobId));
    }
  };

  const submitPhotoInBackground = async (file) => {
    if (!file) return;

    const jobId = `photo_${Date.now()}`;
    setPendingJobs((prev) => [...prev, { id: jobId, label: 'meal photo' }]);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', getMealTypeForLocalDate());
      if (dateParam) formData.append('dateParam', dateParam);
      if (text.trim()) {
        formData.append('caption', text.trim());
        setText('');
      }

      const res = await fetch('/api/quick-log', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to analyze photo');
      }

      const loggedMeals = data.meals || [];
      onMealsLogged?.(loggedMeals);

      const totalCals = loggedMeals.reduce((sum, m) => sum + (m.calories || 0), 0);
      showToast({
        type: 'success',
        message: `Logged ${loggedMeals[0]?.name || 'photo'} (+${totalCals} kcal)`,
        mealIds: loggedMeals.map((m) => m.id),
      });
    } catch (err) {
      console.error('QuickLogBar photo error:', err);
      showToast({
        type: 'error',
        message: 'Could not analyze meal photo.',
      });
    } finally {
      setPendingJobs((prev) => prev.filter((j) => j.id !== jobId));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const toSend = text;
    setText('');
    submitTextInBackground(toSend);
  };

  const handleToggleVoice = () => {
    if (isRecording) {
      setIsRecording(false);
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast({
        type: 'error',
        message: 'Voice dictation is not supported in this browser.',
      }, 3500);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'en-US';

      recognition.onstart = () => setIsRecording(true);
      recognition.onend = () => setIsRecording(false);
      recognition.onerror = () => setIsRecording(false);

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          // Fire-and-forget: immediately log spoken meal
          submitTextInBackground(transcript);
        }
      };

      recognition.start();
    } catch (err) {
      console.error(err);
      setIsRecording(false);
    }
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) submitPhotoInBackground(file);
  };

  const handleUndo = async () => {
    if (!toast?.mealIds?.length) return;
    const idsToUndo = toast.mealIds;
    setToast(null);
    await onUndoMeals?.(idsToUndo);
  };

  return (
    <div className="fixed inset-x-0 bottom-14 z-30 max-w-md mx-auto px-3 pb-2 pointer-events-none">
      {/* Background activity & confirmation pill */}
      {(pendingJobs.length > 0 || toast) && (
        <div className="mb-1.5 flex flex-col gap-1 pointer-events-auto">
          {pendingJobs.map((job) => (
            <div
              key={job.id}
              className="px-3 py-1.5 rounded-xl bg-[#151312]/95 dark:bg-[#1f1c1a]/95 text-[#faf7f5] border border-[#282422] shadow-md flex items-center gap-2 text-[11px]"
            >
              <Loader2 className="w-3.5 h-3.5 text-[#10b981] animate-spin shrink-0" />
              <span className="truncate">Logging &ldquo;{job.label}&rdquo;...</span>
            </div>
          ))}

          {toast && (
            <div
              className={`px-3 py-1.5 rounded-xl border shadow-md flex items-center justify-between gap-2 text-[11px] ${
                toast.type === 'success'
                  ? 'bg-[#064e3b]/95 text-[#ecfdf5] border-[#10b981]/40'
                  : 'bg-[#450a0a]/95 text-[#fef2f2] border-red-500/40'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {toast.type === 'success' ? (
                  <Check className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                )}
                <span className="truncate font-medium">{toast.message}</span>
              </div>

              {toast.type === 'success' && toast.mealIds?.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndo}
                  className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white font-semibold flex items-center gap-1 shrink-0 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Undo
                </button>
              )}

              {toast.type === 'error' && toast.retryText && (
                <button
                  type="button"
                  onClick={() => {
                    const retry = toast.retryText;
                    setToast(null);
                    submitTextInBackground(retry);
                  }}
                  className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white font-semibold shrink-0 transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Fire-and-forget Quick Bar */}
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/95 dark:bg-[#1a1715]/95 backdrop-blur-md border border-[#e4dfd7] dark:border-[#2e2926] shadow-lg"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Quick log or brain dump (e.g. eggs & toast)..."
          aria-label="Quick log meal"
          className="flex-1 min-w-0 bg-transparent px-2.5 py-1.5 text-xs text-[#1c1917] dark:text-[#ede9e6] placeholder-[#a8a29e] focus:outline-none"
        />

        <button
          type="button"
          onClick={handleToggleVoice}
          className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
            isRecording
              ? 'bg-red-500 text-white animate-pulse'
              : 'text-[#78716c] dark:text-[#8e8680] hover:bg-[#f7f5f0] dark:hover:bg-[#282422]'
          }`}
          title={isRecording ? 'Stop listening' : 'Speak meal to log instantly'}
          aria-label="Voice quick log"
        >
          {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#78716c] dark:text-[#8e8680] hover:text-[#10b981] hover:bg-[#f7f5f0] dark:hover:bg-[#282422] transition-colors shrink-0"
          title="Snap or pick food photo to log instantly"
          aria-label="Photo quick log"
        >
          <Camera className="w-4 h-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoChange}
          className="hidden"
        />

        <button
          type="submit"
          disabled={!text.trim()}
          className="w-8 h-8 rounded-xl bg-[#10b981] disabled:bg-[#e4dfd7] dark:disabled:bg-[#282422] text-[#0e0d0c] disabled:text-[#a8a29e] flex items-center justify-center active:scale-95 transition-all shrink-0"
          title="Log immediately in background"
          aria-label="Send quick log"
        >
          <ArrowUp className="w-4 h-4 stroke-[2.5]" />
        </button>
      </form>
    </div>
  );
}
