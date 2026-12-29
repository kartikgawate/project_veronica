import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

// Rate limiter for outbound integration pushes (20/min per IP)
const intHits = new Map<string, number[]>();
const INT_WINDOW_MS = 60_000;
const INT_MAX_PER_MIN = 20;

export function integrationsRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  const key = req.ip || 'local';
  const prev = (intHits.get(key) || []).filter((t) => now - t < INT_WINDOW_MS);
  if (prev.length >= INT_MAX_PER_MIN) {
    res.status(429).json({ error: 'Too many integration requests. Please wait a minute.' });
    return;
  }
  prev.push(now);
  intHits.set(key, prev);
  if (intHits.size > 400) {
    for (const [k, arr] of intHits.entries()) {
      const alive = arr.filter((t) => now - t < INT_WINDOW_MS);
      if (alive.length === 0) intHits.delete(k);
      else intHits.set(k, alive);
    }
  }
  next();
}

export function getIntegrationsHealthFlags() {
  const hasJiraConfig = Boolean(
    process.env.JIRA_BASE_URL?.trim() &&
      process.env.JIRA_EMAIL?.trim() &&
      process.env.JIRA_API_TOKEN?.trim() &&
      process.env.JIRA_PROJECT_KEY?.trim()
  );
  const hasTrelloConfig = Boolean(
    process.env.TRELLO_API_KEY?.trim() &&
      process.env.TRELLO_TOKEN?.trim() &&
      process.env.TRELLO_LIST_ID?.trim()
  );
  const hasNotionConfig = Boolean(
    process.env.NOTION_API_KEY?.trim() &&
      (process.env.NOTION_DATA_SOURCE_ID?.trim() || process.env.NOTION_PARENT_PAGE_ID?.trim())
  );
  const hasWebhookSecret = Boolean(process.env.WEBHOOK_SIGNING_SECRET?.trim());
  const hasWhatsAppWebhook = Boolean(
    process.env.WHATSAPP_VERIFY_TOKEN?.trim() &&
      (process.env.WHATSAPP_APP_SECRET?.trim() || process.env.WHATSAPP_APP_SECRET_PREVIOUS?.trim())
  );
  return {
    hasJiraConfig,
    hasTrelloConfig,
    hasNotionConfig,
    hasWebhookSecret,
    hasWhatsAppWebhook,
    hasServerPdf: true,
  };
}

// ---------- SSRF Protection ----------
function isPrivateOrBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase();
  // Strip IPv4-mapped IPv6 prefix ::ffff:
  const v4 = cleaned.startsWith('::ffff:') ? cleaned.slice(7) : cleaned;

  if (net.isIPv4(v4)) {
    const parts = v4.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // unspecified, RFC1918, loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // ULA private
    if (cleaned.startsWith('fe8') || cleaned.startsWith('fe9') || cleaned.startsWith('fea') || cleaned.startsWith('feb')) return true; // link-local
    return false;
  }

  return true;
}

export async function validateSafeHttpsUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Enter a valid HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTPS URLs are permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, error: 'Local or internal hostnames are blocked.' };
  }

  // Direct IP literal check
  if (net.isIP(host) && isPrivateOrBlockedIp(host)) {
    return { ok: false, error: 'Private, loopback, or metadata IP addresses are blocked.' };
  }

  // DNS resolution check (guards against DNS pointing to internal IPs)
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, error: 'Could not resolve target hostname.' };
    }
    for (const r of records) {
      if (isPrivateOrBlockedIp(r.address)) {
        return { ok: false, error: 'Target hostname resolves to a blocked private/internal IP.' };
      }
    }
  } catch {
    return { ok: false, error: 'Target hostname could not be resolved safely.' };
  }

  return { ok: true, url: parsed };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'manual' });
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Shared Deliverable Schema ----------
const DeliverablePushSchema = z.object({
  id: z.string().max(80).optional(),
  ears_type: z.string().max(24),
  priority: z.string().max(32),
  statement: z.string().min(1).max(600),
  evidence_quote: z.string().max(400).nullable().optional(),
  char_start: z.number().int().min(0).nullable().optional(),
  char_end: z.number().int().min(0).nullable().optional(),
});

// ---------- 1. Notion API (2026-12-01 + Markdown v2) ----------
const NotionPushSchema = z.object({
  projectTitle: z.string().trim().min(1).max(160),
  projectType: z.string().trim().max(120).optional(),
  readinessScore: z.number().min(0).max(100),
  readinessZone: z.enum(['BLOCKED', 'CAUTION', 'READY']),
  redactedQuote: z.string().max(8000),
  deliverables: z.array(DeliverablePushSchema).max(40),
  blockingItems: z.array(z.string().max(240)).max(20).optional(),
  signoffUrl: z.string().max(300).optional(),
});

function buildNotionMarkdownV2(d: z.infer<typeof NotionPushSchema>): string {
  const lines: string[] = [
    `# ${d.projectTitle}`,
    '',
    `**Readiness:** ${Math.round(d.readinessScore)}/100 (${d.readinessZone}) | **Type:** ${d.projectType || 'General Project'} | **Assumptions:** 0`,
    '',
  ];
  if (d.signoffUrl) {
    lines.push(`**Client Sign-Off Link:** ${d.signoffUrl}`, '');
  }
  if (d.blockingItems && d.blockingItems.length > 0) {
    lines.push('## Blocking Foundational Items', ...d.blockingItems.map((b) => `- [ ] ${b}`), '');
  }
  lines.push('## PII-Redacted Source Quote', `> ${d.redactedQuote.replace(/\n/g, '\n> ')}`, '');
  lines.push('## EARS Deliverables');
  for (const item of d.deliverables) {
    const offset =
      typeof item.char_start === 'number' && typeof item.char_end === 'number'
        ? ` \`[${item.char_start}:${item.char_end}]\``
        : '';
    lines.push(`- [ ] **[${item.ears_type} · ${item.priority}]** ${item.statement}${offset}`);
  }
  lines.push('', '---', '_Exported by Veronica (Team Six Spartans)_');
  return lines.join('\n');
}

export async function handleNotionPush(req: Request, res: Response): Promise<void> {
  const parsed = NotionPushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Notion export payload.' });
    return;
  }

  const d = parsed.data;
  const markdown = buildNotionMarkdownV2(d);
  const apiKey = process.env.NOTION_API_KEY?.trim();
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID?.trim();
  const parentPageId = process.env.NOTION_PARENT_PAGE_ID?.trim();

  const parentPayload = dataSourceId
    ? { data_source_id: dataSourceId }
    : parentPageId
    ? { page_id: parentPageId }
    : null;

  const requestBody = {
    parent: parentPayload || { data_source_id: 'YOUR_NOTION_DATA_SOURCE_ID' },
    properties: {
      Name: {
        title: [{ type: 'text', text: { content: d.projectTitle } }],
      },
    },
    markdown_version: 'v2',
    markdown,
  };

  if (!apiKey || !parentPayload) {
    res.json({
      mode: 'preview',
      status: 'preview_only',
      notionVersion: '2026-12-01',
      markdownVersion: 'v2',
      message:
        'Preview / Offline Fallback: Set NOTION_API_KEY and NOTION_DATA_SOURCE_ID (or NOTION_PARENT_PAGE_ID) on the server to push live.',
      markdown,
      payloadPreview: JSON.stringify(requestBody, null, 2),
    });
    return;
  }

  try {
    const apiRes = await fetchWithTimeout('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2026-12-01',
      },
      body: JSON.stringify(requestBody),
    });

    if (!apiRes.ok) {
      const errBody = await apiRes.text().catch(() => '');
      res.status(apiRes.status).json({
        mode: 'live',
        status: 'failed',
        notionVersion: '2026-12-01',
        markdownVersion: 'v2',
        httpStatus: apiRes.status,
        error: `Notion API returned HTTP ${apiRes.status}.`,
        detail: errBody.slice(0, 240),
        markdown,
      });
      return;
    }

    const created = (await apiRes.json()) as { id?: string; url?: string };
    res.json({
      mode: 'live',
      status: 'synced',
      notionVersion: '2026-12-01',
      markdownVersion: 'v2',
      pageId: created.id || null,
      pageUrl: created.url || null,
      message: 'Created Notion page via API 2026-12-01 (Markdown v2).',
      markdown,
    });
  } catch (err) {
    res.status(502).json({
      mode: 'live',
      status: 'failed',
      error: err instanceof Error ? err.message : 'Unable to reach Notion API.',
      markdown,
    });
  }
}

// ---------- 2. Jira Cloud API ----------
const JiraPushSchema = z.object({
  projectTitle: z.string().trim().min(1).max(160),
  deliverables: z.array(DeliverablePushSchema).min(1).max(15),
});

function buildJiraCsv(projectKey: string, deliverables: z.infer<typeof DeliverablePushSchema>[]): string {
  const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
  const header = ['Project Key', 'Issue Type', 'Summary', 'Description', 'Priority'].join(',');
  const rows = deliverables.map((item) => {
    const offset =
      typeof item.char_start === 'number' && typeof item.char_end === 'number'
        ? ` [${item.char_start}:${item.char_end}]`
        : '';
    const desc = `${item.statement}\n\nEvidence Quote${offset}: ${item.evidence_quote || 'User-added'}`;
    return [
      esc(projectKey),
      esc('Task'),
      esc(`[${item.ears_type}] ${item.statement.slice(0, 90)}`),
      esc(desc),
      esc(item.priority),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export async function handleJiraPush(req: Request, res: Response): Promise<void> {
  const parsed = JiraPushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select at least one EARS deliverable to push to Jira.' });
    return;
  }

  const baseUrl = process.env.JIRA_BASE_URL?.trim().replace(/\/+$/, '');
  const email = process.env.JIRA_EMAIL?.trim();
  const apiToken = process.env.JIRA_API_TOKEN?.trim();
  const projectKey = process.env.JIRA_PROJECT_KEY?.trim();

  const payloads = parsed.data.deliverables.map((item) => {
    const offset =
      typeof item.char_start === 'number' && typeof item.char_end === 'number'
        ? ` [${item.char_start}:${item.char_end}]`
        : '';
    const descText = `${item.statement}\n\nEvidence Quote${offset}: ${item.evidence_quote || 'User-added'}\n\nSource: Veronica (${parsed.data.projectTitle})`;
    return {
      fields: {
        project: { key: projectKey || 'PROJ' },
        summary: `[${item.ears_type}] ${item.statement.slice(0, 120)}`,
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: descText }],
            },
          ],
        },
        issuetype: { name: 'Task' },
      },
    };
  });

  const csvPreview = buildJiraCsv(projectKey || 'PROJ', parsed.data.deliverables);

  if (!baseUrl || !email || !apiToken || !projectKey) {
    res.json({
      mode: 'preview',
      status: 'preview_only',
      message:
        'Preview / Offline Fallback: Set JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN, and JIRA_PROJECT_KEY on the server to push live.',
      jsonPreview: JSON.stringify(payloads, null, 2),
      csvPreview,
      issues: [],
    });
    return;
  }

  const urlCheck = await validateSafeHttpsUrl(baseUrl);
  if (!urlCheck.ok) {
    res.status(400).json({ error: `Configured JIRA_BASE_URL rejected: ${urlCheck.error}` });
    return;
  }

  const authHeader = `Basic ${Buffer.from(`${email}:${apiToken}`).toString('base64')}`;
  const createdIssues: Array<{ key: string; url: string }> = [];
  const errors: string[] = [];

  for (const body of payloads) {
    try {
      const apiRes = await fetchWithTimeout(`${urlCheck.url.origin}/rest/api/3/issue`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      });
      if (apiRes.ok) {
        const json = (await apiRes.json()) as { key?: string };
        const key = json.key || 'CREATED';
        createdIssues.push({ key, url: `${urlCheck.url.origin}/browse/${encodeURIComponent(key)}` });
      } else {
        errors.push(`HTTP ${apiRes.status}`);
      }
    } catch {
      errors.push('Network error');
    }
  }

  if (createdIssues.length === 0) {
    res.status(502).json({
      mode: 'live',
      status: 'failed',
      message: `Jira push failed (${errors.join(', ')}). Download the JSON/CSV preview instead.`,
      issues: [],
      jsonPreview: JSON.stringify(payloads, null, 2),
      csvPreview,
    });
    return;
  }

  res.json({
    mode: 'live',
    status: errors.length > 0 ? 'partial' : 'synced',
    message: `Created ${createdIssues.length}/${payloads.length} Jira issue(s).`,
    issues: createdIssues,
    jsonPreview: JSON.stringify(payloads, null, 2),
    csvPreview,
  });
}

// ---------- 3. Trello REST API ----------
const TrelloPushSchema = z.object({
  projectTitle: z.string().trim().min(1).max(160),
  deliverables: z.array(DeliverablePushSchema).max(15),
  blockers: z.array(z.string().max(240)).max(10).optional(),
});

export async function handleTrelloPush(req: Request, res: Response): Promise<void> {
  const parsed = TrelloPushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Trello export payload.' });
    return;
  }

  const key = process.env.TRELLO_API_KEY?.trim();
  const token = process.env.TRELLO_TOKEN?.trim();
  const listId = process.env.TRELLO_LIST_ID?.trim();

  const cardSpecs: Array<{ name: string; desc: string }> = [
    ...(parsed.data.blockers || []).map((b) => ({
      name: `[Blocker] ${b.slice(0, 90)}`,
      desc: `Critical Foundational blocker from Veronica brief "${parsed.data.projectTitle}":\n\n${b}`,
    })),
    ...parsed.data.deliverables.map((item) => {
      const offset =
        typeof item.char_start === 'number' && typeof item.char_end === 'number'
          ? ` [${item.char_start}:${item.char_end}]`
          : '';
      return {
        name: `[${item.ears_type}] ${item.statement.slice(0, 90)}`,
        desc: `Priority: ${item.priority}\n\n${item.statement}\n\nEvidence Quote${offset}: ${item.evidence_quote || 'User-added'}`,
      };
    }),
  ].slice(0, 15);

  if (cardSpecs.length === 0) {
    res.status(400).json({ error: 'Add at least one deliverable or blocker to push to Trello.' });
    return;
  }

  if (!key || !token || !listId) {
    res.json({
      mode: 'preview',
      status: 'preview_only',
      message:
        'Preview / Offline Fallback: Set TRELLO_API_KEY, TRELLO_TOKEN, and TRELLO_LIST_ID on the server to push live.',
      cards: [],
      jsonPreview: JSON.stringify(cardSpecs, null, 2),
    });
    return;
  }

  const createdCards: Array<{ name: string; url: string }> = [];
  const errors: string[] = [];

  for (const spec of cardSpecs) {
    try {
      const params = new URLSearchParams({
        idList: listId,
        key,
        token,
        name: spec.name,
        desc: spec.desc,
      });
      const apiRes = await fetchWithTimeout(`https://api.trello.com/1/cards?${params.toString()}`, {
        method: 'POST',
      });
      if (apiRes.ok) {
        const json = (await apiRes.json()) as { shortUrl?: string; url?: string; name?: string };
        createdCards.push({ name: json.name || spec.name, url: json.shortUrl || json.url || '' });
      } else {
        errors.push(`HTTP ${apiRes.status}`);
      }
    } catch {
      errors.push('Network error');
    }
  }

  if (createdCards.length === 0) {
    res.status(502).json({
      mode: 'live',
      status: 'failed',
      message: `Trello push failed (${errors.join(', ')}). Copy the JSON preview instead.`,
      cards: [],
      jsonPreview: JSON.stringify(cardSpecs, null, 2),
    });
    return;
  }

  res.json({
    mode: 'live',
    status: errors.length > 0 ? 'partial' : 'synced',
    message: `Created ${createdCards.length}/${cardSpecs.length} Trello card(s).`,
    cards: createdCards,
    jsonPreview: JSON.stringify(cardSpecs, null, 2),
  });
}

// ---------- 4. Signed HTTPS Outbound Webhook (SSRF-Guarded) ----------
const WebhookPushSchema = z.object({
  targetUrl: z.string().trim().min(10).max(500),
  payload: z.record(z.string(), z.unknown()),
});

export async function handleOutboundWebhook(req: Request, res: Response): Promise<void> {
  const parsed = WebhookPushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid HTTPS webhook URL and payload.' });
    return;
  }

  const urlCheck = await validateSafeHttpsUrl(parsed.data.targetUrl);
  if (!urlCheck.ok) {
    res.status(400).json({ error: urlCheck.error });
    return;
  }

  const bodyString = JSON.stringify(parsed.data.payload);
  const signingSecret = process.env.WEBHOOK_SIGNING_SECRET?.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'Veronica-Webhook/1.0',
  };

  let signed = false;
  if (signingSecret) {
    const sig = crypto.createHmac('sha256', signingSecret).update(bodyString).digest('hex');
    headers['X-Veronica-Signature'] = `sha256=${sig}`;
    signed = true;
  }

  try {
    const resp = await fetchWithTimeout(urlCheck.url.toString(), {
      method: 'POST',
      headers,
      body: bodyString,
    });
    if (!resp.ok) {
      res.status(502).json({
        status: 'failed',
        httpStatus: resp.status,
        signed,
        message: `Webhook endpoint responded with HTTP ${resp.status}.`,
      });
      return;
    }
    res.json({
      status: 'sent',
      httpStatus: resp.status,
      signed,
      message: signed
        ? `Delivered signed HMAC-SHA256 webhook (HTTP ${resp.status}).`
        : `Delivered unsigned webhook (HTTP ${resp.status}). Set WEBHOOK_SIGNING_SECRET to enable HMAC signing.`,
    });
  } catch (err) {
    res.status(502).json({
      status: 'failed',
      signed,
      message: err instanceof Error ? err.message : 'Unable to reach webhook endpoint.',
    });
  }
}
