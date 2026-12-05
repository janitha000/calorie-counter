export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import {
  formatWhatsAppConfirmation,
  getTodaySummary,
  parseAndLogFromMedia,
  parseAndLogFromText,
  undoLastMeal,
} from "@/lib/quickLog";
import {
  downloadWhatsAppMedia,
  isAllowedWhatsAppSender,
  markWhatsAppRead,
  sendWhatsAppText,
} from "@/lib/whatsapp";

// Simple in-memory deduplication to prevent double-logging on Meta webhook retries
const processedMessageIds = new Set();
function rememberMessageId(id) {
  if (!id) return false;
  if (processedMessageIds.has(id)) return true;
  processedMessageIds.add(id);
  if (processedMessageIds.size > 500) {
    const first = processedMessageIds.values().next().value;
    processedMessageIds.delete(first);
  }
  return false;
}

function formatStatusReply(summary) {
  const rem = summary.remainingCalories;
  const remLabel =
    rem >= 0 ? `${rem} kcal left` : `${Math.abs(rem)} kcal over`;

  const lines = [
    `*Today's Summary (${summary.dateStr})*`,
    `Calories: *${summary.totals.calories} / ${summary.goals.calories} kcal* (${remLabel})`,
    `Protein: *${Math.round(summary.totals.protein)} / ${summary.goals.protein}g*`,
    `Carbs: ${Math.round(summary.totals.carbs)}g • Fat: ${Math.round(summary.totals.fat)}g • Sugar: ${Math.round(summary.totals.sugar)}g`,
  ];

  if (summary.meals.length > 0) {
    lines.push("", `*Logged (${summary.meals.length}):*`);
    for (const m of summary.meals.slice(0, 8)) {
      lines.push(`• ${m.type}: ${m.name} (${m.calories} kcal)`);
    }
  } else {
    lines.push("", "No meals logged yet today. Send a meal, photo, or voice note!");
  }

  return lines.join("\n");
}

function formatHelpReply() {
  return [
    "*MacroForge WhatsApp Logger*",
    "",
    "Just message what you ate:",
    "• Text: _\"2 eggs, sourdough toast, black coffee\"_",
    "• Brain dump: _\"oats for breakfast, chicken rice for lunch, latte at 4pm\"_",
    "• Photo: snap your plate (optional caption like _\"half portion\"_)",
    "• Voice note: speak what you ate",
    "",
    "Commands:",
    "• *status* — today's calories & macros",
    "• *undo* — delete your last logged meal",
  ].join("\n");
}

/**
 * GET /api/whatsapp — Meta Cloud API Webhook Verification
 */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (mode === "subscribe" && expectedToken && token === expectedToken) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * POST /api/whatsapp — Incoming Meta WhatsApp Cloud API Messages
 */
export async function POST(req) {
  try {
    const payload = await req.json();
    const entries = payload?.entry || [];

    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value = change?.value;
        const messages = value?.messages || [];

        for (const msg of messages) {
          const msgId = msg?.id;
          const from = msg?.from;
          if (!from || rememberMessageId(msgId)) continue;

          if (!isAllowedWhatsAppSender(from)) {
            console.warn(`Ignored WhatsApp message from unauthorized number: ${from}`);
            continue;
          }

          await markWhatsAppRead(msgId);

          try {
            if (msg.type === "text") {
              const body = String(msg.text?.body || "").trim();
              const lower = body.toLowerCase();

              if (!body) continue;

              if (["status", "today", "summary", "stats"].includes(lower)) {
                const summary = await getTodaySummary();
                await sendWhatsAppText(from, formatStatusReply(summary));
                continue;
              }

              if (["undo", "delete", "remove last"].includes(lower)) {
                const { deleted, summary } = await undoLastMeal();
                if (!deleted) {
                  await sendWhatsAppText(from, "Nothing logged today to undo.");
                } else {
                  await sendWhatsAppText(
                    from,
                    `Removed *${deleted.name}* (${deleted.calories} kcal).\nToday: *${summary.totals.calories} / ${summary.goals.calories} kcal*`
                  );
                }
                continue;
              }

              if (["help", "?", "hi", "hello"].includes(lower)) {
                await sendWhatsAppText(from, formatHelpReply());
                continue;
              }

              const { meals, summary } = await parseAndLogFromText({ text: body });
              await sendWhatsAppText(
                from,
                formatWhatsAppConfirmation(meals, summary)
              );
            } else if (msg.type === "image" && msg.image?.id) {
              const { buffer, mimeType } = await downloadWhatsAppMedia(msg.image.id);
              const caption = msg.image?.caption || "";
              const { meals, summary } = await parseAndLogFromMedia({
                buffer,
                mimeType,
                caption,
              });
              await sendWhatsAppText(
                from,
                formatWhatsAppConfirmation(meals, summary)
              );
            } else if (msg.type === "audio" && msg.audio?.id) {
              const { buffer, mimeType } = await downloadWhatsAppMedia(msg.audio.id);
              const { meals, summary } = await parseAndLogFromMedia({
                buffer,
                mimeType,
              });
              await sendWhatsAppText(
                from,
                formatWhatsAppConfirmation(meals, summary)
              );
            } else {
              await sendWhatsAppText(
                from,
                "Send a meal description, food photo, or voice note to log it! (Reply *help* for examples.)"
              );
            }
          } catch (msgErr) {
            console.error("Failed processing WhatsApp message:", msgErr);
            await sendWhatsAppText(
              from,
              "Sorry, I couldn't parse that meal. Try a quick text description like \"chicken rice and iced coffee\"."
            ).catch(() => {});
          }
        }
      }
    }

    // Always return 200 so Meta does not retry the webhook
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    console.error("WhatsApp webhook error:", error);
    return NextResponse.json({ status: "error" }, { status: 200 });
  }
}
