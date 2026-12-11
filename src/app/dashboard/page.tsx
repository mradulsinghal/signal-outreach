"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { UserButton, useClerk, useUser } from "@clerk/nextjs";
import {
  LayoutGrid,
  Users,
  Mail,
  Target,
  Radio,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Plus,
  Trash2,
} from "lucide-react";

interface Project {
  id: string;
  user_id: string;
  url: string;
  domain: string;
  icp_summary: string;
  pain_points: string[];
  search_queries: string[];
  outreach_goal: string;
  alert_email: string | null;
  autopilot_active: boolean;
  created_at: string;
}

interface Lead {
  id: string;
  project_id: string;
  source: string;
  source_url: string;
  author_name: string;
  recipient_email: string | null;
  post_title: string;
  post_snippet: string;
  intent_score: number;
  goal_fit_reason: string;
  drafted_subject: string;
  drafted_body: string;
  status: string;
  created_at: string;
}

interface ScanLog {
  id: string;
  project_id: string;
  channel: string;
  query_used: string;
  raw_found: number;
  verified_added: number;
  created_at: string;
}

interface OutreachEvent {
  id: string;
  lead_id: string;
  recipient_email: string;
  message_id: string;
  sent_at: string;
}

interface DashboardResponse {
  projects: Project[];
  activeProject: Project | null;
  leads: Lead[];
  scanLogs: ScanLog[];
  outreachEvents: OutreachEvent[];
  kpis: {
    verifiedCount: number;
    sentCount: number;
    avgIntent: number;
    activeChannels: number;
  };
}

type DashView = "overview" | "leads" | "outreach" | "icp" | "channels" | "settings";

function toCustomerChannel(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("reddit")) return "Reddit";
  if (lower.includes("hacker")) return "Hacker News";
  if (lower.includes("github")) return "GitHub";
  if (lower.includes("indie")) return "IndieHackers";
  return "Web";
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useClerk();

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [dashView, setDashView] = useState<DashView>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Scan progress state
  const [scanStage, setScanStage] = useState<string | null>(null);
  const [newUrlInput, setNewUrlInput] = useState("");
  const [showAddSiteModal, setShowAddSiteModal] = useState(false);

  // Filters
  const [sourceFilter, setSourceFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Slide-over Drawer
  const [drawerLead, setDrawerLead] = useState<Lead | null>(null);
  const [drawerToEmail, setDrawerToEmail] = useState("");
  const [drawerSubject, setDrawerSubject] = useState("");
  const [drawerBody, setDrawerBody] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);

  // Editable ICP & Settings state
  const [icpSummary, setIcpSummary] = useState("");
  const [outreachGoal, setOutreachGoal] = useState("");
  const [painPointsText, setPainPointsText] = useState("");
  const [queriesText, setQueriesText] = useState("");
  const [alertEmail, setAlertEmail] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderSignature, setSenderSignature] = useState("");
  const [savingProject, setSavingProject] = useState(false);
  const [clearingLeads, setClearingLeads] = useState(false);

  // Batch send state
  const [showTestEmailInput, setShowTestEmailInput] = useState(false);
  const [overrideTestEmail, setOverrideTestEmail] = useState("");
  const [sendingBatch, setSendingBatch] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string; isError?: boolean }>>([]);

  const showToast = useCallback((msg: string, isError = false) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  useEffect(() => {
    try {
      const savedName = localStorage.getItem("so_sender_name");
      const savedSig = localStorage.getItem("so_sender_sig");
      if (savedName) setSenderName(savedName);
      if (savedSig) setSenderSignature(savedSig);
    } catch {
      // Ignore
    }
  }, []);

  const fetchDashboard = useCallback(
    async (projectId?: string) => {
      try {
        const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
        const res = await fetch(`/api/dashboard${qs}`);
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || "Failed to load dashboard");
        }
        const json = (await res.json()) as DashboardResponse;
        setData(json);

        if (json.activeProject) {
          setIcpSummary(json.activeProject.icp_summary || "");
          setOutreachGoal(json.activeProject.outreach_goal || "");
          setPainPointsText((json.activeProject.pain_points || []).join("\n"));
          setQueriesText((json.activeProject.search_queries || []).join("\n"));
          setAlertEmail(json.activeProject.alert_email || "");
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to load dashboard", true);
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  const runScanForProject = useCallback(
    async (projectId: string) => {
      try {
        setScanStage("Scanning channels…");
        const scanRes = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId }),
        });
        if (!scanRes.ok) {
          const err = (await scanRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || "Scan failed");
        }
        setScanStage("Qualifying leads…");
        const scanJson = (await scanRes.json()) as { verifiedAdded?: number };
        await fetchDashboard(projectId);
        showToast(`Scan complete: ${scanJson.verifiedAdded ?? 0} verified lead(s) added`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Scan failed", true);
      } finally {
        setScanStage(null);
      }
    },
    [fetchDashboard, showToast]
  );

  const runAnalyzeAndScan = useCallback(
    async (rawUrl: string) => {
      try {
        setScanStage("Analyzing your site…");
        const analyzeRes = await fetch("/api/analyze-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: rawUrl }),
        });
        if (!analyzeRes.ok) {
          const err = (await analyzeRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || "Failed to analyze URL");
        }
        setScanStage("Extracting ICP…");
        const { project } = (await analyzeRes.json()) as { project: Project };
        setShowAddSiteModal(false);
        setNewUrlInput("");
        await fetchDashboard(project.id);
        await runScanForProject(project.id);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "URL analysis failed", true);
        setScanStage(null);
      }
    },
    [fetchDashboard, runScanForProject, showToast]
  );

  useEffect(() => {
    const urlParam = searchParams.get("url");
    const projectIdParam = searchParams.get("projectId");
    let pendingUrl: string | null = null;
    try {
      pendingUrl = sessionStorage.getItem("pending_url");
      if (pendingUrl) sessionStorage.removeItem("pending_url");
    } catch {
      // Ignore
    }

    const targetUrl = urlParam || pendingUrl;
    if (targetUrl) {
      if (urlParam) {
        router.replace("/dashboard");
      }
      void runAnalyzeAndScan(targetUrl);
    } else {
      void fetchDashboard(projectIdParam || undefined);
    }
  }, [searchParams, router, runAnalyzeAndScan, fetchDashboard]);

  // Background Autopilot: auto-rotates engines every 60s when autopilot_active is true
  useEffect(() => {
    const proj = data?.activeProject;
    if (!proj || !proj.autopilot_active || scanStage) return;

    const timer = setInterval(() => {
      void runScanForProject(proj.id);
    }, 60000);

    return () => clearInterval(timer);
  }, [data?.activeProject, scanStage, runScanForProject]);

  function openLeadDrawer(lead: Lead) {
    setDrawerLead(lead);
    setDrawerToEmail(lead.recipient_email || "");
    setDrawerSubject(lead.drafted_subject || "");
    let body = lead.drafted_body || "";
    if (senderSignature.trim() && !body.includes(senderSignature.trim())) {
      body = `${body.trim()}\n\n${senderSignature.trim()}`;
    }
    setDrawerBody(body);
  }

  async function handleSendOutreach() {
    if (!drawerLead) return;
    if (!drawerToEmail.trim()) {
      showToast("Please enter a recipient email address", true);
      return;
    }
    setSendingEmail(true);
    try {
      const res = await fetch("/api/send-outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: drawerLead.id,
          toEmail: drawerToEmail.trim(),
          subject: drawerSubject.trim(),
          body: drawerBody,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Failed to send outreach");
      }
      showToast(`Email sent live to ${drawerToEmail.trim()}`);
      setDrawerLead(null);
      await fetchDashboard(data?.activeProject?.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to send email", true);
    } finally {
      setSendingEmail(false);
    }
  }

  async function handleSaveProject(overrides?: Partial<Project>) {
    if (!data?.activeProject) return;
    setSavingProject(true);
    try {
      try {
        localStorage.setItem("so_sender_name", senderName);
        localStorage.setItem("so_sender_sig", senderSignature);
      } catch {
        // Ignore
      }

      const payload = {
        projectId: data.activeProject.id,
        icp_summary: overrides?.icp_summary ?? icpSummary,
        outreach_goal: overrides?.outreach_goal ?? outreachGoal,
        pain_points:
          overrides?.pain_points ??
          painPointsText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        search_queries:
          overrides?.search_queries ??
          queriesText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        alert_email: overrides?.alert_email ?? alertEmail,
        autopilot_active: overrides?.autopilot_active ?? data.activeProject.autopilot_active,
      };
      const res = await fetch("/api/project", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Failed to save settings");
      }
      showToast("Settings saved");
      await fetchDashboard(data.activeProject.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Save failed", true);
    } finally {
      setSavingProject(false);
    }
  }

  async function handleClearOldLeads() {
    if (!data?.activeProject) return;
    setClearingLeads(true);
    try {
      const res = await fetch("/api/project", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: data.activeProject.id,
          clearLeads: true,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Failed to clear leads");
      }
      showToast("Cleared leads for this project");
      await fetchDashboard(data.activeProject.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to clear leads", true);
    } finally {
      setClearingLeads(false);
    }
  }

  async function handleSendBatch() {
    if (!activeProject) return;
    setSendingBatch(true);
    try {
      const res = await fetch("/api/send-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: activeProject.id,
          overrideTestEmail: showTestEmailInput ? overrideTestEmail.trim() || undefined : undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        sentCount?: number;
        skippedCount?: number;
        errors?: string[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Batch send failed");
      }
      if (json.errors && json.errors.length > 0) {
        showToast(`Sent ${json.sentCount ?? 0}, errors: ${json.errors[0]}`, true);
      } else {
        showToast(
          `Batch complete: ${json.sentCount ?? 0} sent, ${json.skippedCount ?? 0} skipped`
        );
      }
      await fetchDashboard(activeProject.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Batch send failed", true);
    } finally {
      setSendingBatch(false);
    }
  }

  const activeProject = data?.activeProject ?? null;
  const leads = data?.leads ?? [];
  const scanLogs = data?.scanLogs ?? [];
  const outreachEvents = data?.outreachEvents ?? [];
  const kpis = data?.kpis ?? { verifiedCount: 0, sentCount: 0, avgIntent: 0, activeChannels: 0 };
  const readyCount = leads.filter((l) => l.status === "ready" || l.status === "verified").length;
  const batchParam = searchParams.get("batch") === "ready";

  const uniqueSources = ["All", ...Array.from(new Set(leads.map((l) => l.source)))];
  const filteredLeads = leads.filter((l) => {
    const matchSource = sourceFilter === "All" || l.source === sourceFilter;
    const matchStatus = statusFilter === "All" || l.status === statusFilter;
    return matchSource && matchStatus;
  });

  const navItems: Array<{ key: DashView; label: string; icon: React.ReactNode }> = [
    { key: "overview", label: "Overview", icon: <LayoutGrid size={16} /> },
    { key: "leads", label: "Verified Leads", icon: <Users size={16} /> },
    { key: "outreach", label: "Outreach & Alerts", icon: <Mail size={16} /> },
    { key: "icp", label: "ICP & Goal", icon: <Target size={16} /> },
    { key: "channels", label: "Sources", icon: <Radio size={16} /> },
    { key: "settings", label: "Settings", icon: <Settings size={16} /> },
  ];

  const viewTitles: Record<DashView, string> = {
    overview: "Overview",
    leads: "Verified Leads",
    outreach: "Outreach & Alerts",
    icp: "ICP & Goal",
    channels: "Sources",
    settings: "Settings",
  };

  return (
    <div className="min-h-screen bg-canvasCream text-onyx">
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-onyx/40 z-40 lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed top-0 left-0 bottom-0 ${
          sidebarCollapsed ? "w-[76px]" : "w-[256px]"
        } bg-charcoalDepth text-paperWhite border-r border-graphite z-50 flex flex-col justify-between transform transition-all duration-200 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="px-4 pt-5 pb-4 border-b border-graphite space-y-3">
            <div
              className={`flex items-center ${
                sidebarCollapsed ? "flex-col gap-3" : "justify-between gap-2"
              }`}
            >
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 text-paperWhite hover:opacity-85 min-w-0"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="shrink-0"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.5" />
                  <path
                    d="M12 6.5A5.5 5.5 0 0 1 17.5 12"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                </svg>
                {!sidebarCollapsed && (
                  <span className="text-[15px] font-medium tracking-[-0.02em] truncate">
                    SignalOutreach
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                className="hidden lg:inline-flex text-mist hover:text-paperWhite p-1 rounded cursor-pointer"
                title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="lg:hidden text-mist hover:text-paperWhite p-1"
              >
                ✕
              </button>
            </div>

            {!sidebarCollapsed && data && data.projects.length > 0 && (
              <select
                value={activeProject?.id || ""}
                onChange={(e) => void fetchDashboard(e.target.value)}
                className="w-full px-3 py-1.5 rounded-[99px] bg-graphite border border-stone/60 text-[12px] text-paperWhite outline-none"
              >
                {data.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.domain}
                  </option>
                ))}
              </select>
            )}
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setDashView(item.key);
                  setMobileMenuOpen(false);
                }}
                title={sidebarCollapsed ? item.label : undefined}
                className={`sidebar-nav-item ${dashView === item.key ? "active" : ""} ${
                  sidebarCollapsed ? "justify-center px-0" : ""
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  {item.icon}
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </span>
                {!sidebarCollapsed && item.key === "leads" && (
                  <span className="px-2 py-0.5 rounded-[99px] bg-paperWhite text-onyx text-[11px] font-medium">
                    {leads.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* User Account Footer */}
        <div className="p-3 border-t border-graphite space-y-2.5">
          {!sidebarCollapsed && (
            <div className="rounded-[12px] bg-graphite p-3 border border-stone/40 flex items-center gap-2.5">
              {user?.imageUrl ? (
                <img
                  src={user.imageUrl}
                  alt={user.fullName || "User"}
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-charcoalDepth border border-stone flex items-center justify-center text-[11px] shrink-0">
                  {(user?.firstName?.[0] || "U").toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-paperWhite truncate">
                  {user?.fullName || user?.firstName || "Account"}
                </div>
                <div className="text-[11px] text-mist truncate">
                  {user?.primaryEmailAddress?.emailAddress || ""}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void signOut({ redirectUrl: "/" })}
            title="Sign Out"
            className={`w-full flex items-center ${
              sidebarCollapsed ? "justify-center" : "justify-center gap-2"
            } px-3 py-2 rounded-[160px] border border-stone/50 text-[12px] font-medium text-mist hover:text-paperWhite hover:border-paperWhite/50 transition-colors cursor-pointer`}
          >
            <LogOut size={14} />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div
        className={`${
          sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-[256px]"
        } min-h-screen flex flex-col transition-all duration-200`}
      >
        <header className="sticky top-0 z-30 h-[64px] bg-paperWhite border-b border-onyx px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-[99px] border border-onyx text-onyx"
              aria-label="Open menu"
            >
              ☰
            </button>
            <h1 className="font-serif font-light text-[24px] tracking-[-0.02em] text-onyx truncate">
              {viewTitles[dashView]}
            </h1>
            {scanStage && (
              <span className="hidden md:inline-flex items-center gap-2 px-3 py-1 rounded-[160px] border border-onyx/25 bg-canvasCream text-[12px] text-onyx font-medium">
                <span className="w-2 h-2 rounded-full bg-amberCurtain pulse-dot" />
                {scanStage}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeProject && (
              <button
                type="button"
                disabled={Boolean(scanStage)}
                onClick={() => void runScanForProject(activeProject.id)}
                className="btn-graphite-pill"
              >
                {scanStage ? "Scanning…" : "Run Live Scan"}
              </button>
            )}
            <UserButton />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {loading ? (
            <div className="rounded-[12px] bg-paperWhite border border-onyx p-10 text-center text-stone">
              Loading your SignalOutreach workspace…
            </div>
          ) : !activeProject ? (
            <div className="rounded-[12px] bg-paperWhite border border-onyx p-10 max-w-[640px] mx-auto text-center space-y-5">
              <h2 className="v7-heading text-onyx">Launch your first live scan</h2>
              <p className="text-[14px] text-stone">
                Enter your startup website URL below. SignalOutreach will analyze your site,
                identify your ideal buyers, and find fresh high-intent leads from the last 24
                hours.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newUrlInput.trim()) void runAnalyzeAndScan(newUrlInput.trim());
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={newUrlInput}
                  onChange={(e) => setNewUrlInput(e.target.value)}
                  placeholder="https://yourstartup.com"
                  className="v7-input-pill flex-1"
                  required
                />
                <button
                  type="submit"
                  disabled={Boolean(scanStage)}
                  className="btn-graphite-pill shrink-0"
                >
                  {scanStage ? "Running…" : "Analyze & Scan →"}
                </button>
              </form>
            </div>
          ) : (
            <>
              {/* 1-CLICK BATCH DISPATCH BANNER — ONLY ON OVERVIEW & VERIFIED LEADS */}
              {(dashView === "overview" || dashView === "leads") &&
                (readyCount > 0 || batchParam) && (
                  <div className="mb-6 rounded-[12px] bg-paperWhite border border-onyx p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.06em] text-amberCurtain font-medium mb-1">
                        1-Click Batch Dispatch
                      </div>
                      <div className="font-serif font-light text-[22px] text-onyx">
                        {readyCount} Fresh Leads Ready (Last 24h)
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTestEmailInput((v) => !v)}
                        className="mt-1.5 text-[12px] text-foil hover:text-onyx underline underline-offset-4 cursor-pointer"
                      >
                        {showTestEmailInput
                          ? "Hide test email override"
                          : "Send test to my email instead"}
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      {showTestEmailInput && (
                        <input
                          type="email"
                          value={overrideTestEmail}
                          onChange={(e) => setOverrideTestEmail(e.target.value)}
                          placeholder="your@email.com"
                          className="v7-input-pill min-w-[220px]"
                        />
                      )}
                      <button
                        type="button"
                        disabled={sendingBatch || readyCount === 0}
                        onClick={() => void handleSendBatch()}
                        className="px-5 py-2.5 rounded-[160px] bg-amberCurtain text-paperWhite border border-onyx text-[13px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {sendingBatch
                          ? "Sending Batch…"
                          : `Send All (${readyCount}) in 1 Click`}
                      </button>
                    </div>
                  </div>
                )}

              {/* VIEW 1: OVERVIEW */}
              {dashView === "overview" && (
                <section className="space-y-6">
                  <div className="amber-stage rounded-[12px] text-paperWhite p-6 sm:p-8">
                    <div className="amber-curtain-streaks" aria-hidden="true" />
                    <div className="relative z-10">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-6 border-b border-paperWhite/25 text-[12px]">
                        <span>
                          Active Domain:{" "}
                          <strong className="font-medium">{activeProject.domain}</strong>
                        </span>
                        <span className="text-paperWhite/80">
                          Goal: {activeProject.outreach_goal}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                        <div>
                          <div className="v7-dash-stat text-paperWhite mb-1">
                            {kpis.verifiedCount}
                          </div>
                          <div className="text-[13px] text-paperWhite/85">Verified Leads</div>
                        </div>
                        <div>
                          <div className="v7-dash-stat text-paperWhite mb-1">{kpis.sentCount}</div>
                          <div className="text-[13px] text-paperWhite/85">Emails Sent</div>
                        </div>
                        <div>
                          <div className="v7-dash-stat text-paperWhite mb-1">
                            {kpis.avgIntent}%
                          </div>
                          <div className="text-[13px] text-paperWhite/85">Avg Intent Score</div>
                        </div>
                        <div>
                          <div className="v7-dash-stat text-paperWhite mb-1">
                            {kpis.activeChannels}
                          </div>
                          <div className="text-[13px] text-paperWhite/85">Active Sources</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 rounded-[12px] bg-paperWhite border border-onyx overflow-hidden">
                      <div className="px-6 py-4 border-b border-onyx flex items-center justify-between">
                        <h2 className="font-serif font-light text-[22px] text-onyx">
                          Recent Verified Leads
                        </h2>
                        <button
                          type="button"
                          onClick={() => setDashView("leads")}
                          className="text-[12px] font-medium text-midnightInk underline underline-offset-4"
                        >
                          View all →
                        </button>
                      </div>
                      {leads.length === 0 ? (
                        <div className="p-6 text-[13px] text-stone">
                          No verified leads yet. Click <strong>Run Live Scan</strong> to find fresh
                          buyers from the last 24 hours.
                        </div>
                      ) : (
                        <div className="divide-y divide-onyx/10">
                          {leads.slice(0, 5).map((lead) => (
                            <div
                              key={lead.id}
                              onClick={() => openLeadDrawer(lead)}
                              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-canvasCream transition-colors"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-[12px] mb-1">
                                  <span className="font-medium text-onyx">{lead.author_name}</span>
                                  <span className="px-2 py-0.5 rounded-[99px] border border-onyx/25 text-[11px]">
                                    {toCustomerChannel(lead.source)}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-[99px] bg-onyx text-paperWhite text-[11px] font-medium">
                                    {lead.intent_score}% Fit
                                  </span>
                                </div>
                                <div className="text-[13px] text-stone truncate">
                                  {lead.post_title}
                                </div>
                              </div>
                              <span className="btn-white-pill py-1.5 px-3.5 text-[12px] shrink-0 self-start sm:self-auto">
                                {lead.status === "sent" ? "Sent ✓" : "Review & Send →"}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-5 rounded-[12px] bg-charcoalDepth text-paperWhite border border-graphite p-6 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-graphite">
                          <h2 className="font-serif font-light text-[20px] text-paperWhite">
                            Recent Activity
                          </h2>
                          <span className="px-2.5 py-0.5 rounded-[99px] bg-graphite text-[11px] text-mist">
                            Last 24h
                          </span>
                        </div>
                        {scanLogs.length === 0 ? (
                          <div className="text-[12px] text-mist">No activity recorded yet.</div>
                        ) : (
                          <div className="space-y-2.5 text-[12px]">
                            {scanLogs.slice(0, 7).map((log) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between gap-3 pb-2 border-b border-graphite/60 last:border-0"
                              >
                                <div className="flex items-center min-w-0 flex-1">
                                  <span className="font-medium text-paperWhite shrink-0">
                                    {toCustomerChannel(log.channel)}
                                  </span>
                                  <span className="text-mist ml-2 truncate">
                                    · {log.query_used}
                                  </span>
                                </div>
                                <span className="text-paperWhite shrink-0">
                                  {log.verified_added} high-intent
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* VIEW 2: VERIFIED LEADS */}
              {dashView === "leads" && (
                <section className="space-y-5">
                  <div className="flex flex-wrap items-center gap-2">
                    {uniqueSources.map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setSourceFilter(src)}
                        className={
                          sourceFilter === src
                            ? "btn-graphite-pill py-1.5 px-4 text-[12px]"
                            : "btn-white-pill py-1.5 px-4 text-[12px]"
                        }
                      >
                        {src === "All" ? "All Sources" : toCustomerChannel(src)}
                      </button>
                    ))}
                    <span className="mx-2 text-mist">|</span>
                    {["All", "ready", "sent"].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={
                          statusFilter === st
                            ? "btn-graphite-pill py-1.5 px-4 text-[12px]"
                            : "btn-white-pill py-1.5 px-4 text-[12px]"
                        }
                      >
                        {st === "All" ? "All Status" : st.toUpperCase()}
                      </button>
                    ))}
                  </div>

                  <div className="rounded-[12px] bg-paperWhite border border-onyx overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-onyx bg-canvasCream/70 text-[11px] uppercase tracking-[0.04em] text-foil">
                            <th className="py-3.5 px-5 font-medium">Author</th>
                            <th className="py-3.5 px-4 font-medium">Source</th>
                            <th className="py-3.5 px-4 font-medium">Post</th>
                            <th className="py-3.5 px-4 font-medium">Intent</th>
                            <th className="py-3.5 px-4 font-medium">Status</th>
                            <th className="py-3.5 px-5 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-onyx/10 text-[13px]">
                          {filteredLeads.map((l) => (
                            <tr
                              key={l.id}
                              onClick={() => openLeadDrawer(l)}
                              className="hover:bg-canvasCream/70 cursor-pointer transition-colors"
                            >
                              <td className="py-3.5 px-5 font-medium text-onyx">
                                {l.author_name}
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="px-2.5 py-0.5 rounded-[99px] border border-onyx/25 text-[11px]">
                                  {toCustomerChannel(l.source)}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 max-w-[300px] text-stone truncate">
                                {l.post_title}
                              </td>
                              <td className="py-3.5 px-4 font-medium text-onyx">
                                {l.intent_score}%
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2.5 py-0.5 rounded-[99px] text-[11px] font-medium ${
                                    l.status === "sent"
                                      ? "bg-onyx text-paperWhite"
                                      : "border border-onyx text-onyx"
                                  }`}
                                >
                                  {l.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-5 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openLeadDrawer(l);
                                  }}
                                  className="btn-white-pill py-1 px-3.5 text-[12px]"
                                >
                                  Review &amp; Send →
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>
              )}

              {/* VIEW 3: OUTREACH & ALERTS */}
              {dashView === "outreach" && (
                <section className="space-y-6">
                  <div className="rounded-[12px] bg-paperWhite border border-onyx p-6">
                    <h2 className="font-serif font-light text-[22px] text-onyx mb-2">
                      Instant Email Alert Configuration
                    </h2>
                    <p className="text-[12px] text-foil mb-4">
                      Whenever a scan verifies new leads, an HTML summary is sent to this address.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="email"
                        value={alertEmail}
                        onChange={(e) => setAlertEmail(e.target.value)}
                        placeholder="founder@company.com"
                        className="v7-input-pill flex-1"
                      />
                      <button
                        type="button"
                        disabled={savingProject}
                        onClick={() => void handleSaveProject({ alert_email: alertEmail })}
                        className="btn-graphite-pill"
                      >
                        {savingProject ? "Saving…" : "Save Alert Email"}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-[12px] bg-paperWhite border border-onyx overflow-hidden">
                    <div className="px-6 py-4 border-b border-onyx bg-canvasCream/70">
                      <h2 className="font-serif font-light text-[20px] text-onyx">
                        Sent Outreach History
                      </h2>
                    </div>
                    {outreachEvents.length === 0 ? (
                      <div className="p-6 text-[13px] text-stone">
                        No outreach emails sent yet. Open any lead to send in 1 click.
                      </div>
                    ) : (
                      <table className="w-full text-left border-collapse text-[13px]">
                        <thead>
                          <tr className="border-b border-onyx text-[11px] uppercase tracking-[0.04em] text-foil">
                            <th className="py-3 px-5 font-medium">Recipient</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-5 font-medium text-right">Sent At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-onyx/10">
                          {outreachEvents.map((ev) => (
                            <tr key={ev.id}>
                              <td className="py-3 px-5 font-medium text-onyx">
                                {ev.recipient_email}
                              </td>
                              <td className="py-3 px-4">
                                <span className="px-2.5 py-0.5 rounded-[99px] bg-onyx text-paperWhite text-[11px] font-medium">
                                  Delivered
                                </span>
                              </td>
                              <td className="py-3 px-5 text-right text-stone">
                                {new Date(ev.sent_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              )}

              {/* VIEW 4: ICP & GOAL */}
              {dashView === "icp" && (
                <section className="rounded-[12px] bg-paperWhite border border-onyx p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-serif font-light text-[24px] text-onyx">
                        AI-Extracted ICP &amp; Outreach Goal
                      </h2>
                      <p className="text-[14px] text-foil mt-1">
                        Used automatically on every live scan to qualify high-intent buyers.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(scanStage)}
                        onClick={() => void runAnalyzeAndScan(activeProject.url)}
                        className="btn-white-pill"
                      >
                        {scanStage ? "Re-Identifying…" : "Re-Identify with AI"}
                      </button>
                      <button
                        type="button"
                        disabled={savingProject}
                        onClick={() => void handleSaveProject()}
                        className="btn-graphite-pill"
                      >
                        {savingProject ? "Saving…" : "Save Changes"}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="md:col-span-2">
                      <label className="block text-[13px] font-medium text-onyx mb-2">
                        ICP Summary
                      </label>
                      <textarea
                        rows={3}
                        value={icpSummary}
                        onChange={(e) => setIcpSummary(e.target.value)}
                        className="w-full rounded-[12px] border border-onyx bg-paperWhite p-4 text-[15px] text-onyx leading-[1.6] outline-none focus:border-midnightInk"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[13px] font-medium text-onyx mb-2">
                        Outreach Goal
                      </label>
                      <input
                        type="text"
                        value={outreachGoal}
                        onChange={(e) => setOutreachGoal(e.target.value)}
                        className="v7-input-pill w-full text-[15px] py-3 px-5"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-onyx mb-2">
                        Pain Points (one per line)
                      </label>
                      <textarea
                        rows={5}
                        value={painPointsText}
                        onChange={(e) => setPainPointsText(e.target.value)}
                        className="w-full rounded-[12px] border border-onyx bg-paperWhite p-4 text-[15px] text-onyx leading-[1.6] outline-none focus:border-midnightInk"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-onyx mb-2">
                        High-Intent Search Queries (one per line)
                      </label>
                      <textarea
                        rows={5}
                        value={queriesText}
                        onChange={(e) => setQueriesText(e.target.value)}
                        className="w-full rounded-[12px] border border-onyx bg-paperWhite p-4 text-[15px] text-onyx leading-[1.6] outline-none focus:border-midnightInk"
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* VIEW 5: SOURCES */}
              {dashView === "channels" && (
                <section className="space-y-6">
                  <div className="flex items-center justify-between">
                    <p className="text-[14px] text-stone">
                      Recent buyer discovery activity across your monitored sources.
                    </p>
                    <button
                      type="button"
                      disabled={Boolean(scanStage)}
                      onClick={() => void runScanForProject(activeProject.id)}
                      className="btn-graphite-pill"
                    >
                      {scanStage ? "Scanning…" : "Scan Sources Now"}
                    </button>
                  </div>

                  <div className="rounded-[12px] bg-paperWhite border border-onyx overflow-hidden">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-onyx bg-canvasCream/70 text-[11px] uppercase tracking-[0.04em] text-foil">
                          <th className="py-3.5 px-5 font-medium">Source</th>
                          <th className="py-3.5 px-4 font-medium">Search Topic</th>
                          <th className="py-3.5 px-4 font-medium">Verified Leads</th>
                          <th className="py-3.5 px-5 font-medium text-right">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-onyx/10">
                        {scanLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-3.5 px-5 font-medium text-onyx">
                              {toCustomerChannel(log.channel)}
                            </td>
                            <td className="py-3.5 px-4 text-stone">{log.query_used}</td>
                            <td className="py-3.5 px-4 font-medium">{log.verified_added}</td>
                            <td className="py-3.5 px-5 text-right text-foil">
                              {new Date(log.created_at).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* VIEW 6: CUSTOMER SETTINGS */}
              {dashView === "settings" && (
                <section className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="rounded-[12px] bg-paperWhite border border-onyx p-6 space-y-4">
                      <h2 className="font-serif font-light text-[22px] text-onyx">
                        Notifications &amp; Autopilot
                      </h2>
                      <div>
                        <label className="block text-[12px] font-medium text-onyx mb-1.5">
                          Alert Email
                        </label>
                        <input
                          type="email"
                          value={alertEmail}
                          onChange={(e) => setAlertEmail(e.target.value)}
                          placeholder="founder@company.com"
                          className="v7-input-pill w-full"
                        />
                      </div>

                      <div className="flex items-center justify-between p-3.5 rounded-[12px] bg-canvasCream border border-onyx/20">
                        <div>
                          <div className="text-[13px] font-medium text-onyx">
                            24/7 Autopilot Scanning
                          </div>
                          <div className="text-[12px] text-foil">
                            {activeProject.autopilot_active ? "Active" : "Paused"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveProject({
                              autopilot_active: !activeProject.autopilot_active,
                            })
                          }
                          className={`v7-toggle ${activeProject.autopilot_active ? "on" : ""}`}
                          aria-label="Toggle Autopilot"
                        />
                      </div>
                    </div>

                    <div className="rounded-[12px] bg-paperWhite border border-onyx p-6 space-y-4">
                      <h2 className="font-serif font-light text-[22px] text-onyx">
                        Outreach Sender Identity
                      </h2>
                      <div>
                        <label className="block text-[12px] font-medium text-onyx mb-1.5">
                          Sender Name
                        </label>
                        <input
                          type="text"
                          value={senderName}
                          onChange={(e) => setSenderName(e.target.value)}
                          placeholder="Alex · Founder"
                          className="v7-input-pill w-full"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium text-onyx mb-1.5">
                          Email Signature
                        </label>
                        <textarea
                          rows={3}
                          value={senderSignature}
                          onChange={(e) => setSenderSignature(e.target.value)}
                          placeholder="Best,&#10;Alex"
                          className="w-full rounded-[12px] border border-onyx bg-paperWhite p-3.5 text-[13px] text-onyx outline-none focus:border-midnightInk"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingProject}
                          onClick={() => void handleSaveProject()}
                          className="btn-graphite-pill"
                        >
                          {savingProject ? "Saving…" : "Save Settings"}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[12px] bg-paperWhite border border-onyx p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-serif font-light text-[22px] text-onyx">
                        Project Management
                      </h2>
                      <p className="text-[12px] text-foil">
                        Manage leads for <strong>{activeProject.domain}</strong> or add a new
                        website.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={clearingLeads}
                        onClick={() => void handleClearOldLeads()}
                        className="btn-ghost-dark inline-flex items-center gap-2"
                      >
                        <Trash2 size={14} />
                        {clearingLeads ? "Clearing…" : "Clear Old Leads"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddSiteModal(true)}
                        className="btn-graphite-pill inline-flex items-center gap-2"
                      >
                        <Plus size={14} />
                        Add New Website
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* Add New Website Modal */}
      {showAddSiteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-onyx/45">
          <div className="w-full max-w-[440px] rounded-[12px] bg-paperWhite border border-onyx p-6 v7-overlay-shadow">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif font-light text-[24px] text-onyx">Add New Website</h3>
              <button
                type="button"
                onClick={() => setShowAddSiteModal(false)}
                className="text-foil hover:text-onyx"
              >
                ✕
              </button>
            </div>
            <p className="text-[13px] text-stone mb-4">
              Enter your website URL to infer its ICP and launch a fresh 24-hour lead scan.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newUrlInput.trim()) void runAnalyzeAndScan(newUrlInput.trim());
              }}
              className="space-y-4"
            >
              <input
                type="text"
                value={newUrlInput}
                onChange={(e) => setNewUrlInput(e.target.value)}
                placeholder="https://yourstartup.com"
                className="v7-input-pill w-full"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSiteModal(false)}
                  className="btn-ghost-dark"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(scanStage)}
                  className="btn-graphite-pill"
                >
                  {scanStage ? "Analyzing…" : "Analyze & Scan →"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Right Slide-Over 1-Click Send Drawer */}
      {drawerLead && (
        <>
          <div onClick={() => setDrawerLead(null)} className="fixed inset-0 bg-onyx/35 z-50" />
          <aside className="fixed top-0 right-0 bottom-0 w-full max-w-[520px] bg-paperWhite border-l border-onyx z-50 flex flex-col">
            <div className="px-6 py-4 border-b border-onyx flex items-center justify-between gap-3 bg-canvasCream/70">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-serif font-light text-[24px] text-onyx">
                    {drawerLead.author_name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-[99px] bg-onyx text-paperWhite text-[11px] font-medium">
                    {drawerLead.intent_score}% Fit
                  </span>
                </div>
                <div className="text-[12px] text-foil mt-0.5">
                  {toCustomerChannel(drawerLead.source)} ·{" "}
                  <a
                    href={drawerLead.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-midnightInk"
                  >
                    View Original Post ↗
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerLead(null)}
                className="w-8 h-8 rounded-[99px] border border-onyx flex items-center justify-center text-onyx hover:bg-canvasCream"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="rounded-[12px] bg-canvasCream border border-onyx/20 p-4">
                <div className="text-[11px] uppercase tracking-[0.04em] text-foil mb-1.5">
                  Original Signal
                </div>
                <div className="font-medium text-[13px] text-onyx mb-1">
                  {drawerLead.post_title}
                </div>
                <p className="text-[13px] text-stone leading-[1.5]">{drawerLead.post_snippet}</p>
              </div>

              <div>
                <div className="text-[11px] uppercase tracking-[0.04em] text-foil mb-1">
                  Why This Lead Fits
                </div>
                <p className="text-[13px] text-onyx">{drawerLead.goal_fit_reason}</p>
              </div>

              <div className="pt-4 border-t border-onyx/15 space-y-3">
                <div>
                  <label className="block text-[12px] font-medium text-onyx mb-1">To Email</label>
                  <input
                    type="email"
                    value={drawerToEmail}
                    onChange={(e) => setDrawerToEmail(e.target.value)}
                    placeholder="recipient@company.com"
                    className="v7-input-pill w-full"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-onyx mb-1">Subject</label>
                  <input
                    type="text"
                    value={drawerSubject}
                    onChange={(e) => setDrawerSubject(e.target.value)}
                    className="v7-input-pill w-full"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-onyx mb-1">Body</label>
                  <textarea
                    rows={7}
                    value={drawerBody}
                    onChange={(e) => setDrawerBody(e.target.value)}
                    className="w-full rounded-[12px] border border-onyx bg-paperWhite p-3.5 text-[13px] text-onyx leading-[1.55] outline-none focus:border-midnightInk"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-onyx bg-paperWhite flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard && drawerBody) {
                    void navigator.clipboard.writeText(drawerBody);
                    showToast("Reply copied to clipboard");
                  }
                  window.open(drawerLead.source_url, "_blank", "noopener,noreferrer");
                }}
                className="btn-ghost-dark"
              >
                Copy Reply &amp; Open Thread ↗
              </button>
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => void handleSendOutreach()}
                className="btn-graphite-pill"
              >
                {sendingEmail ? "Sending…" : "Send Outreach →"}
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Toast Container */}
      <div className="fixed bottom-5 right-5 z-50 space-y-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto rounded-[8px] bg-paperWhite border border-onyx px-4 py-3 text-[13px] text-onyx v7-overlay-shadow flex items-center gap-2.5"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                t.isError ? "bg-amberCurtain" : "bg-onyx"
              }`}
            />
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvasCream flex items-center justify-center text-stone">
          Loading SignalOutreach…
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
