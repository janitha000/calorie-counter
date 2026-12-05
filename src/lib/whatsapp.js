const GRAPH_API_VERSION = process.env.WHATSAPP_API_VERSION || "v21.0";

function getConfig() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    throw new Error(
      "Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID environment variables."
    );
  }
  return { token, phoneNumberId };
}

export function normalizePhoneDigits(phone) {
  return String(phone || "").replace(/\D/g, "");
}

export function isAllowedWhatsAppSender(from) {
  const allowed = normalizePhoneDigits(process.env.WHATSAPP_ALLOWED_NUMBER);
  if (!allowed) return true; // If unset, allow all (useful during initial testing)
  return normalizePhoneDigits(from) === allowed;
}

export async function sendWhatsAppText(to, body) {
  const { token, phoneNumberId } = getConfig();
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: normalizePhoneDigits(to),
      type: "text",
      text: {
        preview_url: false,
        body: String(body).slice(0, 4000),
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp send text failed (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function sendWhatsAppTemplate(
  to,
  templateName,
  languageCode = "en_US",
  bodyParams = []
) {
  const { token, phoneNumberId } = getConfig();
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  const template = {
    name: templateName,
    language: { code: languageCode },
  };

  if (bodyParams.length > 0) {
    template.components = [
      {
        type: "body",
        parameters: bodyParams.map((text) => ({
          type: "text",
          text: String(text),
        })),
      },
    ];
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: normalizePhoneDigits(to),
      type: "template",
      template,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp send template failed (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function markWhatsAppRead(messageId) {
  try {
    const { token, phoneNumberId } = getConfig();
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;
    await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
      }),
    });
  } catch (err) {
    console.warn("Failed to mark WhatsApp message read:", err?.message);
  }
}

export async function downloadWhatsAppMedia(mediaId) {
  const { token } = getConfig();

  // 1. Resolve temporary download URL from Graph API
  const metaRes = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!metaRes.ok) {
    const errText = await metaRes.text();
    throw new Error(`Failed to fetch media metadata (${metaRes.status}): ${errText}`);
  }
  const meta = await metaRes.json();

  // 2. Download binary media content
  const mediaRes = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!mediaRes.ok) {
    throw new Error(`Failed to download media binary (${mediaRes.status})`);
  }

  const arrayBuffer = await mediaRes.arrayBuffer();
  const mimeType =
    meta.mime_type ||
    mediaRes.headers.get("content-type") ||
    "application/octet-stream";

  return {
    buffer: Buffer.from(arrayBuffer),
    mimeType: mimeType.split(";")[0].trim(),
  };
}
