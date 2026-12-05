export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { parseAndLogFromMedia, parseAndLogFromText } from "@/lib/quickLog";

export async function POST(req) {
  try {
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") || formData.get("image");
      const caption = String(formData.get("caption") || "").trim();
      const type = formData.get("type") ? String(formData.get("type")) : undefined;
      const dateParam = formData.get("dateParam")
        ? String(formData.get("dateParam"))
        : undefined;

      if (!file || typeof file.arrayBuffer !== "function") {
        return NextResponse.json(
          { error: "No image or audio file provided" },
          { status: 400 }
        );
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);
      const mimeType = file.type || "image/jpeg";

      const result = await parseAndLogFromMedia({
        buffer,
        mimeType,
        caption,
        defaultType: type,
        dateParam,
      });

      return NextResponse.json({ success: true, ...result });
    }

    const body = await req.json();
    const text = String(body?.text || "").trim();
    if (!text) {
      return NextResponse.json({ error: "No meal text provided" }, { status: 400 });
    }

    const result = await parseAndLogFromText({
      text,
      defaultType: body?.type,
      dateParam: body?.dateParam,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Quick-log error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to quick-log meal" },
      { status: 500 }
    );
  }
}
