// Sends the project questionnaire by email through Resend.
// Required environment variables (Vercel → Settings → Environment Variables):
//   RESEND_API_KEY, RESEND_FROM_EMAIL (verified sender), QUOTE_RECIPIENT_EMAIL

const MAXIMUM_BODY_LENGTH = 20000;

function json(status, body) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function singleLine(value, maximumLength) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, maximumLength) : "";
}

export async function POST(request) {
  const origin = request.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== request.headers.get("host")) return json(403, { error: "forbidden" });

  const rawBody = await request.text();
  if (rawBody.length > MAXIMUM_BODY_LENGTH) return json(413, { error: "too_large" });

  let data;
  try {
    data = JSON.parse(rawBody);
  } catch {
    return json(400, { error: "invalid" });
  }
  if (!data || typeof data !== "object") return json(400, { error: "invalid" });

  // Hidden field that only bots fill in: pretend it worked, send nothing.
  if (data.website) return json(200, { ok: true });

  const email = singleLine(data.email, 254);
  const subject = singleLine(data.subject, 200);
  const message = typeof data.message === "string" ? data.message.trim() : "";
  if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email) || !subject || !message) return json(400, { error: "invalid" });

  const { RESEND_API_KEY, RESEND_FROM_EMAIL, QUOTE_RECIPIENT_EMAIL } = process.env;
  if (!RESEND_API_KEY || !RESEND_FROM_EMAIL || !QUOTE_RECIPIENT_EMAIL) {
    console.error("Quote email is not configured.");
    return json(503, { error: "not_configured" });
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: RESEND_FROM_EMAIL, to: [QUOTE_RECIPIENT_EMAIL], reply_to: email, subject, text: message }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error("Resend rejected the quote email:", response.status);
      return json(502, { error: "send_failed" });
    }
  } catch (error) {
    console.error("Quote email request failed:", error instanceof Error ? error.name : "unknown");
    return json(502, { error: "send_failed" });
  }
  return json(200, { ok: true });
}
