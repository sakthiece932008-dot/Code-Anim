import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackendApp } from './backend/app';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function startServer() {
  const app = await createBackendApp();
  const isProduction = process.env.NODE_ENV === 'production';
  const backendOnly = (process.env.BACKEND_ONLY || '').trim().toLowerCase() === 'true';

  if (!isProduction && !backendOnly) {
    // Development & Google AI Studio Preview: same-origin Vite SPA + Express API
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const hasDistIndex = fs.existsSync(path.join(distDir, 'index.html'));

    if (!backendOnly && hasDistIndex) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      // API-only mode (e.g. Render production backend paired with GitHub Pages frontend)
      app.get('/', (_req: Request, res: Response) => {
        res.json({
          ok: true,
          service: 'code-anim-api',
          environment: isProduction ? 'production' : 'development',
          health: '/api/health',
          adapters: '/api/adapters',
        });
      });
      app.use((req: Request, res: Response) => {
        res.status(404).json({
          success: false,
          error: `Endpoint ${req.path} was not found on the Code Anim API.`,
          errorDetail: {
            code: 'API_ROUTE_NOT_FOUND',
            category: 'api_response_error',
            message: `Unknown route "${req.path}". API routes are served under /api/*.`,
          },
        });
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(
      `Code Anim server listening on http://${HOST}:${PORT} (${isProduction ? 'production' : 'development'}, backendOnly=${backendOnly})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Code Anim server:', err);
  process.exit(1);
});
