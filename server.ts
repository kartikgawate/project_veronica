import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  aiRouteLimiter,
  handleHelplineEscalate,
  handleTripwireAnalyze,
  helplineRouteLimiter,
  intelligenceRouter,
} from './server/intelligenceRoutes.ts';
import {
  handleTokenActorHash,
  handleTokenEvaluateVote,
  handleTokenGuardCheck,
  tokenGuardRateLimiter,
} from './server/tokenGuard.ts';
import {
  handleJiraPush,
  handleNotionPush,
  handleOutboundWebhook,
  handleTrelloPush,
  integrationsRateLimiter,
} from './server/integrations.ts';
import { handleExportPdf } from './server/pdfExport.ts';
import {
  handleWhatsAppInboxAck,
  handleWhatsAppInboxList,
  handleWhatsAppIncoming,
  handleWhatsAppSimulate,
  handleWhatsAppVerify,
  whatsappRateLimiter,
} from './server/whatsappWebhook.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Meta WhatsApp webhook MUST use express.raw BEFORE express.json() so HMAC-SHA256 matches exact bytes
  app.get('/api/webhooks/whatsapp', whatsappRateLimiter, handleWhatsAppVerify);
  app.post(
    '/api/webhooks/whatsapp',
    whatsappRateLimiter,
    express.raw({ type: 'application/json', limit: '100kb' }),
    handleWhatsAppIncoming
  );

  app.use(express.json({ limit: '100kb' }));

  app.use('/api', intelligenceRouter);
  // Aliases for non-/api clients sharing the exact same handlers and rate limiters
  app.post('/tripwire/analyze', aiRouteLimiter, handleTripwireAnalyze);
  app.post('/helpline/escalate', helplineRouteLimiter, handleHelplineEscalate);
  // Two-level Token Ledger anti-poisoning guard routes + aliases
  app.post('/api/token-ledger/check', tokenGuardRateLimiter, handleTokenGuardCheck);
  app.post('/token-ledger/check', tokenGuardRateLimiter, handleTokenGuardCheck);
  app.post('/api/token-ledger/actor-hash', tokenGuardRateLimiter, handleTokenActorHash);
  app.post('/token-ledger/actor-hash', tokenGuardRateLimiter, handleTokenActorHash);
  app.post('/api/token-ledger/evaluate-vote', tokenGuardRateLimiter, handleTokenEvaluateVote);
  app.post('/token-ledger/evaluate-vote', tokenGuardRateLimiter, handleTokenEvaluateVote);

  // Branded server-side PDF export (Executive white + cobalt A4 with script guard & symbol normalization)
  app.post('/api/export/pdf', integrationsRateLimiter, handleExportPdf);

  // External tool integrations (rate-limited, Zod-validated, server-only secrets, honest Preview/Offline Mode)
  app.post('/api/integrations/notion', integrationsRateLimiter, handleNotionPush);
  app.post('/api/integrations/jira', integrationsRateLimiter, handleJiraPush);
  app.post('/api/integrations/trello', integrationsRateLimiter, handleTrelloPush);
  app.post('/api/integrations/webhook', integrationsRateLimiter, handleOutboundWebhook);

  // Workspace-scoped WhatsApp tester & manual inbox pull routes
  app.post('/api/webhooks/whatsapp/simulate', whatsappRateLimiter, handleWhatsAppSimulate);
  app.get('/api/webhooks/whatsapp/inbox', whatsappRateLimiter, handleWhatsAppInboxList);
  app.post('/api/webhooks/whatsapp/inbox/ack', whatsappRateLimiter, handleWhatsAppInboxAck);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const typedErr = err as { type?: string; status?: number; message?: string };
      if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
        if (!res.headersSent) {
          res.status(413).json({ error: 'Request payload exceeds the 100kb limit.' });
        }
        return;
      }
      if (
        typedErr?.type === 'entity.parse.failed' ||
        (err instanceof SyntaxError && (err as { status?: number }).status === 400)
      ) {
        if (!res.headersSent) {
          res.status(400).json({ error: 'Invalid JSON request body.' });
        }
        return;
      }
      console.error('Unhandled server error:', err instanceof Error ? err.message : 'Unknown error');
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error.' });
      }
    }
  );

  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    process.env.DISABLE_HMR = 'true';

    // Serve a WebSocket-free /@vite/client module so Vite 8's client script
    // never attempts an HMR WebSocket connection in non-HMR environments.
    const viteClientStub = `
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    if (style.parentNode) style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url) {
  return url;
}

const BaseElement = typeof HTMLElement === 'function' ? HTMLElement : class {};
export class ErrorOverlay extends BaseElement {}
`;

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(viteClientStub);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Veronica server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Veronica server:', err);
  process.exit(1);
});
