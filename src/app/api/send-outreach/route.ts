export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/mailer";

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      leadId?: string;
      toEmail?: string;
      subject?: string;
      body?: string;
    };

    if (!body.leadId || !body.toEmail || !body.subject || !body.body) {
      return NextResponse.json(
        { error: "leadId, toEmail, subject, and body are required" },
        { status: 400 }
      );
    }

    const supabase = createSupabaseServerClient();
    const { data: lead, error: leadErr } = await supabase
      .from("so_leads")
      .select("id")
      .eq("id", body.leadId)
      .eq("user_id", userId)
      .single();

    if (leadErr || !lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const { messageId } = await sendEmail({
      to: body.toEmail.trim(),
      subject: body.subject.trim(),
      text: body.body,
    });

    await supabase
      .from("so_leads")
      .update({
        status: "sent",
        recipient_email: body.toEmail.trim(),
        drafted_subject: body.subject.trim(),
        drafted_body: body.body,
      })
      .eq("id", body.leadId)
      .eq("user_id", userId);

    await supabase.from("so_outreach_events").insert({
      lead_id: body.leadId,
      user_id: userId,
      recipient_email: body.toEmail.trim(),
      message_id: messageId,
    });

    return NextResponse.json({ success: true, messageId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send email";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
