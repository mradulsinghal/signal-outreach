import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const requestedProjectId = searchParams.get("projectId");

    const supabase = createSupabaseServerClient();

    const { data: projects, error: projErr } = await supabase
      .from("so_projects")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (projErr) {
      return NextResponse.json({ error: projErr.message }, { status: 500 });
    }

    const activeProject =
      (requestedProjectId
        ? (projects ?? []).find((p) => p.id === requestedProjectId)
        : (projects ?? [])[0]) || null;

    if (!activeProject) {
      return NextResponse.json({
        projects: [],
        activeProject: null,
        leads: [],
        scanLogs: [],
        outreachEvents: [],
        kpis: {
          verifiedCount: 0,
          sentCount: 0,
          avgIntent: 0,
          activeChannels: 0,
        },
      });
    }

    const [leadsRes, logsRes, eventsRes] = await Promise.all([
      supabase
        .from("so_leads")
        .select("*")
        .eq("project_id", activeProject.id)
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("so_scan_logs")
        .select("*")
        .eq("project_id", activeProject.id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("so_outreach_events")
        .select("*")
        .eq("user_id", userId)
        .order("sent_at", { ascending: false })
        .limit(50),
    ]);

    const leads = leadsRes.data ?? [];
    const scanLogs = logsRes.data ?? [];
    const outreachEvents = eventsRes.data ?? [];

    const verifiedCount = leads.length;
    const sentCount = leads.filter((l) => l.status === "sent").length;
    const avgIntent =
      verifiedCount > 0
        ? Math.round(
            leads.reduce((sum, l) => sum + (Number(l.intent_score) || 0), 0) / verifiedCount
          )
        : 0;
    const activeChannels = new Set(scanLogs.map((l) => l.channel)).size;

    return NextResponse.json({
      projects: projects ?? [],
      activeProject,
      leads,
      scanLogs,
      outreachEvents,
      kpis: {
        verifiedCount,
        sentCount,
        avgIntent,
        activeChannels,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load dashboard";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
