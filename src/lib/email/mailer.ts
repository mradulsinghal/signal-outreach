import nodemailer from "nodemailer";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export async function sendEmail({
  to,
  subject,
  text,
  html,
  replyTo,
}: SendEmailInput): Promise<{ messageId: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendFrom = process.env.RESEND_FROM_EMAIL?.trim();

  // Primary: Resend custom domain if configured
  if (resendKey && resendFrom) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: resendFrom,
        to: [to],
        subject,
        text,
        html: html || text.replace(/\n/g, "<br/>"),
        reply_to: replyTo || undefined,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const data = (await res.json()) as { id?: string };
      return { messageId: data.id || `resend-${Date.now()}` };
    }
  }

  // Fallback: Gmail SMTP via Nodemailer
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

  if (!user || !pass) {
    throw new Error("GMAIL_USER or GMAIL_APP_PASSWORD is not configured in .env.local");
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user,
      pass,
    },
  });

  const info = await transporter.sendMail({
    from: `SignalOutreach <${user}>`,
    to,
    replyTo: replyTo || user,
    subject,
    text,
    html: html || text.replace(/\n/g, "<br/>"),
  });

  return { messageId: info.messageId };
}
