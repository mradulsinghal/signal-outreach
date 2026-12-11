import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function PATCH(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      projectId?: string;
      icp_summary?: string;
      pain_points?: string[];
      outreach_goal?: string;
      alert_email?: string;
      autopilot_active?: boolean;
      search_queries?: string[];
      clearLeads?: boolean;
    };

    if (!body.projectId) {
      return NextResponse.json({ error: "projectId is required" }, { status: 400 });
    }

    const supabase = createSupabaseServerClient();

    if (body.clearLeads) {
      const { error: delErr } = await supabase
        .from("so_leads")
        .delete()
        .eq("project_id", body.projectId)
        .eq("user_id", userId);
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
      }
      return NextResponse.json({ cleared: true });
    }

    const updates: Record<string, unknown> = {};
    if (body.icp_summary !== undefined) updates.icp_summary = body.icp_summary;
    if (body.pain_points !== undefined) updates.pain_points = body.pain_points;
    if (body.outreach_goal !== undefined) updates.outreach_goal = body.outreach_goal;
    if (body.alert_email !== undefined) updates.alert_email = body.alert_email;
    if (body.autopilot_active !== undefined) updates.autopilot_active = body.autopilot_active;
    if (body.search_queries !== undefined) updates.search_queries = body.search_queries;

    const { data: project, error } = await supabase
      .from("so_projects")
      .update(updates)
      .eq("id", body.projectId)
      .eq("user_id", userId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ project });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update project";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
