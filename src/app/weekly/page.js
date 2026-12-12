import prisma from "@/lib/prisma";
import { getUserGoals, DEFAULT_USER_ID } from "@/lib/goals";
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfDay,
  endOfDay,
  addDays,
  subDays,
  subWeeks,
  isSameDay,
  differenceInCalendarWeeks,
} from "date-fns";
import { WeeklyAnalysisView } from "@/components/WeeklyAnalysisView";

export const dynamic = "force-dynamic";

function parseDateParam(raw) {
  if (!raw || typeof raw !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number);
    const parsed = new Date(y, m - 1, d);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const fallback = new Date(raw);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export default async function WeeklyAnalysisPage({ searchParams }) {
  const userId = DEFAULT_USER_ID;
  const userGoals = await getUserGoals(userId);
  const goals = {
    calories: userGoals.calories,
    protein: userGoals.protein,
    carbs: userGoals.carbs,
    fat: userGoals.fat,
    sugar: userGoals.sugar,
    water: userGoals.water || 8,
    fasting: 16,
  };

  const resolvedParams = await searchParams;
  const today = new Date();
  const currentWeekStart = startOfWeek(today, { weekStartsOn: 1 });

  const requestedDate = parseDateParam(resolvedParams?.week);
  let weekStart = requestedDate
    ? startOfWeek(requestedDate, { weekStartsOn: 1 })
    : currentWeekStart;

  // Prevent navigating into future weeks beyond the current Monday-Sunday week
  if (weekStart.getTime() > currentWeekStart.getTime()) {
    weekStart = currentWeekStart;
  }

  const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => startOfDay(addDays(weekStart, i)));

  // Fetch 1 extra prior day (Sunday before Monday) so Monday can compute its fasting window
  const fetchStart = startOfDay(subDays(weekStart, 1));
  const fetchEnd = endOfDay(weekEnd);

  const [meals, dailyStatsRows, fastingLogRows] = await Promise.all([
    prisma.meal.findMany({
      where: {
        userId,
        loggedAt: { gte: fetchStart, lte: fetchEnd },
      },
      orderBy: { loggedAt: "asc" },
    }),
    prisma.dailyStats.findMany({
      where: {
        userId,
        date: { gte: startOfDay(weekStart), lte: fetchEnd },
      },
    }),
    prisma.fastingLog.findMany({
      where: {
        userId,
        startTime: { gte: startOfDay(weekStart), lte: fetchEnd },
      },
      orderBy: { startTime: "asc" },
    }),
  ]);

  const dailyStatsByDate = new Map();
  for (const row of dailyStatsRows) {
    dailyStatsByDate.set(format(new Date(row.date), "yyyy-MM-dd"), row);
  }

  const days = weekDays.map((date) => {
    const dateStr = format(date, "yyyy-MM-dd");
    const prevDate = subDays(date, 1);
    const dayMeals = meals.filter((m) => isSameDay(new Date(m.loggedAt), date));
    const prevDayMeals = meals.filter((m) => isSameDay(new Date(m.loggedAt), prevDate));

    const prevLastMeal = prevDayMeals.length > 0 ? prevDayMeals[prevDayMeals.length - 1] : null;
    const firstSugarMeal = dayMeals.find((m) => Number(m.sugar || 0) > 0) || null;

    let fastingHours = null;
    let fastingSummary = null;
    if (prevLastMeal) {
      const start = new Date(prevLastMeal.loggedAt);
      let endRef = null;
      let isOngoing = false;

      if (firstSugarMeal) {
        endRef = new Date(firstSugarMeal.loggedAt);
      } else if (isSameDay(date, today)) {
        endRef = new Date();
        isOngoing = true;
      } else if (date.getTime() < startOfDay(today).getTime() && dayMeals.length > 0) {
        endRef = endOfDay(date);
      }

      if (endRef) {
        const diffMs = Math.max(0, endRef.getTime() - start.getTime());
        const diffHrs = Math.min(36, diffMs / 3600000);
        fastingHours = Math.round(diffHrs * 10) / 10;
        const hrs = Math.floor(diffMs / 3600000);
        const mins = Math.floor((diffMs % 3600000) / 60000);
        if (firstSugarMeal) {
          fastingSummary = `${hrs}h ${mins}m (${format(start, "h:mm a")} prev day -> ${format(endRef, "h:mm a")})`;
        } else if (isOngoing) {
          fastingSummary = `${hrs}h ${mins}m ongoing (0g sugar so far, since ${format(start, "h:mm a")} prev day)`;
        } else {
          fastingSummary = `${fastingHours}h intact (0g sugar all day, since ${format(start, "h:mm a")} prev day)`;
        }
      }
    }

    const statsRow = dailyStatsByDate.get(dateStr);

    return {
      dateStr,
      dayName: format(date, "EEEE"),
      shortDay: format(date, "EEE"),
      shortDate: format(date, "MMM d"),
      calories: Math.round(dayMeals.reduce((acc, m) => acc + (Number(m.calories) || 0), 0)),
      protein: Math.round(dayMeals.reduce((acc, m) => acc + (Number(m.protein) || 0), 0) * 10) / 10,
      carbs: Math.round(dayMeals.reduce((acc, m) => acc + (Number(m.carbs) || 0), 0) * 10) / 10,
      fat: Math.round(dayMeals.reduce((acc, m) => acc + (Number(m.fat) || 0), 0) * 10) / 10,
      sugar: Math.round(dayMeals.reduce((acc, m) => acc + (Number(m.sugar) || 0), 0) * 10) / 10,
      fastingHours,
      fastingSummary,
      waterGlasses: statsRow ? statsRow.waterGlasses : null,
      meals: dayMeals.map((m) => ({
        id: m.id,
        name: m.name,
        type: m.type || "snack",
        servings: m.servings || 1,
        calories: Math.round(Number(m.calories) || 0),
        protein: Math.round((Number(m.protein) || 0) * 10) / 10,
        carbs: Math.round((Number(m.carbs) || 0) * 10) / 10,
        fat: Math.round((Number(m.fat) || 0) * 10) / 10,
        sugar: Math.round((Number(m.sugar) || 0) * 10) / 10,
        insight: m.insight || null,
        items: Array.isArray(m.items) ? m.items : [],
        timeLabel: format(new Date(m.loggedAt), "h:mm a"),
      })),
    };
  });

  const loggedDays = days.filter((d) => d.meals.length > 0);
  const loggedCount = loggedDays.length;
  const totalMeals = loggedDays.reduce((s, d) => s + d.meals.length, 0);

  const totalCalories = loggedDays.reduce((s, d) => s + d.calories, 0);
  const totalProtein = Math.round(loggedDays.reduce((s, d) => s + d.protein, 0) * 10) / 10;
  const totalCarbs = Math.round(loggedDays.reduce((s, d) => s + d.carbs, 0) * 10) / 10;
  const totalFat = Math.round(loggedDays.reduce((s, d) => s + d.fat, 0) * 10) / 10;
  const totalSugar = Math.round(loggedDays.reduce((s, d) => s + d.sugar, 0) * 10) / 10;

  const avgCalories = loggedCount > 0 ? Math.round(totalCalories / loggedCount) : 0;
  const avgProtein = loggedCount > 0 ? Math.round(totalProtein / loggedCount) : 0;
  const avgCarbs = loggedCount > 0 ? Math.round(totalCarbs / loggedCount) : 0;
  const avgFat = loggedCount > 0 ? Math.round(totalFat / loggedCount) : 0;
  const avgSugar = loggedCount > 0 ? Math.round((totalSugar / loggedCount) * 10) / 10 : 0;

  const totalMacroKcal = avgProtein * 4 + avgCarbs * 4 + avgFat * 9 || 1;
  const avgPRatio = Math.round(((avgProtein * 4) / totalMacroKcal) * 100);
  const avgCRatio = Math.round(((avgCarbs * 4) / totalMacroKcal) * 100);
  const avgFRatio = Math.max(0, 100 - avgPRatio - avgCRatio);

  const fastingDays = days.filter((d) => d.fastingHours !== null);
  const avgFasting =
    fastingDays.length > 0
      ? Math.round((fastingDays.reduce((s, d) => s + d.fastingHours, 0) / fastingDays.length) * 10) / 10
      : 0;
  const fastingGoalHits = fastingDays.filter((d) => d.fastingHours >= goals.fasting).length;

  const calorieCompliantDays = loggedDays.filter((d) => d.calories <= goals.calories).length;
  const proteinGoalHits = loggedDays.filter((d) => d.protein >= goals.protein).length;
  const sugarCompliantDays = loggedDays.filter((d) => d.sugar <= goals.sugar).length;

  const summary = {
    loggedCount,
    totalMeals,
    totalCalories,
    totalProtein,
    totalCarbs,
    totalFat,
    totalSugar,
    avgCalories,
    avgProtein,
    avgCarbs,
    avgFat,
    avgSugar,
    avgPRatio,
    avgCRatio,
    avgFRatio,
    avgFasting,
    fastingDaysCount: fastingDays.length,
    fastingGoalHits,
    calorieCompliantDays,
    proteinGoalHits,
    sugarCompliantDays,
  };

  const fastingLogs = fastingLogRows.map((fl) => {
    const startStr = format(new Date(fl.startTime), "EEE MMM d, h:mm a");
    const endStr = fl.endTime ? format(new Date(fl.endTime), "EEE MMM d, h:mm a") : "In progress";
    const durPart = fl.duration ? ` (${Math.round((fl.duration / 60) * 10) / 10}h)` : "";
    return {
      id: fl.id,
      label: `${startStr} -> ${endStr}${durPart}`,
    };
  });

  const weeksAgo = differenceInCalendarWeeks(currentWeekStart, weekStart, { weekStartsOn: 1 });
  const isCurrentWeek = weeksAgo === 0;
  const weekStartStr = format(weekStart, "yyyy-MM-dd");
  const prevWeekStr = format(subWeeks(weekStart, 1), "yyyy-MM-dd");
  const nextWeekStr = format(addDays(weekStart, 7), "yyyy-MM-dd");

  const sameYear = weekStart.getFullYear() === weekEnd.getFullYear();
  const weekRangeStr = sameYear
    ? `${format(weekStart, "MMM d")} – ${format(weekEnd, "MMM d, yyyy")}`
    : `${format(weekStart, "MMM d, yyyy")} – ${format(weekEnd, "MMM d, yyyy")}`;

  // Recent 8 Monday-Sunday weeks for quick picker
  const recentWeeks = Array.from({ length: 8 }, (_, idx) => {
    const start = subWeeks(currentWeekStart, idx);
    const end = endOfWeek(start, { weekStartsOn: 1 });
    return {
      weekStartStr: format(start, "yyyy-MM-dd"),
      label:
        idx === 0
          ? "This Week"
          : idx === 1
            ? "Last Week"
            : `${format(start, "MMM d")} – ${format(end, "MMM d")}`,
      shortRange: `${format(start, "MMM d")} – ${format(end, "MMM d")}`,
    };
  });

  return (
    <div className="min-h-screen bg-[#f7f5f0] dark:bg-[#0e0d0c] text-[#1c1917] dark:text-[#ede9e6] flex flex-col transition-colors pb-24">
      <WeeklyAnalysisView
        weekStartStr={weekStartStr}
        prevWeekStr={prevWeekStr}
        nextWeekStr={nextWeekStr}
        weekRangeStr={weekRangeStr}
        isCurrentWeek={isCurrentWeek}
        weeksAgo={weeksAgo}
        recentWeeks={recentWeeks}
        goals={goals}
        summary={summary}
        days={days}
        fastingLogs={fastingLogs}
      />
    </div>
  );
}
