import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { getDefaultMealType } from '@/lib/quickLog';

export const dynamic = 'force-dynamic';

function toLocalDateStr(date, tz = 'Asia/Colombo') {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {}
  return date.toISOString().slice(0, 10);
}

export async function GET(req) {
  try {
    const userId = "default_user_janitha";
    const url = new URL(req.url);
    const daysParam = Math.min(60, Math.max(1, Number(url.searchParams.get('days')) || 30));
    const tz = url.searchParams.get('tz') || 'Asia/Colombo';

    const since = new Date();
    since.setDate(since.getDate() - daysParam);

    const [meals, user] = await Promise.all([
      prisma.meal.findMany({
        where: {
          userId,
          loggedAt: { gte: since },
        },
        orderBy: { loggedAt: 'asc' },
        select: {
          id: true,
          name: true,
          calories: true,
          protein: true,
          carbs: true,
          fat: true,
          sugar: true,
          type: true,
          loggedAt: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { tdee: true, goal: true },
      }),
    ]);

    let goals = { calories: 1600, protein: 135, carbs: 135, fat: 45, sugar: 20, water: 8 };
    if (user?.goal) {
      try {
        goals = { ...goals, ...JSON.parse(user.goal) };
      } catch {}
    } else if (user?.tdee) {
      goals.calories = user.tdee;
    }

    const byDate = {};
    for (const meal of meals) {
      const dateKey = toLocalDateStr(new Date(meal.loggedAt), tz);
      if (!byDate[dateKey]) {
        byDate[dateKey] = {
          date: dateKey,
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
          sugar: 0,
          meals: [],
        };
      }
      const bucket = byDate[dateKey];
      bucket.calories += Number(meal.calories) || 0;
      bucket.protein = Number((bucket.protein + (Number(meal.protein) || 0)).toFixed(1));
      bucket.carbs = Number((bucket.carbs + (Number(meal.carbs) || 0)).toFixed(1));
      bucket.fat = Number((bucket.fat + (Number(meal.fat) || 0)).toFixed(1));
      bucket.sugar = Number((bucket.sugar + (Number(meal.sugar) || 0)).toFixed(1));
      bucket.meals.push({
        id: meal.id,
        name: meal.name,
        type: meal.type,
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        sugar: meal.sugar,
        loggedAt: meal.loggedAt,
      });
    }

    const daily = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
    return NextResponse.json({ success: true, goals, daily });
  } catch (error) {
    console.error("Error fetching meals:", error);
    return NextResponse.json({ error: "Failed to fetch meals" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const data = await req.json();
    
    // Default user since we removed NextAuth
    const userId = "default_user_janitha";

    // Determine meal type based on current time in user's timezone
    const type = getDefaultMealType();

    // Support logging for a specific dateParam (YYYY-MM-DD) while keeping current time of day
    let loggedAt = new Date();
    if (data.dateParam && /^\d{4}-\d{2}-\d{2}$/.test(data.dateParam)) {
      const [y, m, d] = data.dateParam.split('-').map(Number);
      loggedAt = new Date(
        y,
        m - 1,
        d,
        loggedAt.getHours(),
        loggedAt.getMinutes(),
        loggedAt.getSeconds()
      );
    }

    const meal = await prisma.meal.create({
      data: {
        userId,
        name: data.name || "Unknown Food",
        items: data.items || null,
        servings: Number(data.servings) || 1,
        calories: Number(data.calories) || 0,
        protein: Number(data.protein) || 0,
        carbs: Number(data.carbs) || 0,
        fat: Number(data.fat) || 0,
        sugar: Number(data.sugar) || 0,
        insight: data.insight || null,
        type: data.type || type,
        loggedAt,
      }
    });

    revalidatePath('/');
    revalidatePath('/stats');
    revalidatePath('/summary');

    return NextResponse.json({ success: true, meal });
  } catch (error) {
    console.error("Error saving meal:", error);
    return NextResponse.json({ error: "Failed to save meal" }, { status: 500 });
  }
}
