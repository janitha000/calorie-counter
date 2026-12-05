export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getTodaySummary, getZonedNowParts } from "@/lib/quickLog";
import { sendWhatsAppTemplate, sendWhatsAppText } from "@/lib/whatsapp";

function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;

  const authHeader = req.headers.get("authorization") || "";
  if (authHeader === `Bearer ${secret}`) return true;

  const { searchParams } = new URL(req.url);
  if (searchParams.get("secret") === secret) return true;

  return false;
}

function resolveSlot(explicitSlot) {
  if (["breakfast", "lunch", "dinner", "wrapup"].includes(explicitSlot)) {
    return explicitSlot;
  }
  const { hour } = getZonedNowParts();
  if (hour >= 10 && hour <= 11) return "breakfast";
  if (hour >= 14 && hour <= 15) return "lunch";
  if (hour >= 20 && hour <= 21) return "wrapup";
  return null;
}

function buildReminderCopy(slot, summary) {
  if (slot === "breakfast") {
    return {
      needed: !summary.loggedTypes.breakfast,
      shortLabel: "breakfast",
      text: "Quick check-in: nothing logged for *breakfast* yet. Reply with what you had (or a quick photo/voice note) and I'll log it!",
    };
  }
  if (slot === "lunch") {
    return {
      needed: !summary.loggedTypes.lunch,
      shortLabel: "lunch",
      text: `Lunch check-in: you're at *${summary.totals.calories} / ${summary.goals.calories} kcal* so far. Reply with what you had for lunch!`,
    };
  }
  if (slot === "dinner") {
    return {
      needed: !summary.loggedTypes.dinner,
      shortLabel: "dinner",
      text: `Dinner check-in: *${summary.remainingCalories} kcal* remaining today. Reply with what you had for dinner!`,
    };
  }
  // wrapup (evening)
  const missing = ["breakfast", "lunch", "dinner"].filter(
    (k) => !summary.loggedTypes[k]
  );
  if (missing.length === 0) {
    return { needed: false, shortLabel: "wrapup", text: "" };
  }
  return {
    needed: true,
    shortLabel: missing.join(" & "),
    text: `End-of-day wrap-up: still missing *${missing.join(", ")}*. Reply with a quick brain dump of what you ate today (e.g. "eggs for breakfast, chicken rice for lunch") and I'll split & log it all at once!`,
  };
}

async function handleCheck(req) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const to = process.env.WHATSAPP_ALLOWED_NUMBER;
  if (!to) {
    return NextResponse.json(
      { error: "WHATSAPP_ALLOWED_NUMBER is not configured" },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const force = searchParams.get("force") === "true";
  const slot = resolveSlot(searchParams.get("slot"));

  if (!slot && !force) {
    return NextResponse.json({
      sent: false,
      reason: "Outside scheduled reminder windows (10-11, 14-15, 20-21 local time).",
    });
  }

  const activeSlot = slot || "wrapup";
  const summary = await getTodaySummary();
  const reminder = buildReminderCopy(activeSlot, summary);

  if (!reminder.needed && !force) {
    return NextResponse.json({
      sent: false,
      slot: activeSlot,
      reason: "Meal already logged — no reminder needed.",
    });
  }

  const templateName = process.env.WHATSAPP_REMINDER_TEMPLATE;
  const templateLang = process.env.WHATSAPP_REMINDER_TEMPLATE_LANG || "en_US";

  try {
    if (templateName) {
      // Template messages work even outside Meta's 24-hour customer service window
      const params =
        templateName === "hello_world" ? [] : [reminder.shortLabel];
      await sendWhatsAppTemplate(to, templateName, templateLang, params);
    } else {
      await sendWhatsAppText(
        to,
        reminder.text ||
          `Daily check-in: ${summary.totals.calories} / ${summary.goals.calories} kcal logged today. Reply with any meals to log them!`
      );
    }

    return NextResponse.json({
      sent: true,
      slot: activeSlot,
      mode: templateName ? "template" : "text",
      totals: summary.totals,
    });
  } catch (error) {
    console.error("Reminder send failed:", error);
    return NextResponse.json(
      { sent: false, error: error?.message || "Failed to send reminder" },
      { status: 500 }
    );
  }
}

export async function GET(req) {
  return handleCheck(req);
}

export async function POST(req) {
  return handleCheck(req);
}
