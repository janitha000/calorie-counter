import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { generateWithFallback, parseAIJson } from "@/lib/ai";

export const DEFAULT_USER_ID = "default_user_janitha";

const VALID_MEAL_TYPES = new Set(["breakfast", "lunch", "dinner", "snack"]);

const DEFAULT_GOALS = {
  calories: 2200,
  protein: 155,
  carbs: 235,
  fat: 65,
  sugar: 35,
  water: 8,
};

export function getUserTimeZone() {
  return process.env.USER_TIMEZONE || "Asia/Colombo";
}

/**
 * Returns { year, month, day, hour, minute } in the user's configured timezone.
 */
export function getZonedNowParts(date = new Date(), timeZone = getUserTimeZone()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function getDefaultMealType(date = new Date()) {
  const { hour } = getZonedNowParts(date);
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 22) return "dinner";
  return "snack";
}

/**
 * Computes start/end Date bounds for a YYYY-MM-DD day in the user's timezone.
 */
export function getDayBounds(dateParam) {
  const timeZone = getUserTimeZone();
  const targetDateStr =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : getZonedNowParts(new Date(), timeZone).dateStr;

  // Determine the timezone offset at noon UTC for that date
  const [y, m, d] = targetDateStr.split("-").map(Number);
  const probeUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const zonedProbe = getZonedNowParts(probeUtc, timeZone);
  const zonedAsUtc = Date.UTC(
    zonedProbe.year,
    zonedProbe.month - 1,
    zonedProbe.day,
    zonedProbe.hour,
    zonedProbe.minute
  );
  const offsetMs = zonedAsUtc - probeUtc.getTime();

  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - offsetMs);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end, dateStr: targetDateStr };
}

function resolveLoggedAt(dateParam) {
  const now = new Date();
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    const todayStr = getZonedNowParts(now).dateStr;
    if (dateParam !== todayStr) {
      const { start } = getDayBounds(dateParam);
      const { hour, minute } = getZonedNowParts(now);
      return new Date(start.getTime() + (hour * 60 + minute) * 60 * 1000);
    }
  }
  return now;
}

function normalizeMealType(rawType, fallbackType) {
  const normalized = String(rawType || "").trim().toLowerCase();
  if (VALID_MEAL_TYPES.has(normalized)) return normalized;
  if (normalized === "snacks") return "snack";
  return VALID_MEAL_TYPES.has(fallbackType) ? fallbackType : getDefaultMealType();
}

function normalizeMealsPayload(parsed, fallbackType) {
  const rawList = Array.isArray(parsed?.meals)
    ? parsed.meals
    : parsed && typeof parsed === "object"
    ? [parsed]
    : [];

  return rawList
    .filter((m) => m && (m.name || Number(m.calories) > 0))
    .map((m) => ({
      name: String(m.name || "Logged Meal").trim(),
      type: normalizeMealType(m.type, fallbackType),
      servings: Number(m.servings) || 1,
      calories: Math.max(0, Math.round(Number(m.calories) || 0)),
      protein: Math.max(0, Math.round((Number(m.protein) || 0) * 10) / 10),
      carbs: Math.max(0, Math.round((Number(m.carbs) || 0) * 10) / 10),
      fat: Math.max(0, Math.round((Number(m.fat) || 0) * 10) / 10),
      sugar: Math.max(0, Math.round((Number(m.sugar) || 0) * 10) / 10),
      insight: m.insight ? String(m.insight).slice(0, 120) : null,
      items: Array.isArray(m.items) && m.items.length > 0 ? m.items : null,
    }));
}

async function ensureUser() {
  return prisma.user.upsert({
    where: { id: DEFAULT_USER_ID },
    update: {},
    create: {
      id: DEFAULT_USER_ID,
      name: "Janitha",
      tdee: DEFAULT_GOALS.calories,
      goal: JSON.stringify(DEFAULT_GOALS),
    },
  });
}

async function persistMeals(normalizedMeals, dateParam) {
  await ensureUser();
  const baseTime = resolveLoggedAt(dateParam);
  const savedMeals = [];

  for (let i = 0; i < normalizedMeals.length; i++) {
    const m = normalizedMeals[i];
    // Offset by 1s per item so multi-meal brain dumps keep deterministic order
    const loggedAt = new Date(baseTime.getTime() + i * 1000);
    const created = await prisma.meal.create({
      data: {
        userId: DEFAULT_USER_ID,
        name: m.name,
        items: m.items,
        servings: m.servings,
        calories: m.calories,
        protein: m.protein,
        carbs: m.carbs,
        fat: m.fat,
        sugar: m.sugar,
        insight: m.insight,
        type: m.type,
        loggedAt,
      },
    });
    savedMeals.push(created);
  }

  try {
    revalidatePath("/");
    revalidatePath("/stats");
    revalidatePath("/summary");
  } catch {
    // Safe no-op outside Next request context
  }

  return savedMeals;
}

export async function getTodaySummary(dateParam) {
  const user = await ensureUser();
  let goals = { ...DEFAULT_GOALS };
  if (user?.goal) {
    try {
      goals = { ...goals, ...JSON.parse(user.goal) };
    } catch {}
  } else if (user?.tdee) {
    goals.calories = user.tdee;
  }

  const { start, end, dateStr } = getDayBounds(dateParam);
  const meals = await prisma.meal.findMany({
    where: {
      userId: DEFAULT_USER_ID,
      loggedAt: { gte: start, lt: end },
    },
    orderBy: { loggedAt: "desc" },
  });

  const totals = meals.reduce(
    (acc, m) => ({
      calories: acc.calories + (m.calories || 0),
      protein: Math.round((acc.protein + (m.protein || 0)) * 10) / 10,
      carbs: Math.round((acc.carbs + (m.carbs || 0)) * 10) / 10,
      fat: Math.round((acc.fat + (m.fat || 0)) * 10) / 10,
      sugar: Math.round((acc.sugar + (m.sugar || 0)) * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, sugar: 0 }
  );

  const loggedTypes = {
    breakfast: meals.some((m) => m.type === "breakfast"),
    lunch: meals.some((m) => m.type === "lunch"),
    dinner: meals.some((m) => m.type === "dinner"),
    snack: meals.some((m) => m.type === "snack"),
  };

  return {
    dateStr,
    goals,
    totals,
    remainingCalories: goals.calories - totals.calories,
    remainingProtein: Math.round((goals.protein - totals.protein) * 10) / 10,
    mealCount: meals.length,
    loggedTypes,
    meals,
  };
}

export async function undoLastMeal() {
  const { start, end } = getDayBounds();
  const latest = await prisma.meal.findFirst({
    where: {
      userId: DEFAULT_USER_ID,
      loggedAt: { gte: start, lt: end },
    },
    orderBy: { loggedAt: "desc" },
  });

  if (!latest) {
    return { deleted: null, summary: await getTodaySummary() };
  }

  await prisma.meal.delete({ where: { id: latest.id } });
  try {
    revalidatePath("/");
    revalidatePath("/stats");
    revalidatePath("/summary");
  } catch {}

  return { deleted: latest, summary: await getTodaySummary() };
}

function buildTextPrompt(text, fallbackType) {
  return `You are a nutrition logger. Parse the user's meal description into one or more meals.
Input: "${text}"
Default meal type if not explicitly specified: "${fallbackType}"

Rules:
1. If the user describes ONE meal or snack (even with multiple food items on one plate, e.g. "2 eggs, toast, coffee"), return a SINGLE entry in "meals" with "items" breaking down the individual foods.
2. If the user describes MULTIPLE separate meals across the day (e.g. "oats for breakfast, chicken rice for lunch, banana at 4pm"), split them into SEPARATE entries in "meals", each with its appropriate "type" ("breakfast", "lunch", "dinner", or "snack").
3. If the user mentions a meal slot (e.g. "for lunch", "dinner was..."), set "type" accordingly; otherwise use "${fallbackType}".

Return STRICTLY raw JSON (no markdown fences, no commentary) with this exact shape:
{
  "meals": [
    {
      "name": "Short clean meal title",
      "type": "breakfast" | "lunch" | "dinner" | "snack",
      "servings": 1,
      "calories": 450,
      "protein": 28,
      "carbs": 42,
      "fat": 16,
      "sugar": 6,
      "insight": "30-50 char punchy nutrition note",
      "items": [
        { "name": "Food item", "calories": 200, "protein": 12, "carbs": 20, "fat": 8, "sugar": 2, "servings": 1 }
      ]
    }
  ]
}`;
}

export async function parseAndLogFromText({ text, defaultType, dateParam }) {
  const fallbackType = normalizeMealType(defaultType, getDefaultMealType());
  const prompt = buildTextPrompt(text, fallbackType);
  const responseText = await generateWithFallback(prompt);
  const parsed = parseAIJson(responseText);
  const normalized = normalizeMealsPayload(parsed, fallbackType);

  if (normalized.length === 0) {
    throw new Error("Could not identify any food items from that description.");
  }

  const savedMeals = await persistMeals(normalized, dateParam);
  const summary = await getTodaySummary(dateParam);
  return { meals: savedMeals, summary };
}

export async function parseAndLogFromMedia({
  buffer,
  mimeType,
  caption = "",
  defaultType,
  dateParam,
}) {
  const fallbackType = normalizeMealType(defaultType, getDefaultMealType());
  const isAudio = mimeType.startsWith("audio/");

  const prompt = isAudio
    ? `Listen to this voice note describing what the user ate.
Default meal type if not mentioned: "${fallbackType}"
${caption ? `Extra note: "${caption}"` : ""}
If the user mentions multiple meals across the day (e.g., breakfast and lunch), split them into separate entries in "meals". Otherwise return a single entry in "meals".
Return STRICTLY raw JSON (no markdown fences) with shape:
{
  "meals": [
    {
      "name": "Short clean meal title",
      "type": "breakfast" | "lunch" | "dinner" | "snack",
      "servings": 1,
      "calories": 450,
      "protein": 28,
      "carbs": 42,
      "fat": 16,
      "sugar": 6,
      "insight": "30-50 char punchy nutrition note",
      "items": [
        { "name": "Food item", "calories": 200, "protein": 12, "carbs": 20, "fat": 8, "sugar": 2, "servings": 1 }
      ]
    }
  ]
}`
    : `Analyze this food photo and estimate its nutritional values.
Default meal type: "${fallbackType}"
${caption ? `User note / context: "${caption}"` : ""}
Return STRICTLY raw JSON (no markdown fences) with shape:
{
  "meals": [
    {
      "name": "Short clean meal title",
      "type": "breakfast" | "lunch" | "dinner" | "snack",
      "servings": 1,
      "calories": 450,
      "protein": 28,
      "carbs": 42,
      "fat": 16,
      "sugar": 6,
      "insight": "30-50 char punchy nutrition note",
      "items": [
        { "name": "Food item", "calories": 200, "protein": 12, "carbs": 20, "fat": 8, "sugar": 2, "servings": 1 }
      ]
    }
  ]
}`;

  const mediaPart = {
    inlineData: {
      data: buffer.toString("base64"),
      mimeType,
    },
  };

  const responseText = await generateWithFallback([prompt, mediaPart]);
  const parsed = parseAIJson(responseText);
  const normalized = normalizeMealsPayload(parsed, fallbackType);

  if (normalized.length === 0) {
    throw new Error("Could not identify any food from that media.");
  }

  const savedMeals = await persistMeals(normalized, dateParam);
  const summary = await getTodaySummary(dateParam);
  return { meals: savedMeals, summary };
}

export function formatWhatsAppConfirmation(savedMeals, summary) {
  const lines = [];
  if (savedMeals.length === 1) {
    const m = savedMeals[0];
    lines.push(`Logged to *${m.type}*: *${m.name}*`);
    lines.push(
      `${m.calories} kcal • P ${Math.round(m.protein)}g • C ${Math.round(m.carbs)}g • F ${Math.round(m.fat)}g • Sugar ${Math.round(m.sugar)}g`
    );
    if (m.insight) lines.push(`_${m.insight}_`);
  } else {
    lines.push(`Logged *${savedMeals.length} meals*:`);
    for (const m of savedMeals) {
      lines.push(
        `• *${m.type}*: ${m.name} (${m.calories} kcal, ${Math.round(m.protein)}g P)`
      );
    }
  }

  lines.push("");
  const rem = summary.remainingCalories;
  const remLabel =
    rem >= 0 ? `${rem} kcal left` : `${Math.abs(rem)} kcal over`;
  lines.push(
    `Today: *${summary.totals.calories} / ${summary.goals.calories} kcal* (${remLabel}) • P ${Math.round(summary.totals.protein)}/${summary.goals.protein}g`
  );
  lines.push(`Reply "undo" to remove the last meal or "status" anytime.`);
  return lines.join("\n");
}
