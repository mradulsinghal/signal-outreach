import dns from "dns/promises";

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "guerrillamail.com",
  "yopmail.com",
  "10minutemail.com",
  "trashmail.com",
  "sharklasers.com",
]);

export async function verifyEmailReal(email: string): Promise<boolean> {
  const trimmed = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;

  const domain = trimmed.split("@")[1];
  if (!domain || DISPOSABLE_DOMAINS.has(domain)) return false;

  try {
    const mxRecords = await dns.resolveMx(domain);
    return Array.isArray(mxRecords) && mxRecords.length > 0;
  } catch {
    return false;
  }
}

async function enrichFromGitHub(username: string): Promise<string | null> {
  if (!username || username.includes(" ") || username.startsWith("u/")) return null;
  try {
    const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "SignalOutreachBot/1.0",
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { email?: string | null };
    return data.email || null;
  } catch {
    return null;
  }
}

async function enrichFromApollo(authorName: string, domain?: string): Promise<string | null> {
  const apiKey = process.env.APOLLO_API_KEY;
  if (!apiKey || !authorName || authorName.includes("Member") || authorName.includes("Author")) {
    return null;
  }
  const parts = authorName.trim().split(/\s+/);
  const firstName = parts[0];
  const lastName = parts.slice(1).join(" ");
  if (!firstName) return null;

  try {
    const res = await fetch("https://api.apollo.io/v1/people/match", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": apiKey,
      },
      body: JSON.stringify({
        first_name: firstName,
        last_name: lastName || undefined,
        domain: domain || undefined,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { person?: { email?: string | null } };
    return data.person?.email || null;
  } catch {
    return null;
  }
}

async function enrichFromHunter(authorName: string, domain?: string): Promise<string | null> {
  const apiKey = process.env.HUNTER_API_KEY;
  if (!apiKey || !domain || !authorName || authorName.includes("Member") || authorName.includes("Author")) {
    return null;
  }
  const parts = authorName.trim().split(/\s+/);
  const firstName = parts[0];
  const lastName = parts.slice(1).join(" ");
  if (!firstName || !lastName) return null;

  try {
    const url = `https://api.hunter.io/v2/email-finder?domain=${encodeURIComponent(
      domain
    )}&first_name=${encodeURIComponent(firstName)}&last_name=${encodeURIComponent(
      lastName
    )}&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: { email?: string | null } };
    return data.data?.email || null;
  } catch {
    return null;
  }
}

const COMMUNITY_DOMAINS = new Set([
  "reddit.com",
  "www.reddit.com",
  "news.ycombinator.com",
  "github.com",
  "indiehackers.com",
  "www.indiehackers.com",
  "medium.com",
  "x.com",
  "twitter.com",
]);

function extractLeadDomain(sourceUrl?: string): string | null {
  if (!sourceUrl) return null;
  try {
    const host = new URL(sourceUrl).hostname.replace(/^www\./, "").toLowerCase();
    if (!host || COMMUNITY_DOMAINS.has(host)) return null;
    return host;
  } catch {
    return null;
  }
}

async function enrichFromHunterDomain(leadDomain: string): Promise<string | null> {
  const apiKey = process.env.HUNTER_API_KEY;
  if (!apiKey) return null;
  try {
    const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(
      leadDomain
    )}&limit=3&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: { emails?: Array<{ value?: string }> };
    };
    return data.data?.emails?.[0]?.value || null;
  } catch {
    return null;
  }
}

export async function enrichAndVerifyEmail(params: {
  existingEmail?: string | null;
  source: string;
  authorName: string;
  domain?: string;
  sourceUrl?: string;
}): Promise<string | null> {
  let candidate = params.existingEmail?.trim() || null;
  const leadDomain = extractLeadDomain(params.sourceUrl);

  if (!candidate && params.source.toLowerCase().includes("github")) {
    candidate = await enrichFromGitHub(params.authorName);
  }

  if (!candidate) {
    candidate = await enrichFromApollo(params.authorName, leadDomain || params.domain);
  }

  if (!candidate) {
    candidate = await enrichFromHunter(params.authorName, leadDomain || params.domain);
  }

  if (!candidate && leadDomain) {
    candidate = await enrichFromHunterDomain(leadDomain);
  }

  if (!candidate) return null;

  const isValid = await verifyEmailReal(candidate);
  return isValid ? candidate : null;
}
