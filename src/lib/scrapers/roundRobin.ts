export interface RawSignalHit {
  source: string;
  source_url: string;
  author_name: string;
  post_title: string;
  post_snippet: string;
}

export interface ChannelScanStat {
  channel: string;
  query_used: string;
  raw_found: number;
}

export interface EngineDiagnostic {
  engine: string;
  status: "ok" | "error";
  count: number;
  errorMessage?: string;
}

export interface RoundRobinResult {
  hits: RawSignalHit[];
  channelStats: ChannelScanStat[];
  engineDiagnostics: EngineDiagnostic[];
}

function normalizeSourceUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return raw.trim();
  }
}

async function assertOk(res: Response, engineName: string): Promise<void> {
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const msg = `${engineName} HTTP ${res.status}: ${body.slice(0, 300)}`;
    console.error(`[Scraper Error] ${msg}`);
    throw new Error(msg);
  }
}

async function searchSerper(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) throw new Error("SERPER_API_KEY missing");

  const serperQuery = `(${query}) (site:reddit.com OR site:indiehackers.com)`;
  const tbs = windowHours === 24 ? "qdr:d" : "qdr:w";
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({ q: serperQuery, num: 10, tbs }),
    signal: AbortSignal.timeout(5000),
  });

  await assertOk(res, "Serper");
  const data = (await res.json()) as {
    organic?: Array<{ title?: string; link?: string; snippet?: string }>;
  };

  return (data.organic ?? [])
    .filter((item) => item.link && item.title)
    .map((item) => ({
      source: item.link!.includes("reddit.com")
        ? "Reddit"
        : item.link!.includes("indiehackers.com")
        ? "IndieHackers"
        : "Google SERP",
      source_url: item.link!,
      author_name: "Community Member",
      post_title: item.title ?? "",
      post_snippet: item.snippet ?? "",
    }));
}

async function searchTavily(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("TAVILY_API_KEY missing");

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      time_range: windowHours === 24 ? "day" : "week",
      max_results: 8,
    }),
    signal: AbortSignal.timeout(5000),
  });

  await assertOk(res, "Tavily");
  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };

  return (data.results ?? [])
    .filter((item) => item.url && item.title)
    .map((item) => ({
      source: "Tavily",
      source_url: item.url!,
      author_name: "Web Author",
      post_title: item.title ?? "",
      post_snippet: (item.content ?? "").slice(0, 400),
    }));
}

async function searchExa(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) throw new Error("EXA_API_KEY missing");

  const startPublishedDate = new Date(
    Date.now() - windowHours * 60 * 60 * 1000
  ).toISOString();

  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      query,
      numResults: 8,
      startPublishedDate,
      contents: { text: { maxCharacters: 400 } },
    }),
    signal: AbortSignal.timeout(5000),
  });

  await assertOk(res, "Exa");
  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; author?: string; text?: string }>;
  };

  return (data.results ?? [])
    .filter((item) => item.url)
    .map((item) => ({
      source: "Exa",
      source_url: item.url!,
      author_name: item.author || "Web Author",
      post_title: item.title || item.url!,
      post_snippet: (item.text ?? "").slice(0, 400),
    }));
}

async function searchFirecrawl(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) throw new Error("FIRECRAWL_API_KEY missing");

  const tbs = windowHours === 24 ? "qdr:d" : "qdr:w";
  const res = await fetch("https://api.firecrawl.dev/v1/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ query, limit: 8, tbs }),
    signal: AbortSignal.timeout(5000),
  });

  await assertOk(res, "Firecrawl");
  const data = (await res.json()) as {
    data?: Array<{ title?: string; url?: string; description?: string; markdown?: string }>;
  };

  return (data.data ?? [])
    .filter((item) => item.url)
    .map((item) => ({
      source: "Firecrawl",
      source_url: item.url!,
      author_name: "Web Author",
      post_title: item.title || item.url!,
      post_snippet: (item.description || item.markdown || "").slice(0, 400),
    }));
}

async function searchHackerNews(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const cutoffSec = Math.floor((Date.now() - windowHours * 3600000) / 1000);
  const endpoint = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
    query
  )}&hitsPerPage=10&numericFilters=created_at_i>${cutoffSec}`;

  const res = await fetch(endpoint, { signal: AbortSignal.timeout(10000) });
  await assertOk(res, "Hacker News");

  const data = (await res.json()) as {
    hits?: Array<{
      objectID: string;
      author?: string;
      title?: string;
      story_title?: string;
      comment_text?: string;
      story_text?: string;
      url?: string;
    }>;
  };

  return (data.hits ?? []).map((hit) => ({
    source: "Hacker News",
    source_url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
    author_name: hit.author || "HN User",
    post_title: hit.title || hit.story_title || "HN Discussion",
    post_snippet: (hit.comment_text || hit.story_text || "")
      .replace(/<[^>]+>/g, " ")
      .slice(0, 400),
  }));
}

async function searchReddit(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const tParam = windowHours === 24 ? "day" : "week";
  const endpoint = `https://www.reddit.com/search.json?q=${encodeURIComponent(
    query
  )}&sort=new&t=${tParam}&limit=15`;
  const res = await fetch(endpoint, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(5000),
  });
  await assertOk(res, "Reddit");

  const data = (await res.json()) as {
    data?: {
      children?: Array<{
        data?: {
          permalink?: string;
          author?: string;
          title?: string;
          selftext?: string;
        };
      }>;
    };
  };

  return (data.data?.children ?? [])
    .filter((c) => c.data?.permalink)
    .map((c) => ({
      source: "Reddit",
      source_url: `https://www.reddit.com${c.data!.permalink}`,
      author_name: c.data!.author ? `u/${c.data!.author}` : "Redditor",
      post_title: c.data!.title || "Reddit Thread",
      post_snippet: (c.data!.selftext || c.data!.title || "").slice(0, 400),
    }));
}

async function searchGitHub(query: string, windowHours: 24 | 72): Promise<RawSignalHit[]> {
  const cutoffDate = new Date(Date.now() - windowHours * 3600000)
    .toISOString()
    .slice(0, 10);
  const fullQuery = `${query} created:>=${cutoffDate}`;
  const endpoint = `https://api.github.com/search/issues?q=${encodeURIComponent(
    fullQuery
  )}&per_page=8`;

  const res = await fetch(endpoint, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "SignalOutreachBot/1.0",
    },
    signal: AbortSignal.timeout(5000),
  });
  await assertOk(res, "GitHub");

  const data = (await res.json()) as {
    items?: Array<{
      html_url?: string;
      title?: string;
      body?: string;
      user?: { login?: string };
    }>;
  };

  return (data.items ?? [])
    .filter((item) => item.html_url)
    .map((item) => ({
      source: "GitHub",
      source_url: item.html_url!,
      author_name: item.user?.login || "GitHub User",
      post_title: item.title || "GitHub Issue",
      post_snippet: (item.body || "").slice(0, 400),
    }));
}

async function executePass(
  queries: string[],
  windowHours: 24 | 72,
  seenUrls: Set<string>
): Promise<{
  hits: RawSignalHit[];
  channelStats: ChannelScanStat[];
  engineDiagnostics: EngineDiagnostic[];
}> {
  const primaryQuery = queries[0];
  const secondaryQuery = queries[1] || primaryQuery;
  const tertiaryQuery = queries[2] || primaryQuery;
  const quaternaryQuery = queries[3] || secondaryQuery;

  const engines: Array<{ channel: string; query: string; run: () => Promise<RawSignalHit[]> }> = [
    { channel: "Serper", query: primaryQuery, run: () => searchSerper(primaryQuery, windowHours) },
    { channel: "Tavily", query: secondaryQuery, run: () => searchTavily(secondaryQuery, windowHours) },
    { channel: "Exa", query: tertiaryQuery, run: () => searchExa(tertiaryQuery, windowHours) },
    { channel: "Firecrawl", query: quaternaryQuery, run: () => searchFirecrawl(quaternaryQuery, windowHours) },
    { channel: "Hacker News", query: primaryQuery, run: () => searchHackerNews(primaryQuery, windowHours) },
    { channel: "Reddit", query: secondaryQuery, run: () => searchReddit(secondaryQuery, windowHours) },
    { channel: "GitHub", query: tertiaryQuery, run: () => searchGitHub(tertiaryQuery, windowHours) },
  ];

  const settled = await Promise.allSettled(engines.map((e) => e.run()));

  const hits: RawSignalHit[] = [];
  const channelStats: ChannelScanStat[] = [];
  const engineDiagnostics: EngineDiagnostic[] = [];

  settled.forEach((result, idx) => {
    const engine = engines[idx];
    if (result.status === "fulfilled") {
      const items = result.value;
      channelStats.push({
        channel: engine.channel,
        query_used: engine.query,
        raw_found: items.length,
      });
      engineDiagnostics.push({
        engine: engine.channel,
        status: "ok",
        count: items.length,
      });
      for (const hit of items) {
        const norm = normalizeSourceUrl(hit.source_url);
        if (!norm || seenUrls.has(norm)) continue;
        seenUrls.add(norm);
        hits.push({ ...hit, source_url: norm });
      }
    } else {
      const errMsg =
        result.reason instanceof Error ? result.reason.message : String(result.reason);
      console.error(`[RoundRobin ${windowHours}h] Engine ${engine.channel} failed:`, errMsg);
      channelStats.push({
        channel: engine.channel,
        query_used: engine.query,
        raw_found: 0,
      });
      engineDiagnostics.push({
        engine: engine.channel,
        status: "error",
        count: 0,
        errorMessage: errMsg,
      });
    }
  });

  return { hits, channelStats, engineDiagnostics };
}

export async function runSingleRoundRobinEngine(
  queries: string[],
  roundIndex: number
): Promise<RoundRobinResult> {
  const activeQueries = queries.filter((q) => q && q.trim().length > 0).slice(0, 4);
  if (activeQueries.length === 0) {
    return { hits: [], channelStats: [], engineDiagnostics: [] };
  }

  const query = activeQueries[roundIndex % activeQueries.length];
  const engines: Array<{ channel: string; run: () => Promise<RawSignalHit[]> }> = [
    { channel: "Serper", run: () => searchSerper(query, 72) },
    { channel: "Tavily", run: () => searchTavily(query, 72) },
    { channel: "Exa", run: () => searchExa(query, 72) },
    { channel: "Firecrawl", run: () => searchFirecrawl(query, 72) },
    { channel: "Hacker News", run: () => searchHackerNews(query, 72) },
    { channel: "Reddit", run: () => searchReddit(query, 72) },
    { channel: "GitHub", run: () => searchGitHub(query, 72) },
  ];

  const chosen = engines[roundIndex % engines.length];
  const seenUrls = new Set<string>();
  const hits: RawSignalHit[] = [];

  try {
    const items = await chosen.run();
    for (const hit of items) {
      const norm = normalizeSourceUrl(hit.source_url);
      if (!norm || seenUrls.has(norm)) continue;
      seenUrls.add(norm);
      hits.push({ ...hit, source_url: norm });
    }
    return {
      hits,
      channelStats: [{ channel: chosen.channel, query_used: query, raw_found: items.length }],
      engineDiagnostics: [{ engine: chosen.channel, status: "ok", count: items.length }],
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error(`[RoundRobin] Engine ${chosen.channel} failed:`, errMsg);
    return {
      hits: [],
      channelStats: [{ channel: chosen.channel, query_used: query, raw_found: 0 }],
      engineDiagnostics: [{ engine: chosen.channel, status: "error", count: 0, errorMessage: errMsg }],
    };
  }
}

export async function runRoundRobinScan(queries: string[]): Promise<RoundRobinResult> {
  const activeQueries = queries.filter((q) => q && q.trim().length > 0).slice(0, 4);
  if (activeQueries.length === 0) {
    return { hits: [], channelStats: [], engineDiagnostics: [] };
  }

  const seenUrls = new Set<string>();
  const pass24h = await executePass(activeQueries, 24, seenUrls);

  return {
    hits: pass24h.hits,
    channelStats: pass24h.channelStats,
    engineDiagnostics: pass24h.engineDiagnostics,
  };
}
