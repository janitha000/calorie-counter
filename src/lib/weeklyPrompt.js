export const GEMINI_WEB_URL = 'https://gemini.google.com/app';

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function formatDelta(actual, target, unit = '') {
  const diff = Math.round((actual - target) * 10) / 10;
  if (diff === 0) return `on target`;
  return `${diff > 0 ? '+' : ''}${diff}${unit}`;
}

/**
 * Builds a comprehensive Monday-to-Sunday nutrition & fasting analysis prompt
 * ready to be pasted into Gemini Web.
 */
export function buildWeeklyAnalysisPrompt({
  weekRangeStr,
  goals,
  summary,
  days = [],
  fastingLogs = [],
  customNote = '',
  includeItemBreakdown = true,
}) {
  const lines = [];

  lines.push(
    `You are my personal nutritionist and metabolic health coach. Please perform a thorough weekly analysis of my food intake, macros, sugar control, meal timing, and fasting patterns for the week of **${weekRangeStr} (Monday to Sunday)**.`
  );
  lines.push('');

  if (customNote && customNote.trim()) {
    lines.push(`### My Focus / Context for This Week`);
    lines.push(customNote.trim());
    lines.push('');
  }

  // Daily Targets
  lines.push(`### Daily Targets`);
  lines.push(
    `- Calories: ${goals.calories} kcal | Protein: ${goals.protein}g | Carbs: ${goals.carbs}g | Fat: ${goals.fat}g | Sugar cap: ≤${goals.sugar}g | Fasting goal: ≥${goals.fasting || 16}h`
  );
  lines.push('');

  // Weekly Summary
  lines.push(`### Weekly Overview (${weekRangeStr})`);
  lines.push(`- Days logged: ${summary.loggedCount}/7 (${summary.totalMeals} total meals)`);
  if (summary.loggedCount > 0) {
    lines.push(
      `- Weekly Totals: ${summary.totalCalories.toLocaleString()} kcal | P: ${round1(summary.totalProtein)}g | C: ${round1(summary.totalCarbs)}g | F: ${round1(summary.totalFat)}g | Sugar: ${round1(summary.totalSugar)}g`
    );
    lines.push(
      `- Daily Averages (over ${summary.loggedCount} logged days): ${summary.avgCalories.toLocaleString()} kcal (${formatDelta(summary.avgCalories, goals.calories, ' kcal')}) | P: ${summary.avgProtein}g (${formatDelta(summary.avgProtein, goals.protein, 'g')}) | C: ${summary.avgCarbs}g (${formatDelta(summary.avgCarbs, goals.carbs, 'g')}) | F: ${summary.avgFat}g (${formatDelta(summary.avgFat, goals.fat, 'g')}) | Sugar: ${summary.avgSugar}g`
    );
    lines.push(
      `- Macro Energy Split: Protein ${summary.avgPRatio}% | Carbs ${summary.avgCRatio}% | Fat ${summary.avgFRatio}%`
    );
    lines.push(
      `- Compliance: Calories within target ${summary.calorieCompliantDays}/${summary.loggedCount} days | Protein target hit ${summary.proteinGoalHits}/${summary.loggedCount} days | Sugar cap kept ${summary.sugarCompliantDays}/${summary.loggedCount} days`
    );
  }
  if (summary.fastingDaysCount > 0) {
    lines.push(
      `- Fasting (from previous evening's last meal to first sugar-containing meal): Avg ${summary.avgFasting}h (${summary.fastingGoalHits}/${summary.fastingDaysCount} days ≥${goals.fasting || 16}h)`
    );
  }
  lines.push('');

  // Day-by-Day Breakdown (Monday -> Sunday)
  lines.push(`### Day-by-Day Log (Monday to Sunday)`);
  lines.push('');

  for (const day of days) {
    lines.push(`#### ${day.dayName}, ${day.shortDate} (${day.dateStr})`);
    if (day.meals.length === 0) {
      lines.push(`- No meals logged.`);
      if (day.waterGlasses !== null && day.waterGlasses !== undefined) {
        lines.push(`- Water: ${day.waterGlasses} glasses`);
      }
      lines.push('');
      continue;
    }

    const calDeltaStr = formatDelta(day.calories, goals.calories, ' kcal');
    lines.push(
      `- **Day Totals:** ${day.calories} kcal (${calDeltaStr}) | P: ${round1(day.protein)}g | C: ${round1(day.carbs)}g | F: ${round1(day.fat)}g | Sugar: ${round1(day.sugar)}g`
    );

    if (day.fastingSummary) {
      lines.push(`- **Fasting:** ${day.fastingSummary}`);
    }
    if (day.waterGlasses !== null && day.waterGlasses !== undefined) {
      lines.push(`- **Water:** ${day.waterGlasses} glasses (${day.waterGlasses * 250}ml)`);
    }

    lines.push(`- **Meals (${day.meals.length}):**`);
    for (const m of day.meals) {
      const servingsPart = m.servings && m.servings !== 1 ? ` (${m.servings}x)` : '';
      lines.push(
        `  - [${m.timeLabel}] (${m.type}) **${m.name}**${servingsPart} — ${m.calories} kcal | P: ${round1(m.protein)}g, C: ${round1(m.carbs)}g, F: ${round1(m.fat)}g, Sugar: ${round1(m.sugar)}g`
      );
      if (includeItemBreakdown && Array.isArray(m.items) && m.items.length > 1) {
        const itemSummary = m.items
          .map((it) => `${it.name} (${Math.round(Number(it.calories) || 0)} kcal)`)
          .join(', ');
        lines.push(`    - Components: ${itemSummary}`);
      }
      if (m.insight) {
        lines.push(`    - Note: ${m.insight}`);
      }
    }
    lines.push('');
  }

  // Recorded explicit fasting sessions, if any
  if (fastingLogs.length > 0) {
    lines.push(`### Recorded Fasting Sessions`);
    for (const fl of fastingLogs) {
      lines.push(`- ${fl.label}`);
    }
    lines.push('');
  }

  // Analysis instructions
  lines.push(`### What I Want From Your Analysis`);
  lines.push(`1. **Overall Weekly Score & Verdict:** Rate my week (1–10) against my calorie, macro, sugar, and fasting goals, highlighting what went well.`);
  lines.push(`2. **Calorie & Macro Consistency:** Identify high/low outlier days, weekday vs. weekend differences, and protein distribution across meals.`);
  lines.push(`3. **Sugar & Meal Timing / Fasting Patterns:** Point out the biggest sugar spikes, late-night eating, or fasting window patterns.`);
  lines.push(`4. **Food Quality & Top Culprits:** Highlight the most helpful staples and the biggest calorie/sugar culprits from my actual logged foods.`);
  lines.push(`5. **Top 3 Actionable Adjustments for Next Week:** Concrete, realistic food swaps or timing tweaks based directly on what I ate this week.`);

  return lines.join('\n');
}
