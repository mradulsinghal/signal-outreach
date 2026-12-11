import { NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { scrapeWebsite } from "@/lib/scrapers/scrapeWebsite";
import { callLLM } from "@/lib/ai/modelRouter";

interface ExtractedIcp {
  domain: string;
  icp_summary: string;
  pain_points: string[];
  outreach_goal: string;
  search_queries: string[];
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { url?: string };
    if (!body.url || !body.url.trim()) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    const { url, markdown } = await scrapeWebsite(body.url);
    const parsedDomain = new URL(url).hostname.replace(/^www\./, "");

    const systemPrompt = `You are an expert B2B GTM strategist. Analyze the provided website markdown and infer:
1. "domain": clean root domain (e.g. "linear.app")
2. "icp_summary": concise 1-2 sentence Ideal Customer Profile description
3. "pain_points": array of exactly 3 specific customer pain points this product solves
4. "outreach_goal": concise primary outreach goal (e.g. "Book 15-minute product demos")
5. "search_queries": array of exactly 4 high-intent buying search queries to find REAL PEOPLE actively asking for recommendations, switching tools, or complaining about competitors on Reddit, Hacker News, and GitHub. Include buyer-intent phrases like "looking for", "alternative to", "recommend", or "switching from" (e.g. "looking for alternative to Jira", "recommend tool for AI search ranking"). Avoid generic SEO blog titles.

Return ONLY valid JSON matching:
{
  "domain": string,
  "icp_summary": string,
  "pain_points": [string, string, string],
  "outreach_goal": string,
  "search_queries": [string, string, string, string]
}`;

    const extracted = await callLLM<ExtractedIcp>(
      systemPrompt,
      `Website URL: ${url}\n\nWebsite Content:\n${markdown}`
    );

    const user = await currentUser();
    const defaultAlertEmail = user?.emailAddresses?.[0]?.emailAddress || null;

    const supabase = createSupabaseServerClient();
    const { data: project, error } = await supabase
      .from("so_projects")
      .insert({
        user_id: userId,
        url,
        domain: extracted.domain || parsedDomain,
        icp_summary: extracted.icp_summary,
        pain_points: Array.isArray(extracted.pain_points) ? extracted.pain_points.slice(0, 3) : [],
        search_queries: Array.isArray(extracted.search_queries)
          ? extracted.search_queries.slice(0, 4)
          : [],
        outreach_goal: extracted.outreach_goal,
        alert_email: defaultAlertEmail,
        autopilot_active: true,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ project });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze URL";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
