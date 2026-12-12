'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Flame,
  Clock,
  CheckCircle2,
  Sun,
  Moon,
  CalendarRange,
  FileText,
  ArrowUpRight,
} from 'lucide-react';
import { useTactileTheme } from '@/lib/useTheme';
import { buildWeeklyAnalysisPrompt, GEMINI_WEB_URL } from '@/lib/weeklyPrompt';

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function WeeklyAnalysisView({
  weekStartStr,
  prevWeekStr,
  nextWeekStr,
  weekRangeStr,
  isCurrentWeek,
  weeksAgo,
  recentWeeks = [],
  goals,
  summary,
  days = [],
  fastingLogs = [],
}) {
  const router = useRouter();
  const { isDark, toggleTheme } = useTactileTheme();

  const [customNote, setCustomNote] = useState('');
  const [includeItemBreakdown, setIncludeItemBreakdown] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [expandedDay, setExpandedDay] = useState(null);
  const [copiedMode, setCopiedMode] = useState(null); // 'copy' | 'gemini' | null

  const promptText = useMemo(
    () =>
      buildWeeklyAnalysisPrompt({
        weekRangeStr,
        goals,
        summary,
        days,
        fastingLogs,
        customNote,
        includeItemBreakdown,
      }),
    [weekRangeStr, goals, summary, days, fastingLogs, customNote, includeItemBreakdown]
  );

  const navigateToWeek = (targetWeekStartStr) => {
    setExpandedDay(null);
    setCopiedMode(null);
    if (recentWeeks[0] && targetWeekStartStr === recentWeeks[0].weekStartStr) {
      router.push('/weekly');
    } else {
      router.push(`/weekly?week=${targetWeekStartStr}`);
    }
  };

  const handleCopyOnly = async () => {
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setCopiedMode('copy');
      setTimeout(() => setCopiedMode((prev) => (prev === 'copy' ? null : prev)), 2800);
    }
  };

  const handleOpenInGemini = async () => {
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setCopiedMode('gemini');
      setTimeout(() => setCopiedMode((prev) => (prev === 'gemini' ? null : prev)), 5000);
    }
    window.open(GEMINI_WEB_URL, '_blank', 'noopener,noreferrer');
  };

  const weekTitle = isCurrentWeek
    ? 'This Week'
    : weeksAgo === 1
      ? 'Last Week'
      : `${weeksAgo} Weeks Ago`;

  const calDelta = summary.avgCalories - goals.calories;
  const proteinPct = Math.round((summary.avgProtein / (goals.protein || 1)) * 100);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col">
      {/* Sticky Tactile Header */}
      <header className="sticky top-0 z-30 bg-[#f7f5f0]/95 dark:bg-[#0e0d0c]/95 backdrop-blur-md border-b border-[#e4dfd7] dark:border-[#282422] px-4 pt-3 pb-2.5 transition-colors">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#10b981]/15 border border-[#10b981]/30 flex items-center justify-center text-[#10b981] shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold tracking-tight text-[#1c1917] dark:text-[#faf7f5] truncate">
                Weekly Analysis
              </h1>
              <p className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680] truncate">
                Mon – Sun • {weekRangeStr}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Week Prev / Current / Next Navigator */}
            <div className="flex items-center bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] rounded-lg p-0.5 shadow-xs">
              <button
                type="button"
                onClick={() => navigateToWeek(prevWeekStr)}
                className="p-1 rounded text-[#78716c] dark:text-[#8e8680] hover:text-[#1c1917] dark:hover:text-[#ede9e6] active:bg-black/5 dark:active:bg-white/5 transition-colors"
                aria-label="Previous week"
                title="Previous week"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => navigateToWeek(recentWeeks[0]?.weekStartStr || weekStartStr)}
                className="px-2 py-0.5 font-bold text-[11px] text-[#1c1917] dark:text-[#ede9e6] tracking-tight hover:text-[#10b981] transition-colors whitespace-nowrap"
                title={isCurrentWeek ? 'Current week' : 'Return to This Week'}
              >
                {weekTitle}
              </button>

              <button
                type="button"
                onClick={() => navigateToWeek(nextWeekStr)}
                disabled={isCurrentWeek}
                className="p-1 rounded text-[#78716c] dark:text-[#8e8680] hover:text-[#1c1917] dark:hover:text-[#ede9e6] active:bg-black/5 dark:active:bg-white/5 transition-colors disabled:opacity-30"
                aria-label="Next week"
                title="Next week"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="w-7 h-7 flex items-center justify-center rounded-lg bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] text-[#78716c] dark:text-[#8e8680] active:scale-90 transition-transform shadow-xs"
              aria-label="Toggle theme"
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-[#f59e0b]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#78716c]" />
              )}
            </button>
          </div>
        </div>

        {/* Quick Week Picker Pills (Monday - Sunday) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {recentWeeks.map((w) => {
            const active = w.weekStartStr === weekStartStr;
            return (
              <button
                key={w.weekStartStr}
                type="button"
                onClick={() => navigateToWeek(w.weekStartStr)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? 'bg-[#10b981] text-[#0e0d0c] shadow-xs'
                    : 'bg-white dark:bg-[#151312] text-[#78716c] dark:text-[#8e8680] border border-[#e4dfd7] dark:border-[#282422] hover:text-[#1c1917] dark:hover:text-[#ede9e6]'
                }`}
              >
                {w.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="px-4 pt-3 space-y-3">
        {/* Gemini Prompt Export Card */}
        <section className="bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] rounded-xl p-3.5 shadow-sm space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#1c1917] dark:text-[#faf7f5] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#10b981]" />
                Share with Gemini
              </h2>
              <p className="text-[11px] text-[#78716c] dark:text-[#8e8680] mt-0.5">
                Packages all {summary.totalMeals} meal{summary.totalMeals === 1 ? '' : 's'}, macros, sugar &amp; fasting data from Mon–Sun into an AI coach prompt.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#f7f5f0] dark:bg-[#0e0d0c] border border-[#e4dfd7] dark:border-[#282422] font-mono text-[10px] font-semibold text-[#78716c] dark:text-[#8e8680] shrink-0">
              {summary.loggedCount}/7 days
            </span>
          </div>

          {/* Optional Custom Context Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="weekly-custom-note"
              className="block text-[10px] font-bold uppercase tracking-wider text-[#78716c] dark:text-[#8e8680]"
            >
              Optional Note for Gemini
            </label>
            <input
              id="weekly-custom-note"
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g., Trained 4x this week, focus on fat loss & evening cravings..."
              className="w-full px-2.5 py-2 rounded-lg bg-[#f7f5f0] dark:bg-[#0e0d0c] border border-[#e4dfd7] dark:border-[#282422] text-xs text-[#1c1917] dark:text-[#ede9e6] placeholder:text-[#a8a29e] dark:placeholder:text-[#6b6560] focus:outline-none focus:border-[#10b981] transition-colors"
            />
          </div>

          {/* Detail Toggle */}
          <label className="flex items-center justify-between gap-2 text-[11px] text-[#78716c] dark:text-[#8e8680] cursor-pointer select-none">
            <span>Include individual meal component breakdowns</span>
            <input
              type="checkbox"
              checked={includeItemBreakdown}
              onChange={(e) => setIncludeItemBreakdown(e.target.checked)}
              className="accent-[#10b981] w-3.5 h-3.5 rounded"
            />
          </label>

          {/* Primary & Secondary Action Buttons */}
          <div className="grid grid-cols-1 gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleOpenInGemini}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#10b981] hover:bg-[#059669] active:scale-[0.99] text-[#0e0d0c] font-bold text-xs transition-all shadow-sm"
            >
              <Sparkles className="w-4 h-4" />
              <span>Copy Prompt &amp; Open Gemini</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyOnly}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#f7f5f0] dark:bg-[#0e0d0c] hover:border-[#10b981] border border-[#e4dfd7] dark:border-[#282422] text-[#1c1917] dark:text-[#ede9e6] font-semibold text-xs active:scale-[0.98] transition-all"
              >
                {copiedMode === 'copy' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10b981]" />
                    <span className="text-[#10b981]">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#78716c] dark:text-[#8e8680]" />
                    <span>Copy Prompt</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#f7f5f0] dark:bg-[#0e0d0c] hover:border-[#10b981] border border-[#e4dfd7] dark:border-[#282422] text-[#1c1917] dark:text-[#ede9e6] font-semibold text-xs active:scale-[0.98] transition-all"
              >
                <FileText className="w-3.5 h-3.5 text-[#78716c] dark:text-[#8e8680]" />
                <span>{showPreview ? 'Hide Prompt' : 'Preview'}</span>
                {showPreview ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#78716c]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#78716c]" />
                )}
              </button>
            </div>
          </div>

          {/* Feedback Banner when opening Gemini */}
          {copiedMode === 'gemini' && (
            <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#d1fae5] dark:bg-[#064e3b]/60 border border-[#a7f3d0] dark:border-[#047857] text-[11px] text-[#047857] dark:text-[#10b981] font-medium">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>
                Prompt copied! Paste it into Gemini (<span className="font-mono font-bold">Ctrl+V</span> / <span className="font-mono font-bold">⌘V</span>) to start your weekly review.
              </span>
            </div>
          )}

          {/* Collapsible Prompt Preview */}
          {showPreview && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[10px] font-mono text-[#78716c] dark:text-[#8e8680]">
                <span>Generated Prompt Preview</span>
                <span>{promptText.length.toLocaleString()} chars</span>
              </div>
              <pre className="max-h-64 overflow-y-auto p-2.5 rounded-lg bg-[#f7f5f0] dark:bg-[#0e0d0c] border border-[#e4dfd7] dark:border-[#282422] font-mono text-[10px] leading-relaxed text-[#1c1917] dark:text-[#ede9e6] whitespace-pre-wrap break-words select-all">
                {promptText}
              </pre>
            </div>
          )}
        </section>

        {/* Weekly KPI Summary Cards (2x2) */}
        <div className="grid grid-cols-2 gap-2">
          {/* Avg Intake */}
          <div className="bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-[#78716c] dark:text-[#8e8680] mb-1">
              <span className="flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#10b981]" /> Avg Intake
              </span>
            </div>
            <div className="font-mono text-lg font-extrabold text-[#1c1917] dark:text-[#faf7f5] tabular-nums leading-tight">
              {summary.avgCalories.toLocaleString()}
              <span className="text-[10px] font-normal text-[#78716c] dark:text-[#8e8680] ml-1">kcal</span>
            </div>
            <div
              className={`text-[10px] font-mono mt-0.5 tabular-nums ${
                calDelta > 0 ? 'text-[#ea580c]' : 'text-[#10b981]'
              }`}
            >
              {summary.loggedCount === 0
                ? 'No logs this week'
                : `${calDelta > 0 ? '+' : ''}${calDelta} vs ${goals.calories}`}
            </div>
          </div>

          {/* Avg Protein */}
          <div className="rounded-xl border border-[#a7f3d0] bg-[#ecfdf5] dark:border-[#065f46] dark:bg-[#064e3b]/50 p-3 shadow-xs">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-bold text-[#047857] dark:text-[#10b981] mb-1">
              <span>Avg Protein</span>
              <span className="font-mono tabular-nums">{proteinPct}%</span>
            </div>
            <div className="font-mono text-lg font-extrabold text-[#1c1917] dark:text-[#faf7f5] tabular-nums leading-tight">
              {summary.avgProtein}g
              <span className="text-[10px] font-normal text-[#78716c] dark:text-[#8e8680] ml-1">
                / {goals.protein}g
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#047857]/90 dark:text-[#10b981]/80 mt-0.5">
              {summary.proteinGoalHits}/{summary.loggedCount} days hit goal
            </div>
          </div>

          {/* Avg Fasting */}
          <div className="bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-[#78716c] dark:text-[#8e8680] mb-1">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#eab308]" /> Avg Fast
              </span>
            </div>
            <div className="font-mono text-lg font-extrabold text-[#1c1917] dark:text-[#faf7f5] tabular-nums leading-tight">
              {summary.avgFasting}h
            </div>
            <div className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680] mt-0.5">
              {summary.fastingDaysCount > 0
                ? `${summary.fastingGoalHits}/${summary.fastingDaysCount} days ≥${goals.fasting}h`
                : 'No fasting data'}
            </div>
          </div>

          {/* Sugar Compliance */}
          <div className="bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] rounded-xl p-3 shadow-xs">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-[#be123c] dark:text-[#fb7185] mb-1">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Sugar Cap
              </span>
            </div>
            <div className="font-mono text-lg font-extrabold text-[#1c1917] dark:text-[#faf7f5] tabular-nums leading-tight">
              {summary.sugarCompliantDays}/{summary.loggedCount}
              <span className="text-[10px] font-normal text-[#78716c] dark:text-[#8e8680] ml-1">days</span>
            </div>
            <div className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680] mt-0.5 tabular-nums">
              Avg {summary.avgSugar}g / {goals.sugar}g max
            </div>
          </div>
        </div>

        {/* Monday to Sunday Breakdown */}
        <section className="bg-white dark:bg-[#151312] border border-[#e4dfd7] dark:border-[#282422] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1c1917] dark:text-[#faf7f5] flex items-center gap-1.5">
              <CalendarRange className="w-3.5 h-3.5 text-[#10b981]" />
              Monday – Sunday Data
            </h2>
            <span className="font-mono text-[10px] text-[#78716c] dark:text-[#8e8680] tabular-nums">
              {summary.totalCalories.toLocaleString()} kcal total
            </span>
          </div>

          <div className="space-y-1.5">
            {days.map((day) => {
              const isExpanded = expandedDay === day.dateStr;
              const isOver = day.calories > goals.calories;
              const hasMeals = day.meals.length > 0;

              return (
                <div
                  key={day.dateStr}
                  className="rounded-lg bg-[#f7f5f0] dark:bg-[#0e0d0c] border border-[#e4dfd7] dark:border-[#282422] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedDay(isExpanded ? null : day.dateStr)}
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[#1c1917] dark:text-[#faf7f5]">
                          {day.shortDay}
                        </span>
                        <span className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680]">
                          {day.shortDate}
                        </span>
                        <span className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680]">
                          • {day.meals.length} {day.meals.length === 1 ? 'meal' : 'meals'}
                        </span>
                      </div>
                      {hasMeals && (
                        <div className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680] mt-0.5 tabular-nums">
                          <span className="text-[#10b981]">P:{Math.round(day.protein)}g</span> •{' '}
                          <span className="text-[#ea580c]">C:{Math.round(day.carbs)}g</span> •{' '}
                          <span className="text-[#eab308]">F:{Math.round(day.fat)}g</span> •{' '}
                          <span className="text-[#fb7185]">S:{Math.round(day.sugar)}g</span>
                          {day.fastingHours !== null && (
                            <span className="text-[#78716c] dark:text-[#8e8680]"> • {day.fastingHours}h fast</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono text-xs font-bold tabular-nums ${
                          !hasMeals
                            ? 'text-[#a8a29e] dark:text-[#6b6560]'
                            : isOver
                              ? 'text-[#ea580c]'
                              : 'text-[#10b981]'
                        }`}
                      >
                        {hasMeals ? `${day.calories.toLocaleString()} kcal` : '—'}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-[#78716c]" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#78716c]" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-2.5 pb-2.5 pt-1 border-t border-[#e4dfd7] dark:border-[#282422] space-y-1.5">
                      {!hasMeals ? (
                        <p className="text-[11px] text-[#78716c] dark:text-[#8e8680] py-1">
                          No meals logged on {day.dayName}.
                        </p>
                      ) : (
                        day.meals.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-start justify-between gap-2 text-[11px] py-1 border-b last:border-b-0 border-[#e4dfd7]/60 dark:border-[#282422]/60"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[#1c1917] dark:text-[#ede9e6] truncate">
                                {m.name}
                              </div>
                              <div className="text-[10px] font-mono text-[#78716c] dark:text-[#8e8680]">
                                {m.timeLabel} • <span className="capitalize">{m.type}</span> • P:{m.protein}g C:{m.carbs}g F:{m.fat}g S:{m.sugar}g
                              </div>
                            </div>
                            <span className="font-mono text-[11px] font-bold text-[#1c1917] dark:text-[#faf7f5] tabular-nums shrink-0">
                              {m.calories}
                            </span>
                          </div>
                        ))
                      )}
                      <div className="flex justify-end pt-1">
                        <Link
                          href={`/summary?date=${day.dateStr}`}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#10b981] hover:underline"
                        >
                          <span>Open Day Summary</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
