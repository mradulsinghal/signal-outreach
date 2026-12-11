function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function cleanMarkdown(md: string): string {
  return md
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 12000);
}

export async function scrapeWebsite(rawUrl: string): Promise<{ url: string; markdown: string }> {
  const url = normalizeUrl(rawUrl);
  const firecrawlKey = process.env.FIRECRAWL_API_KEY;

  if (firecrawlKey) {
    try {
      const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firecrawlKey}`,
        },
        body: JSON.stringify({
          url,
          formats: ["markdown"],
        }),
        signal: AbortSignal.timeout(6000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          data?: { markdown?: string };
          markdown?: string;
        };
        const md = json.data?.markdown ?? json.markdown;
        if (md && md.trim().length > 50) {
          return { url, markdown: cleanMarkdown(md) };
        }
      }
    } catch {
      // Fall through to Jina Reader fallback
    }
  }

  // Fallback: Jina Reader (free, zero-key)
  const jinaRes = await fetch(`https://r.jina.ai/${url}`, {
    headers: {
      Accept: "text/plain",
      "User-Agent": "SignalOutreachBot/1.0",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!jinaRes.ok) {
    throw new Error(`Failed to scrape ${url} (Jina status ${jinaRes.status})`);
  }

  const jinaText = await jinaRes.text();
  if (!jinaText || jinaText.trim().length < 20) {
    throw new Error(`Scraped content from ${url} was empty`);
  }

  return { url, markdown: cleanMarkdown(jinaText) };
}
