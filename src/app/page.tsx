"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LandingPage() {
  const router = useRouter();
  const [urlInput, setUrlInput] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [demoStep, setDemoStep] = useState(0);
  const [previewTab, setPreviewTab] = useState<"leads" | "draft" | "sent">("leads");
  const [previewSent, setPreviewSent] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setDemoStep((s) => (s + 1) % 3), 2600);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 520);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleStartAutopilot(rawUrl?: string) {
    const target = (rawUrl ?? urlInput).trim() || "https://linear.app";
    const normalized = /^https?:\/\//i.test(target) ? target : `https://${target}`;
    try {
      sessionStorage.setItem("pending_url", normalized);
    } catch {
      // Ignore storage errors
    }
    router.push(`/dashboard?url=${encodeURIComponent(normalized)}`);
  }

  return (
    <div className="min-h-screen bg-canvasCream text-onyx">
      {/* 1. Slim Announcement Bar (#1c1c1c) */}
      <div className="w-full bg-charcoalDepth text-paperWhite py-2 px-4 text-center">
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center gap-1.5 text-[12px] font-normal tracking-[-0.01em] hover:opacity-80 transition-opacity"
        >
          <span>Zero-setup autonomous outbound — paste 1 URL, get verified leads in your inbox</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      {/* 2. Scroll-Adaptive Sticky Top Nav */}
      <header
        className={`fixed left-0 right-0 z-50 transition-colors duration-200 ${
          scrolled
            ? "top-0 bg-paperWhite border-b border-onyx text-onyx"
            : "top-[33px] bg-transparent border-b border-transparent text-paperWhite"
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-6 h-[68px] flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2.5 shrink-0">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M12 6.5A5.5 5.5 0 0 1 17.5 12"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M12 9.25A2.75 2.75 0 0 1 14.75 12"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="1.5" fill="currentColor" />
            </svg>
            <span className="text-[16px] font-medium tracking-[-0.02em]">SignalOutreach</span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-[14px] font-medium tracking-[-0.01em]">
            <a href="#how-it-works" className="hover:opacity-70 transition-opacity">
              How it works
            </a>
            <a href="#results" className="hover:opacity-70 transition-opacity">
              Results
            </a>
            <Link href="/dashboard" className="hover:opacity-70 transition-opacity">
              Dashboard
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/sign-in"
              className={`${
                scrolled ? "btn-ghost-dark" : "border border-paperWhite/75 text-paperWhite rounded-[160px] px-4 py-2 text-[13px] font-medium"
              } hidden sm:inline-flex items-center`}
            >
              Log in
            </Link>
            <Link href="/dashboard" className="btn-white-pill">
              Open Workspace
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* 3. Full-Viewport Sunlit Amber Curtain Hero */}
        <section className="amber-stage min-h-[94vh] w-full flex flex-col justify-between pt-36 pb-12 px-6 text-paperWhite">
          <div className="amber-curtain-streaks" aria-hidden="true" />

          <div className="relative z-10 max-w-[1200px] mx-auto w-full flex-1 flex flex-col items-center justify-center text-center py-10">
            <h1 className="v7-display text-paperWhite max-w-[820px] mb-6">
              Paste your URL.
              <br />
              Wake up to ready-to-send leads.
            </h1>

            <p className="text-[17px] sm:text-[18px] font-normal text-paperWhite/90 leading-[1.45] tracking-[-0.015em] max-w-[650px] mb-10">
              Zero setup. Zero filters. SignalOutreach reads your website, defines your ICP, scans
              Reddit, Hacker News, GitHub &amp; the web 24/7, verifies goal-fit with AI, and alerts
              your inbox with pre-drafted emails—ready for 1-click send.
            </p>

            <div className="w-full max-w-[600px]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleStartAutopilot();
                }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-1.5 rounded-[28px] sm:rounded-[160px] bg-paperWhite border border-onyx"
              >
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://yourstartup.com"
                  autoComplete="off"
                  className="flex-1 bg-transparent text-onyx placeholder:text-mist px-5 py-2.5 text-[15px] tracking-[-0.01em] focus:outline-none rounded-[160px]"
                />
                <button type="submit" className="btn-white-pill shrink-0">
                  Start Autopilot →
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-2 mt-4 text-[12px] text-paperWhite/85">
                {["linear.app", "cal.com", "vapi.ai"].map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => handleStartAutopilot(`https://${domain}`)}
                    className="px-3.5 py-1 rounded-[99px] border border-paperWhite/55 hover:bg-paperWhite/15 transition-colors text-paperWhite cursor-pointer"
                  >
                    {domain}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="relative z-10 max-w-[1200px] mx-auto w-full pt-8 border-t border-paperWhite/20">
            <div className="text-center text-[12px] text-paperWhite/75 mb-3.5 tracking-[-0.01em]">
              Live buyer-intent coverage across public communities &amp; the web
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-10 sm:gap-x-16 gap-y-3 text-[14px] font-medium tracking-[0.01em] text-paperWhite/95">
              <span>Reddit</span>
              <span>Hacker News</span>
              <span>GitHub</span>
              <span>IndieHackers</span>
              <span>Web</span>
            </div>
          </div>
        </section>

        {/* 4. Dark Section (#1c1c1c) — 2x2 Showcase */}
        <section id="how-it-works" className="w-full bg-charcoalDepth text-paperWhite py-24 px-6">
          <div className="max-w-[1200px] mx-auto">
            <div className="text-center max-w-[680px] mx-auto mb-14">
              <div className="text-[12px] uppercase tracking-[0.08em] text-mist mb-3">
                AUTONOMOUS ENGINE
              </div>
              <h2 className="v7-heading text-paperWhite">
                You do nothing. The engine runs 24/7.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                {
                  step: "01 / URL TO ICP",
                  title: "Paste 1 URL. ICP locked.",
                  desc: "We read your site and extract your buyer persona, top 3 pain points, and high-intent search queries.",
                  badge: "15s setup",
                },
                {
                  step: "02 / 7-SOURCE RADAR",
                  title: "24/7 buyer-intent hunting",
                  desc: "Sweeps Reddit, IndieHackers, Hacker News, GitHub, and the web for people actively looking for alternatives.",
                  badge: "Always on",
                },
                {
                  step: "03 / AI QUALIFICATION",
                  title: "Noise out. Buyers in.",
                  desc: "Every post is scored 0–100 against your outreach goal. Off-topic chatter is rejected automatically.",
                  badge: "Intent scored",
                },
                {
                  step: "04 / EMAIL ENRICHMENT",
                  title: "Decision-maker emails found",
                  desc: "Resolves work emails from author profiles and company domains automatically—no manual hunting.",
                  badge: "Auto-enriched",
                },
                {
                  step: "05 / LIVE MX CHECK",
                  title: "Zero bounced domains",
                  desc: "Every email passes disposable-domain filtering and live DNS MX record verification before entering your queue.",
                  badge: "MX verified",
                },
                {
                  step: "06 / 1-CLICK DISPATCH",
                  title: "Alerted, drafted & sent",
                  desc: "Get an instant inbox alert with bespoke emails referencing each buyer's exact post—send all in 1 click.",
                  badge: "1-click send",
                },
              ].map((item) => (
                <article
                  key={item.step}
                  className="rounded-[12px] bg-charcoalDepth border border-graphite p-7 flex flex-col justify-between gap-5"
                >
                  <div>
                    <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.06em] text-mist mb-3">
                      <span>{item.step}</span>
                      <span className="px-2.5 py-0.5 rounded-[99px] bg-graphite text-paperWhite">
                        {item.badge}
                      </span>
                    </div>
                    <h3 className="text-[22px] font-light text-paperWhite mb-2">{item.title}</h3>
                    <p className="text-[14px] text-mist leading-[1.5]">{item.desc}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Amber Curtain Statistics */}
        <section id="results" className="amber-stage w-full py-20 px-6 text-paperWhite">
          <div className="amber-curtain-streaks" aria-hidden="true" />
          <div className="relative z-10 max-w-[1200px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-10">
            <div>
              <div className="v7-dash-stat text-paperWhite mb-2">15 sec</div>
              <p className="text-[15px] text-paperWhite/90">Setup time — just paste your URL</p>
            </div>
            <div>
              <div className="v7-dash-stat text-paperWhite mb-2">24/7</div>
              <p className="text-[15px] text-paperWhite/90">Autonomous round-robin signal radar</p>
            </div>
            <div>
              <div className="v7-dash-stat text-paperWhite mb-2">1 click</div>
              <p className="text-[15px] text-paperWhite/90">
                To send verified, pre-drafted outreach
              </p>
            </div>
          </div>
        </section>

        {/* 6. Interactive Live Product Preview (#f7f6f5) */}
        <section id="live-preview" className="w-full bg-canvasCream text-onyx py-24 px-6">
          <div className="max-w-[1200px] mx-auto">
            <div className="text-center max-w-[640px] mx-auto mb-12">
              <h2 className="v7-heading text-onyx mb-3">See what lands in your inbox.</h2>
              <p className="text-[15px] text-stone leading-[1.45] mb-6">
                Test a live 1-click send right here, or jump straight into your workspace.
              </p>
              <Link href="/dashboard" className="btn-graphite-pill inline-block">
                Open Full Dashboard →
              </Link>
            </div>

            <div className="rounded-[12px] bg-paperWhite border border-onyx overflow-hidden">
              <div className="px-6 py-4 border-b border-onyx flex flex-wrap items-center justify-between gap-4 bg-canvasCream/70">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="px-3.5 py-1 rounded-[99px] bg-onyx text-paperWhite text-[12px] font-medium">
                    linear.app
                  </span>
                  <span className="text-[13px] text-stone">
                    ICP: Series A–C Eng Leaders · Goal: Book 15-min demos
                  </span>
                </div>
                <Link
                  href="/dashboard"
                  className="text-[12px] font-medium text-midnightInk underline underline-offset-4"
                >
                  Launch Full Workspace ↗
                </Link>
              </div>

              <div className="px-6 py-4 border-b border-onyx/15 flex flex-wrap gap-2">
                {(
                  [
                    { key: "leads", label: "Verified Leads (3)" },
                    { key: "draft", label: "Inbox Alert & 1-Click Send" },
                    { key: "sent", label: `Sent & Replies (${previewSent ? 3 : 2})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setPreviewTab(t.key)}
                    className={
                      previewTab === t.key
                        ? "btn-graphite-pill py-1.5 px-4 text-[12px]"
                        : "btn-white-pill py-1.5 px-4 text-[12px]"
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {previewTab === "leads" && (
                <div className="divide-y divide-onyx/10">
                  {[
                    {
                      ch: "Hacker News",
                      name: "Samir Patel · Arcadia Dev",
                      fit: "98% Fit",
                      quote:
                        "Jira takes four seconds to open a ticket. Looking for a fast issue tracker with native GitHub PR sync.",
                    },
                    {
                      ch: "Reddit",
                      name: "Claire Wu · Forma AI",
                      fit: "95% Fit",
                      quote:
                        "Our sprint boards are always stale because engineers hate opening the UI. Open to modern alternatives.",
                    },
                    {
                      ch: "Web",
                      name: "Jordan Hayes · VerveCloud",
                      fit: "93% Fit",
                      quote:
                        "Replacing Notion + Jira with one clean workspace for our 20-person product team.",
                    },
                  ].map((l) => (
                    <div
                      key={l.name}
                      onClick={() => setPreviewTab("draft")}
                      className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer hover:bg-canvasCream transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[12px] mb-1">
                          <span className="px-2.5 py-0.5 rounded-[99px] border border-onyx/25 text-onyx font-medium">
                            {l.ch}
                          </span>
                          <span className="font-medium text-onyx">{l.name}</span>
                          <span className="text-foil">{l.fit}</span>
                        </div>
                        <div className="text-[14px] text-stone truncate">“{l.quote}”</div>
                      </div>
                      <span className="btn-white-pill py-1.5 px-3.5 text-[12px] shrink-0">
                        Open Draft →
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {previewTab === "draft" && (
                <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <div className="lg:col-span-4 rounded-[12px] bg-canvasCream border border-onyx/20 p-5 flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.04em] text-foil mb-2">
                        Buyer’s Exact Post
                      </div>
                      <span className="inline-block px-2.5 py-0.5 rounded-[99px] border border-onyx text-[11px] font-medium text-onyx mb-2">
                        Hacker News
                      </span>
                      <p className="text-[13px] text-onyx leading-[1.5] mb-4">
                        “Jira takes four seconds to open a ticket. Looking for a fast issue tracker
                        with native GitHub PR sync before Q2.”
                      </p>
                    </div>
                    <div className="pt-3 border-t border-onyx/15 text-[12px]">
                      <div className="text-foil mb-1">AI Goal-Match · MX Verified</div>
                      <div className="font-medium text-onyx">
                        Explicitly evaluating alternatives before Q2.
                      </div>
                    </div>
                  </div>
                  <div className="lg:col-span-8 flex flex-col justify-between">
                    <div>
                      <div className="pb-3.5 mb-4 border-b border-onyx/15 text-[13px]">
                        <span className="text-foil">To: </span>
                        <span className="font-medium text-onyx">
                          Samir Patel &lt;samir@arcadia.dev&gt;
                        </span>
                      </div>
                      <div className="text-[14px] font-medium text-onyx mb-3">
                        Subject:{" "}
                        <span className="font-normal text-stone">
                          Re: moving 40 engineers off Jira
                        </span>
                      </div>
                      <div className="text-[14px] text-onyx leading-[1.6] space-y-3 mb-6">
                        <p>Hi Samir,</p>
                        <p>
                          Saw your Ask HN note about Jira taking four seconds per ticket. Most
                          40-person teams hit that exact wall right before Q2.
                        </p>
                        <p>Happy to show how teams migrate in an afternoon. Open to a 10-min look?</p>
                      </div>
                    </div>
                    <div className="pt-4 border-t border-onyx/15 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setPreviewTab("leads")}
                        className="btn-ghost-dark"
                      >
                        ← Back to Leads
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewSent(true);
                          setPreviewTab("sent");
                        }}
                        className="btn-graphite-pill"
                      >
                        {previewSent ? "Sent via Resend ✓" : "Send Email in 1 Click →"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {previewTab === "sent" && (
                <div className="p-6 sm:p-8 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-onyx text-[11px] uppercase tracking-[0.04em] text-foil">
                        <th className="pb-3 pr-4 font-medium">Lead</th>
                        <th className="pb-3 pr-4 font-medium">Channel</th>
                        <th className="pb-3 pr-4 font-medium">Sent</th>
                        <th className="pb-3 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-onyx/10">
                      {previewSent && (
                        <tr>
                          <td className="py-3.5 pr-4">
                            <div className="font-medium text-onyx">Samir Patel · Arcadia Dev</div>
                            <div className="text-[12px] text-foil">samir@arcadia.dev</div>
                          </td>
                          <td className="py-3.5 pr-4 text-stone">Hacker News</td>
                          <td className="py-3.5 pr-4 text-foil">Just now</td>
                          <td className="py-3.5 text-right">
                            <span className="px-3 py-1 rounded-[99px] bg-onyx text-paperWhite text-[11px] font-medium">
                              Sent via Resend ✓
                            </span>
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td className="py-3.5 pr-4">
                          <div className="font-medium text-onyx">Maya Lin · PulseGrid</div>
                          <div className="text-[12px] text-foil">maya@pulsegrid.io</div>
                        </td>
                        <td className="py-3.5 pr-4 text-stone">Reddit · r/SaaS</td>
                        <td className="py-3.5 pr-4 text-foil">Yesterday</td>
                        <td className="py-3.5 text-right">
                          <span className="px-3 py-1 rounded-[99px] bg-onyx text-paperWhite text-[11px] font-medium">
                            Replied · Booked
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 7. Amber Curtain Testimonial Quote Block */}
        <section className="amber-stage w-full py-20 px-6 text-paperWhite">
          <div className="amber-curtain-streaks" aria-hidden="true" />
          <div className="relative z-10 max-w-[680px] mx-auto text-center">
            <blockquote className="text-[24px] sm:text-[28px] font-light text-paperWhite leading-[1.3] tracking-[-0.02em] mb-6">
              “I pasted our URL on a Sunday night. Monday morning I had an email with five founders
              literally asking for what we build—and the outreach was already written. I clicked
              send five times and booked three demos.”
            </blockquote>
            <div className="text-[14px] font-normal text-paperWhite/85">
              Rohan Mehta — Co-founder, Stackline (YC W25)
            </div>
          </div>
        </section>
      </main>

      {/* 6. Monumental Charcoal Depth Footer (#1c1c1c) */}
      <footer className="w-full bg-charcoalDepth text-paperWhite pt-20 pb-8 px-6">
        <div className="max-w-[1200px] mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 pb-16 border-b border-graphite">
            <h2 className="v7-heading text-paperWhite max-w-[520px]">
              Ready to stop hunting manually?
            </h2>
            <Link href="/dashboard" className="btn-white-pill self-start md:self-auto">
              Launch Autopilot →
            </Link>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-10 py-14 border-b border-graphite text-[14px]">
            <div>
              <div className="text-[12px] uppercase tracking-[0.05em] text-mist mb-4">Product</div>
              <ul className="space-y-3 text-paperWhite/85">
                <li>
                  <a href="#how-it-works" className="hover:text-paperWhite">
                    URL-to-ICP
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-paperWhite">
                    AI Goal Check
                  </a>
                </li>
                <li>
                  <a href="#results" className="hover:text-paperWhite">
                    Inbox Alerts
                  </a>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:text-paperWhite">
                    Dashboard
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <div className="text-[12px] uppercase tracking-[0.05em] text-mist mb-4">Channels</div>
              <ul className="space-y-3 text-paperWhite/85">
                <li>
                  <a href="#how-it-works" className="hover:text-paperWhite">
                    Reddit
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-paperWhite">
                    Hacker News
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-paperWhite">
                    GitHub
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-paperWhite">
                    Web &amp; Communities
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <div className="text-[12px] uppercase tracking-[0.05em] text-mist mb-4">Company</div>
              <ul className="space-y-3 text-paperWhite/85">
                <li>
                  <a href="#results" className="hover:text-paperWhite">
                    Results
                  </a>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:text-paperWhite">
                    Live Workspace
                  </Link>
                </li>
                <li>
                  <Link href="/sign-in" className="hover:text-paperWhite">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/sign-up" className="hover:text-paperWhite">
                    Get Started
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <div className="text-[12px] uppercase tracking-[0.05em] text-mist mb-4">Legal</div>
              <ul className="space-y-3 text-paperWhite/85">
                <li>
                  <a href="#" className="hover:text-paperWhite">
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-paperWhite">
                    Terms of Service
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-paperWhite">
                    Security
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-paperWhite">
                    Data Ethics
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-12 pb-6 overflow-hidden text-center">
            <div className="text-[48px] sm:text-[120px] font-light tracking-[-0.04em] text-paperWhite/90">
              SignalOutreach
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-graphite text-[12px] text-mist">
            <span>© 2026 SignalOutreach Inc. All rights reserved.</span>
            <span>Autopilot status: Live</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
