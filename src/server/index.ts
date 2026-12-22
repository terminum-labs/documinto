import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { initConfig } from './config.js';
import { closeDb } from './db.js';
import { authRoutes } from './routes/auth.js';
import { documentRoutes } from './routes/documents.js';
import { outboxRoutes } from './routes/outbox.js';
import { signingRoutes } from './routes/signing.js';
import { verifyRoutes } from './routes/verify.js';

async function main() {
  const cfg = await initConfig();

  const app = new Hono();

  app.onError((err, c) => {
    console.error('[documinto] Unhandled server error:', err);
    return c.json({ error: 'Internal server error' }, 500);
  });

  // Health checks for Terminum Cloud, Cloud Run, Docker, Render, Railway, Fly
  const healthPayload = () => ({
    status: 'ok',
    service: 'documinto',
    database: cfg.dbDialect,
    signingAlgorithm: cfg.signingAlgorithm,
    timestamp: new Date().toISOString(),
  });

  app.get('/health', (c) => c.json(healthPayload()));
  app.get('/healthz', (c) => c.json(healthPayload()));
  app.get('/api/health', (c) =>
    c.json({
      ...healthPayload(),
      smtpEnabled: cfg.smtp.enabled,
      keyFingerprint: cfg.signingKeyFingerprint,
    })
  );

  // API Routes
  app.route('/api/auth', authRoutes);
  app.route('/api/documents', documentRoutes);
  app.route('/api/sign', signingRoutes);
  app.route('/api/outbox', outboxRoutes);
  app.route('/api/verify', verifyRoutes);

  app.all('/api/*', (c) => c.json({ error: 'API route not found' }, 404));

  // Serve compiled frontend static assets in production
  const publicDir = path.resolve(process.cwd(), 'dist/public');
  if (fs.existsSync(publicDir)) {
    app.use(
      '/*',
      serveStatic({
        root: './dist/public',
      })
    );

    const indexHtmlPath = path.join(publicDir, 'index.html');
    app.get('*', (c) => {
      if (!fs.existsSync(indexHtmlPath)) {
        return c.text('Frontend build missing. Run npm run build.', 500);
      }
      return c.html(fs.readFileSync(indexHtmlPath, 'utf8'));
    });
  } else {
    app.get('/', (c) =>
      c.text('Documinto API running in dev mode. Open Vite dev server at http://localhost:5173')
    );
  }

  const server = serve(
    {
      fetch: app.fetch,
      port: cfg.port,
      hostname: '0.0.0.0',
    },
    (info) => {
      console.log(
        `[documinto] Listening on http://0.0.0.0:${info.port} (db: ${cfg.dbDialect}, crypto: ${cfg.signingAlgorithm}, smtp: ${
          cfg.smtp.enabled ? cfg.smtp.host : 'in-app outbox'
        })`
      );
    }
  );

  function shutdown() {
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[documinto] Fatal startup error:', err);
  process.exit(1);
});
