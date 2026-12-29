import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

const TOKEN_PATTERN = /^\[(PHONE|EMAIL|ACCOUNT)_\d+\]$/;
const WORKSPACE_ID_PATTERN = /^ws_[a-zA-Z0-9_\-]{30,80}$/;
const VAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_VAULT_ENTRIES = 500;
const REHYDRATE_CONFIRM_HEADER = 'x-veronica-rehydrate-confirm';
const REHYDRATE_CONFIRM_VALUE = 'user-confirmed';

export type VaultMode = 'persistent' | 'ephemeral';

interface VaultEntry {
  vaultId: string;
  workspaceId: string;
  iv: string; // base64, 12 bytes
  authTag: string; // base64, 16 bytes
  ciphertext: string; // base64
  tokenCount: number;
  createdAtMs: number;
  expiresAtMs: number;
}

const vaultStore = new Map<string, VaultEntry>();

/**
 * Resolves the AES-256-GCM 32-byte key from process.env.PII_VAULT_KEY (hex or base64).
 * When unset or invalid, generates a CSPRNG ephemeral key held strictly in memory
 * for the current container lifecycle (never hardcoded, never logged).
 */
function resolveVaultKey(): { key: Buffer; mode: VaultMode } {
  const raw = (process.env.PII_VAULT_KEY || '').trim();
  if (raw) {
    // Support 64-char hex key
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return { key: Buffer.from(raw, 'hex'), mode: 'persistent' };
    }
    // Support base64-encoded 32-byte key
    try {
      const decoded = Buffer.from(raw, 'base64');
      if (decoded.length === 32) {
        return { key: decoded, mode: 'persistent' };
      }
    } catch {
      // Fall through to ephemeral key
    }
    console.warn(
      '[Veronica PII Vault] PII_VAULT_KEY is not a valid 32-byte hex/base64 value; using ephemeral in-memory key.'
    );
  }
  return { key: crypto.randomBytes(32), mode: 'ephemeral' };
}

const { key: VAULT_KEY, mode: VAULT_MODE } = resolveVaultKey();

export function getPiiVaultStatus(): {
  vaultMode: VaultMode;
  piiVaultPersistent: boolean;
} {
  return {
    vaultMode: VAULT_MODE,
    piiVaultPersistent: VAULT_MODE === 'persistent',
  };
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneExpiredEntries(now = Date.now()): void {
  for (const [id, entry] of vaultStore.entries()) {
    if (entry.expiresAtMs <= now) {
      vaultStore.delete(id);
    }
  }
  // Bound total memory usage by evicting oldest entries if cap is exceeded
  if (vaultStore.size >= MAX_VAULT_ENTRIES) {
    const sorted = Array.from(vaultStore.values()).sort(
      (a, b) => a.createdAtMs - b.createdAtMs
    );
    const removeCount = vaultStore.size - MAX_VAULT_ENTRIES + 1;
    for (let i = 0; i < removeCount; i += 1) {
      vaultStore.delete(sorted[i].vaultId);
    }
  }
}

const VaultMappingItemSchema = z.object({
  token: z.string().regex(TOKEN_PATTERN),
  value: z.string().min(1).max(320),
  type: z.enum(['phone', 'email', 'account']),
});

const StoreVaultRequestSchema = z.object({
  workspaceId: z.string().regex(WORKSPACE_ID_PATTERN),
  mappings: z.array(VaultMappingItemSchema).min(1).max(100),
});

const RehydrateVaultRequestSchema = z.object({
  vaultId: z.string().regex(/^pv_[a-f0-9]{32}$/),
  workspaceId: z.string().regex(WORKSPACE_ID_PATTERN),
  text: z.string().min(1).max(30000),
});

const VaultIdParamSchema = z.string().regex(/^pv_[a-f0-9]{32}$/);

function encryptMappings(mappings: Array<{ token: string; value: string; type: string }>): {
  iv: string;
  authTag: string;
  ciphertext: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_KEY, iv);
  const plaintext = Buffer.from(JSON.stringify(mappings), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptMappings(
  entry: VaultEntry
): Array<{ token: string; value: string; type: string }> {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    VAULT_KEY,
    Buffer.from(entry.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(entry.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(entry.ciphertext, 'base64')),
    decipher.final(),
  ]);
  const parsed = JSON.parse(decrypted.toString('utf8'));
  const verified = z.array(VaultMappingItemSchema).parse(parsed);
  return verified;
}

// POST /api/pii-vault/store
export function handleVaultStore(req: Request, res: Response): void {
  const parsed = StoreVaultRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid PII vault store payload.' });
    return;
  }

  const now = Date.now();
  pruneExpiredEntries(now);

  const { workspaceId, mappings } = parsed.data;
  const vaultId = `pv_${crypto.randomBytes(16).toString('hex')}`;
  const expiresAtMs = now + VAULT_TTL_MS;

  try {
    const encrypted = encryptMappings(mappings);
    const entry: VaultEntry = {
      vaultId,
      workspaceId,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      ciphertext: encrypted.ciphertext,
      tokenCount: mappings.length,
      createdAtMs: now,
      expiresAtMs,
    };
    vaultStore.set(vaultId, entry);

    // Return metadata only — never echo plaintext PII
    res.status(201).json({
      vaultId,
      tokenCount: entry.tokenCount,
      expiresAt: new Date(expiresAtMs).toISOString(),
      vaultMode: VAULT_MODE,
    });
  } catch {
    res.status(500).json({ error: 'Unable to encrypt PII recovery map.' });
  }
}

// POST /api/pii-vault/rehydrate
export function handleVaultRehydrate(req: Request, res: Response): void {
  const confirmHeader = String(req.headers[REHYDRATE_CONFIRM_HEADER] || '').trim();
  if (confirmHeader !== REHYDRATE_CONFIRM_VALUE) {
    res.status(403).json({
      error: 'Explicit user confirmation header is required before rehydrating PII.',
    });
    return;
  }

  const parsed = RehydrateVaultRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid PII vault rehydrate payload.' });
    return;
  }

  const { vaultId, workspaceId, text } = parsed.data;
  const now = Date.now();
  pruneExpiredEntries(now);

  const entry = vaultStore.get(vaultId);
  if (!entry || entry.expiresAtMs <= now) {
    res.status(404).json({
      error: 'Recovery map expired or not found. In ephemeral mode, server restarts clear vault entries.',
    });
    return;
  }

  if (!timingSafeEqualString(entry.workspaceId, workspaceId)) {
    res.status(403).json({ error: 'Workspace does not match this recovery map.' });
    return;
  }

  try {
    const mappings = decryptMappings(entry);
    let output = text;
    let replacedCount = 0;

    for (const item of mappings) {
      if (output.includes(item.token)) {
        const parts = output.split(item.token);
        replacedCount += parts.length - 1;
        output = parts.join(item.value);
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      text: output,
      replacedCount,
      expiresAt: new Date(entry.expiresAtMs).toISOString(),
      vaultMode: VAULT_MODE,
    });
  } catch {
    res.status(500).json({ error: 'Unable to decrypt recovery map.' });
  }
}

// DELETE /api/pii-vault/:vaultId
export function handleVaultDelete(req: Request, res: Response): void {
  const parsedId = VaultIdParamSchema.safeParse(req.params.vaultId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid vault identifier.' });
    return;
  }

  const headerWorkspace = String(req.headers['x-veronica-workspace-id'] || '').trim();
  const queryWorkspace =
    typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
  const workspaceId = headerWorkspace || queryWorkspace;

  if (!WORKSPACE_ID_PATTERN.test(workspaceId)) {
    res.status(400).json({ error: 'Valid workspace identifier is required to delete a vault entry.' });
    return;
  }

  const vaultId = parsedId.data;
  const entry = vaultStore.get(vaultId);
  if (!entry) {
    res.json({ deleted: false });
    return;
  }

  if (!timingSafeEqualString(entry.workspaceId, workspaceId)) {
    res.status(403).json({ error: 'Workspace does not match this recovery map.' });
    return;
  }

  vaultStore.delete(vaultId);
  res.json({ deleted: true });
}

// Prevent caching of any vault response
export function noStoreVaultHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}
