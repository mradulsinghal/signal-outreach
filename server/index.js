import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { Resend } from 'resend';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;

async function fetchWithTimeout(url, options = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

function normalizeUrl(targetUrl) {
  const trimmed = String(targetUrl || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

async function fetchDirectHtmlText(cleanUrl) {
  try {
    const res = await fetchWithTimeout(
      cleanUrl,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; SignalOutreachBot/1.0; +https://signaloutreach.local)',
          Accept: 'text/html,application/xhtml+xml',
        },
      },
      7000
    );
    if (!res.ok) return '';
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const metaMatch = html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
    );
    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const parts = [];
    if (titleMatch?.[1]) parts.push(`Title: ${titleMatch[1].trim()}`);
    if (metaMatch?.[1]) parts.push(`Description: ${metaMatch[1].trim()}`);
    if (stripped) parts.push(stripped.slice(0, 4000));
    return parts.join('\n');
  } catch {
    return '';
  }
}

async function fetchJina(targetUrl) {
  const clean = normalizeUrl(targetUrl);
  if (!clean) return '';
  try {
    const res = await fetchWithTimeout(
      `https://r.jina.ai/${clean}`,
      { headers: { Accept: 'text/plain' } },
      8000
    );
    if (res.ok) {
      const text = await res.text();
      if (text && text.trim().length > 40) {
        return text.slice(0, 6000);
      }
    }
  } catch {
    // fall through to direct HTML fetch
  }
  return fetchDirectHtmlText(clean);
}

async function callOpenAIJson(systemPrompt, userPrompt) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetchWithTimeout(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.4,
        }),
      },
      15000
    );
    if (!res.ok) return null;
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    return content ? JSON.parse(content) : null;
  } catch {
    return null;
  }
}

function extractDomain(url) {
  return url
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .trim();
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
}

// 1. POST /api/analyze-company
app.post('/api/analyze-company', async (req, res) => {
  try {
    const { companyUrl } = req.body || {};
    if (!companyUrl || !String(companyUrl).trim()) {
      return res.status(400).json({ error: 'companyUrl is required' });
    }

    const normalizedUrl = normalizeUrl(companyUrl);
    const domain = extractDomain(normalizedUrl);
    const fallbackName = capitalize(domain.split('.')[0] || 'Acme');
    const markdown = await fetchJina(normalizedUrl);

  const llmResult = await callOpenAIJson(
    `You are a B2B GTM strategist. Extract company details from the website markdown and return JSON with keys:
    companyName (string), valueProp (concise 1-sentence string), industry (string), companySize (string), targetRoles (comma-separated string), gtmStrategy (2-sentence string), signalCriteria (array of 3 concise strings).`,
    `URL: ${companyUrl}\n\nWebsite Content:\n${markdown || 'No content fetched, infer from domain.'}`
  );

  if (llmResult && llmResult.companyName) {
    return res.json({
      companyName: llmResult.companyName,
      companyUrl,
      valueProp: llmResult.valueProp || `B2B platform at ${domain}`,
      industry: llmResult.industry || 'B2B SaaS',
      companySize: llmResult.companySize || '50–500 employees',
      targetRoles: llmResult.targetRoles || 'VP Growth, Head of Sales',
      gtmStrategy:
        llmResult.gtmStrategy ||
        `Target ${llmResult.companySize || 'mid-market'} ${llmResult.industry || 'B2B SaaS'} teams hiring for growth or shipping new products.`,
      signalCriteria:
        Array.isArray(llmResult.signalCriteria) && llmResult.signalCriteria.length > 0
          ? llmResult.signalCriteria.slice(0, 3)
          : [
              'Hiring for GTM, Sales, or Growth roles on /careers',
              'Recent product launches or enterprise tier announcements',
              'Funding rounds or market expansion news',
            ],
    });
  }

  // Deterministic extraction fallback from Jina markdown
  const titleMatch = markdown.match(/Title:\s*(.+)/i);
  const firstPara = markdown
    .split('\n')
    .find((line) => line.length > 45 && !line.startsWith('Title:') && !line.startsWith('URL Source:') && !line.startsWith('Markdown Content:'));

  const companyName = titleMatch
    ? titleMatch[1].split(/[-|:—]/)[0].trim().slice(0, 32) || fallbackName
    : fallbackName;

  const valueProp = firstPara
    ? firstPara.replace(/[#*_`[\]]/g, '').trim().slice(0, 160)
    : `${companyName} helps modern teams streamline their core workflows at ${domain}.`;

  return res.json({
    companyName,
    companyUrl,
    valueProp,
    industry: 'B2B SaaS',
    companySize: '50–500 employees',
    targetRoles: 'VP Growth, Head of Sales, Founder',
    gtmStrategy: `Target 50–500 employee B2B SaaS companies. Lead with "${valueProp}" when reaching out to VP Growth and Head of Sales, anchored in live hiring and product signals.`,
    signalCriteria: [
      'Hiring for Growth, Sales, or Solutions Engineering on /careers',
      'Recent product launches or enterprise tier updates',
      'Expansion news or leadership hires in the last 30 days',
    ],
  });
  } catch (err) {
    console.error('Analyze company error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to analyze company' });
  }
});

// Helper: Find contact email via Hunter.io or /contact regex + pattern fallback
async function findContactEmail(domain) {
  const hunterKey = process.env.HUNTER_API_KEY;
  if (hunterKey) {
    try {
      const res = await fetchWithTimeout(
        `https://api.hunter.io/v2/domain-search?domain=${domain}&api_key=${hunterKey}&limit=1`
      );
      if (res.ok) {
        const data = await res.json();
        const email = data?.data?.emails?.[0]?.value;
        if (email) return email;
      }
    } catch {
      // fall through
    }
  }

  const contactText = await fetchJina(`https://${domain}/contact`);
  const emailMatch = contactText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch && !emailMatch[0].includes('example.com')) {
    return emailMatch[0];
  }

  return `growth@${domain}`;
}

// Helper: Fetch recent Hacker News discussions via Algolia API (free, no auth)
async function fetchHackerNewsSignal(domain) {
  try {
    const res = await fetchWithTimeout(
      `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(domain)}&tags=story&hitsPerPage=3`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const hit = data?.hits?.[0];
    if (!hit) return null;
    const date = hit.created_at
      ? new Date(hit.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';
    return {
      text: `HN (${hit.points || 0} pts): ${hit.title}`,
      date,
      url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
    };
  } catch {
    return null;
  }
}

// Helper: Fetch Reddit discussions (free, no auth)
async function fetchRedditSignal(companyName) {
  try {
    const res = await fetchWithTimeout(
      `https://www.reddit.com/search.json?q=${encodeURIComponent(companyName)}&sort=new&limit=3`,
      { headers: { 'User-Agent': 'SignalOutreachBot/1.0' } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const post = data?.data?.children?.[0]?.data;
    if (!post) return null;
    const date = post.created_utc
      ? new Date(post.created_utc * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';
    return {
      text: `Reddit (r/${post.subreddit}): ${post.title}`,
      date,
      url: `https://www.reddit.com${post.permalink}`,
    };
  } catch {
    return null;
  }
}

// Helper: Fetch Google News RSS scoped to company
async function fetchCompanyNews(companyName) {
  try {
    const res = await fetchWithTimeout(
      `https://news.google.com/rss/search?q=${encodeURIComponent(companyName)}&hl=en-US&gl=US&ceid=US:en`
    );
    if (!res.ok) return null;
    const xml = await res.text();
    const itemMatch = xml.match(/<item>([\s\S]*?)<\/item>/);
    if (!itemMatch) return null;
    const item = itemMatch[1];
    const titleMatch = item.match(/<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/);
    const linkMatch = item.match(/<link>(.*?)<\/link>/);
    const dateMatch = item.match(/<pubDate>(.*?)<\/pubDate>/);
    const date = dateMatch?.[1]
      ? new Date(dateMatch[1]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';
    return {
      text: titleMatch ? titleMatch[1].replace(/&amp;/g, '&') : '',
      date,
      url: linkMatch?.[1] || `https://news.google.com/search?q=${encodeURIComponent(companyName)}`,
    };
  } catch {
    return null;
  }
}

const IGNORED_DOMAINS = new Set([
  'github.com',
  'youtube.com',
  'youtu.be',
  'twitter.com',
  'x.com',
  'linkedin.com',
  'medium.com',
  'substack.com',
  'ycombinator.com',
  'reddit.com',
  'wikipedia.org',
  'arxiv.org',
]);

// Discover fresh target company domains dynamically from HN Show HN / recent launches matching ICP
async function discoverTargetDomains(profile, excludeDomains = []) {
  const excluded = new Set(excludeDomains.map((d) => extractDomain(d).toLowerCase()));
  const queryTerms = [profile?.industry, profile?.valueProp]
    .filter(Boolean)
    .join(' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 3)
    .join(' ');

  const searchQuery = queryTerms || 'SaaS B2B AI';
  const discovered = [];

  try {
    const res = await fetchWithTimeout(
      `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
        searchQuery
      )}&tags=show_hn&hitsPerPage=20`
    );
    if (res.ok) {
      const data = await res.json();
      for (const hit of data?.hits || []) {
        if (!hit.url) continue;
        const dom = extractDomain(hit.url).toLowerCase();
        if (
          dom &&
          dom.includes('.') &&
          !IGNORED_DOMAINS.has(dom) &&
          !excluded.has(dom) &&
          !discovered.includes(dom)
        ) {
          discovered.push(dom);
          if (discovered.length >= 5) break;
        }
      }
    }
  } catch {
    // fall through
  }

  // Fallback to broader Show HN if query was too narrow
  if (discovered.length < 3) {
    try {
      const res = await fetchWithTimeout(
        `https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&hitsPerPage=20`
      );
      if (res.ok) {
        const data = await res.json();
        for (const hit of data?.hits || []) {
          if (!hit.url) continue;
          const dom = extractDomain(hit.url).toLowerCase();
          if (
            dom &&
            dom.includes('.') &&
            !IGNORED_DOMAINS.has(dom) &&
            !excluded.has(dom) &&
            !discovered.includes(dom)
          ) {
            discovered.push(dom);
            if (discovered.length >= 5) break;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return discovered.length > 0
    ? discovered
    : ['stripe.com', 'notion.so', 'figma.com', 'raycast.com', 'loom.com'];
}

// 2. POST /api/signals/refresh
app.post('/api/signals/refresh', async (req, res) => {
  const { profile, domains, excludeDomains } = req.body || {};
  const targetDomains =
    Array.isArray(domains) && domains.length > 0
      ? domains
      : await discoverTargetDomains(profile, excludeDomains || []);

  const senderCompany = profile?.companyName || 'Our team';
  const senderValueProp =
    profile?.valueProp || 'help B2B teams turn live company signals into tailored outreach';
  const criteriaList = Array.isArray(profile?.signalCriteria)
    ? profile.signalCriteria.join(' | ')
    : 'Product launches, pricing changes, community discussions, hiring';

  const leads = await Promise.all(
    targetDomains.map(async (rawDomain, idx) => {
      const domain = extractDomain(rawDomain);
      const company = capitalize(domain.split('.')[0]);

      const [changelogText, pricingText, hnSignal, redditSignal, newsHeadline, recipientEmail] =
        await Promise.all([
          fetchJina(`https://${domain}/changelog`),
          fetchJina(`https://${domain}/pricing`),
          fetchHackerNewsSignal(domain),
          fetchRedditSignal(domain),
          fetchCompanyNews(company),
          findContactEmail(domain),
        ]);

      const hasChangelog = changelogText.length > 120;
      const hasPricing = pricingText.length > 120;

      // Pick highest-signal source dynamically
      let signalType = 'Product';
      let signalText = '';
      let signalDate = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      let signalUrl = `https://${domain}`;

      if (hnSignal?.text) {
        signalType = 'News';
        signalText = hnSignal.text;
        if (hnSignal.date) signalDate = hnSignal.date;
        if (hnSignal.url) signalUrl = hnSignal.url;
      } else if (redditSignal?.text) {
        signalType = 'News';
        signalText = redditSignal.text;
        if (redditSignal.date) signalDate = redditSignal.date;
        if (redditSignal.url) signalUrl = redditSignal.url;
      } else if (hasChangelog) {
        signalType = 'Product';
        const firstLine = changelogText
          .split('\n')
          .find((l) => l.length > 35 && !l.startsWith('Title:') && !l.startsWith('URL'));
        signalText = firstLine
          ? `Changelog: ${firstLine.replace(/[#*_`[\]]/g, '').trim().slice(0, 110)}`
          : `Recent product updates on ${domain}/changelog`;
        signalUrl = `https://${domain}/changelog`;
      } else if (newsHeadline?.text) {
        signalType = 'News';
        signalText = newsHeadline.text;
        if (newsHeadline.date) signalDate = newsHeadline.date;
        if (newsHeadline.url) signalUrl = newsHeadline.url;
      } else if (hasPricing) {
        signalType = 'Product';
        signalText = `Active pricing/tier structure detected on ${domain}/pricing`;
        signalUrl = `https://${domain}/pricing`;
      } else {
        signalType = 'Product';
        signalText = `Active web presence on ${domain}`;
      }

      const contextBundle = [
        hnSignal?.text && `HackerNews: ${hnSignal.text}`,
        redditSignal?.text && `Reddit: ${redditSignal.text}`,
        newsHeadline?.text && `News: ${newsHeadline.text}`,
        hasChangelog && `Changelog snippet: ${changelogText.slice(0, 400)}`,
        hasPricing && `Pricing snippet: ${pricingText.slice(0, 300)}`,
      ]
        .filter(Boolean)
        .join('\n');

      const llmDraft = await callOpenAIJson(
        `You are a crisp, no-BS B2B founder writing a short cold email. Match the target company's live signals to the sender's specific value prop and signal criteria. Return JSON with keys: painPoint (1 sentence), subject (short, <8 words), emailBody (plain text, 3-4 short sentences, no buzzwords).`,
        `Target Company: ${company} (${domain})
Live Signals Found:
${contextBundle || signalText}

Sender Company: ${senderCompany}
Sender Value Prop: ${senderValueProp}
Sender Signal Criteria: ${criteriaList}
Target Roles: ${profile?.targetRoles || 'VP Growth, Head of Sales'}`
      );

      return {
        id: `lead-${Date.now()}-${idx}`,
        company,
        domain,
        signalType,
        signalText,
        signalDate,
        signalUrl,
        painPoint:
          llmDraft?.painPoint ||
          `Connecting ${company}'s live ${signalType.toLowerCase()} activity to "${senderValueProp.slice(0, 80)}".`,
        recipientEmail,
        subject: llmDraft?.subject || `${company} — ${signalText.slice(0, 36)}`,
        emailBody:
          llmDraft?.emailBody ||
          `Hi there,\n\nSaw this on ${company}: ${signalText}.\n\nAt ${senderCompany}, we ${senderValueProp}.\n\nOpen to a 10-minute look this week?`,
        status: 'pending',
      };
    })
  );

  return res.json({ leads });
});

// 3. POST /api/send
app.post('/api/send', async (req, res) => {
  const { to, subject, body } = req.body || {};
  if (!to || !subject || !body) {
    return res.status(400).json({ error: 'to, subject, and body are required' });
  }

  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';

  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const { data, error } = await resend.emails.send({
        from: fromEmail,
        to,
        subject,
        text: body,
      });
      if (error) {
        return res.status(500).json({ error: error.message });
      }
      return res.json({ ok: true, id: data?.id, mode: 'resend' });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Resend error' });
    }
  }

  return res.json({
    ok: true,
    id: `sim_${Date.now()}`,
    mode: 'simulated',
  });
});

app.listen(PORT, () => {
  console.log(`SignalOutreach API running on http://localhost:${PORT}`);
});
