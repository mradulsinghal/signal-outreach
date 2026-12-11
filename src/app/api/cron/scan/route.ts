export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runSingleRoundRobinEngine } from "@/lib/scrapers/roundRobin";
import { callLLM } from "@/lib/ai/modelRouter";
import { enrichAndVerifyEmail } from "@/lib/enrichment/enrichAndVerify";
import { sendEmail } from "@/lib/email/mailer";

interface QualifiedHit {
  index: number;
  intent_score: number;
  goal_fit_reason: string;
  drafted_subject: string;
  drafted_body: string;
  recipient_email?: string | null;
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const supabase = createSupabaseServerClient();
    const { data: projects, error } = await supabase
      .from("so_projects")
      .select("*")
      .eq("autopilot_active", true);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const summary: Array<{ domain: string; verifiedAdded: number }> = [];

    for (const project of projects ?? []) {
      const queries = Array.isArray(project.search_queries)
        ? (project.search_queries as string[])
        : [];
      if (queries.length === 0) continue;

      const { count: logCount } = await supabase
        .from("so_scan_logs")
        .select("id", { count: "exact", head: true })
        .eq("project_id", project.id);

      const { hits, channelStats } = await runSingleRoundRobinEngine(queries, logCount ?? 0);
      const batch = hits.slice(0, 20);
      let verifiedAdded = 0;

      if (batch.length > 0) {
        const systemPrompt = `You are an elite B2B outbound SDR. Evaluate each scraped post against the user's ICP and Outreach Goal.
ICP: ${project.icp_summary}
Outreach Goal: ${project.outreach_goal}
Domain: ${project.domain}

Return ONLY valid JSON: { "results": [{ "index": number, "intent_score": number, "goal_fit_reason": string, "drafted_subject": string, "drafted_body": string, "recipient_email": string | null }] }`;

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
        const passing = (llmRes.results ?? [])
          .filter((r) => typeof r.intent_score === "number" && r.intent_score >= 70 && batch[r.index])
          .slice(0, 20);

        if (passing.length > 0) {
          const rows = await Promise.all(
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
                user_id: project.user_id,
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

          const { data: upserted } = await supabase
            .from("so_leads")
            .upsert(rows, { onConflict: "source_url" })
            .select();

          verifiedAdded = upserted?.length ?? 0;
        }
      }

      if (channelStats.length > 0) {
        await supabase.from("so_scan_logs").insert(
          channelStats.map((s) => ({
            project_id: project.id,
            channel: s.channel,
            query_used: s.query_used,
            raw_found: s.raw_found,
            verified_added: verifiedAdded,
          }))
        );
      }

      const alertRecipient = project.alert_email || process.env.GMAIL_USER;
      if (verifiedAdded > 0 && alertRecipient) {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const ctaUrl = `${appUrl}/dashboard?projectId=${project.id}&batch=ready`;
        await sendEmail({
          to: alertRecipient,
          subject: `🔥 ${verifiedAdded} Fresh Leads Ready (Last 24h) — 1-Click Send`,
          text: `${verifiedAdded} fresh leads are ready for ${project.domain}. Open ${ctaUrl} to send all in 1 click.`,
        }).catch(() => {});
      }

      summary.push({ domain: project.domain, verifiedAdded });
    }

    return NextResponse.json({ ok: true, processed: summary.length, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cron scan failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
