export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/mailer";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      projectId?: string;
      leadIds?: string[];
      overrideTestEmail?: string;
    };

    if (!body.projectId) {
      return NextResponse.json({ error: "projectId is required" }, { status: 400 });
    }

    const supabase = createSupabaseServerClient();
    let query = supabase
      .from("so_leads")
      .select("*")
      .eq("project_id", body.projectId)
      .eq("user_id", userId)
      .in("status", ["ready", "verified"]);

    if (Array.isArray(body.leadIds) && body.leadIds.length > 0) {
      query = query.in("id", body.leadIds);
    }

    const { data: leads, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const overrideEmail = body.overrideTestEmail?.trim() || "";
    let sentCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    for (const lead of leads ?? []) {
      const recipient = overrideEmail || (lead.recipient_email ? String(lead.recipient_email).trim() : "");
      if (!recipient) {
        skippedCount++;
        continue;
      }

      try {
        const { messageId } = await sendEmail({
          to: recipient,
          subject: String(lead.drafted_subject || `Quick note regarding ${lead.post_title}`),
          text: String(lead.drafted_body || ""),
        });

        await supabase
          .from("so_leads")
          .update({
            status: "sent",
            recipient_email: recipient,
          })
          .eq("id", lead.id)
          .eq("user_id", userId);

        await supabase.from("so_outreach_events").insert({
          lead_id: lead.id,
          user_id: userId,
          recipient_email: recipient,
          message_id: messageId,
        });

        sentCount++;
        await sleep(400);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${lead.author_name}: ${msg}`);
      }
    }

    return NextResponse.json({
      success: true,
      sentCount,
      skippedCount,
      errors,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Batch send failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
