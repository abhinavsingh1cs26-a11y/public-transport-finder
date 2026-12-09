import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { env } from './config/env.ts';
import { closeDatabase, getDatabase } from './db/database.ts';
import { seedDatabaseIfEmpty } from './db/seed.ts';
import { apiNotFoundHandler, errorHandler } from './middleware/errorHandler.ts';
import transportRoutes from './routes/transportRoutes.ts';

async function startServer(): Promise<void> {
  const db = getDatabase();
  seedDatabaseIfEmpty(db);

  const app = express();
  const httpServer = http.createServer(app);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOrigins.length === 0 || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
      },
      credentials: false,
    })
  );

  app.use(express.json({ limit: '64kb' }));

  app.use('/api', transportRoutes);
  app.use('/api', apiNotFoundHandler);

  if (env.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`Public Transport Helper server listening on http://0.0.0.0:${env.port}`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  closeDatabase();
  process.exit(1);
});
