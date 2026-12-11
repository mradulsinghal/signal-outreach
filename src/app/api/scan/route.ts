export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runSingleRoundRobinEngine } from "@/lib/scrapers/roundRobin";
import { callLLM } from "@/lib/ai/modelRouter";
import { sendEmail } from "@/lib/email/mailer";
import { enrichAndVerifyEmail } from "@/lib/enrichment/enrichAndVerify";

interface QualifiedHit {
  index: number;
  intent_score: number;
  goal_fit_reason: string;
  drafted_subject: string;
  drafted_body: string;
  recipient_email?: string | null;
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { projectId?: string };
    if (!body.projectId) {
      return NextResponse.json({ error: "projectId is required" }, { status: 400 });
    }

    const supabase = createSupabaseServerClient();
    const { data: project, error: projErr } = await supabase
      .from("so_projects")
      .select("*")
      .eq("id", body.projectId)
      .eq("user_id", userId)
      .single();

    if (projErr || !project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const queries = Array.isArray(project.search_queries)
      ? (project.search_queries as string[])
      : [];

    const { count: logCount } = await supabase
      .from("so_scan_logs")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id);

    const { hits, channelStats, engineDiagnostics } = await runSingleRoundRobinEngine(
      queries,
      logCount ?? 0
    );
    const batch = hits.slice(0, 20);

    let qualifiedLeads: Array<Record<string, unknown>> = [];

    if (batch.length > 0) {
      const systemPrompt = `You are an elite B2B outbound SDR. Evaluate each scraped post against the user's ICP and Outreach Goal.
ICP: ${project.icp_summary}
Outreach Goal: ${project.outreach_goal}
Domain: ${project.domain}

For each post, return:
- "index": number (matching the input index)
- "intent_score": integer 0-100 (70+ means genuine buying intent or active pain point; <70 means noise, self-promotion, or off-ICP)
- "goal_fit_reason": 1 concise sentence explaining why this post fits or does not fit the goal
- "drafted_subject": short, natural cold email subject line referencing their post
- "drafted_body": concise 3-4 sentence personalized cold email referencing their exact post and offering a quick chat
- "recipient_email": email address if explicitly present in the post, otherwise null

Return ONLY valid JSON: { "results": [ ... ] }`;

      const userPrompt = JSON.stringify(
        batch.map((h, index) => ({
          index,
          source: h.source,
          author_name: h.author_name,
          post_title: h.post_title,
          post_snippet: h.post_snippet,
        }))
      );

      const llmRes = await callLLM<{ results: QualifiedHit[] }>(systemPrompt, userPrompt);
      const results = Array.isArray(llmRes.results) ? llmRes.results : [];

      const passing = results
        .filter(
          (r) => typeof r.intent_score === "number" && r.intent_score >= 60 && batch[r.index]
        )
        .slice(0, 20);

      if (passing.length > 0) {
        const rowsToUpsert = await Promise.all(
          passing.map(async (r) => {
            const hit = batch[r.index];
            const verifiedEmail = await enrichAndVerifyEmail({
              existingEmail: r.recipient_email,
              source: hit.source,
              authorName: hit.author_name,
              domain: project.domain,
              sourceUrl: hit.source_url,
            });
            return {
              project_id: project.id,
              user_id: userId,
              source: hit.source,
              source_url: hit.source_url,
              author_name: hit.author_name,
              recipient_email: verifiedEmail,
              post_title: hit.post_title,
              post_snippet: hit.post_snippet,
              intent_score: Math.min(100, Math.max(0, Math.round(r.intent_score))),
              goal_fit_reason: r.goal_fit_reason,
              drafted_subject: r.drafted_subject,
              drafted_body: r.drafted_body,
              status: "ready",
            };
          })
        );

        const { data: upserted, error: upsertErr } = await supabase
          .from("so_leads")
          .upsert(rowsToUpsert, { onConflict: "source_url" })
          .select();

        if (!upsertErr && upserted) {
          qualifiedLeads = upserted;
        }
      }
    }

    const verifiedAdded = qualifiedLeads.length;

    // Insert per-channel scan logs
    const scanLogRows = channelStats.map((stat) => ({
      project_id: project.id,
      channel: stat.channel,
      query_used: stat.query_used,
      raw_found: stat.raw_found,
      verified_added: qualifiedLeads.filter(
        (l) => String(l.source).toLowerCase() === stat.channel.toLowerCase()
      ).length,
    }));

    let insertedLogs: Array<Record<string, unknown>> = [];
    if (scanLogRows.length > 0) {
      const { data: logsData } = await supabase
        .from("so_scan_logs")
        .insert(scanLogRows)
        .select();
      if (logsData) insertedLogs = logsData;
    }

    // Send live email alert when new verified leads are added
    const alertRecipient = project.alert_email || process.env.GMAIL_USER;
    if (verifiedAdded > 0 && alertRecipient) {
      try {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const ctaUrl = `${appUrl}/dashboard?projectId=${project.id}&batch=ready`;
        const leadListHtml = qualifiedLeads
          .slice(0, 5)
          .map(
            (l) =>
              `<li style="margin-bottom:10px;"><strong>${String(l.source)}</strong> · ${String(
                l.intent_score
              )}% fit<br/>${String(l.post_title)}</li>`
          )
          .join("");

        await sendEmail({
          to: alertRecipient,
          subject: `🔥 ${verifiedAdded} Fresh Leads Ready (Last 24h) — 1-Click Send`,
          text: `${verifiedAdded} fresh leads are ready for ${project.domain}. Open ${ctaUrl} to send all in 1 click.`,
          html: `<div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #000;border-radius:12px;background:#ffffff;">
            <h2 style="margin-top:0;font-weight:400;">🔥 ${verifiedAdded} Fresh Leads Ready (Last 24h)</h2>
            <p style="color:#484848;">Your radar verified ${verifiedAdded} high-intent leads for <strong>${project.domain}</strong>:</p>
            <ul style="padding-left:18px;color:#1c1c1c;">${leadListHtml}</ul>
            <div style="margin-top:24px;">
              <a href="${ctaUrl}" style="display:inline-block;background:#ec580a;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:160px;font-weight:500;font-size:14px;">1-Click Send All ${verifiedAdded} Leads →</a>
            </div>
          </div>`,
        });
      } catch (emailErr) {
        console.error("[Scan Alert Email Error]", emailErr);
      }
    }

    return NextResponse.json({
      leads: qualifiedLeads,
      scanLogs: insertedLogs,
      verifiedAdded,
      engineDiagnostics,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Scan failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
