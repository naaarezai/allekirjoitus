import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { apiRouter } from './routes.js';
import { deleteDocumentRecord, getExpiredDocumentsForCleanup } from './db.js';
import { safeFilePath } from './pdfService.js';

const app = express();

if (config.TRUST_PROXY) {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'blob:', 'data:'],
        frameSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

if (config.allowedOrigins.length > 0) {
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
}

app.use(express.json({ limit: '6mb' }));

// API routes
app.use('/api', apiRouter);

// Serve built SPA in production (or when dist/ exists)
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: config.isProd ? '7d' : 0,
    })
  );

  // SPA fallback for client routes (/allekirjoita, /laheta, /sign/:token, /status/:token)
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Background cleanup for long-expired documents
async function runCleanup(): Promise<void> {
  try {
    const stale = getExpiredDocumentsForCleanup();
    for (const doc of stale) {
      const files = [safeFilePath(config.uploadsDir, doc.stored_filename)];
      if (doc.signed_filename) {
        files.push(safeFilePath(config.signedDir, doc.signed_filename));
      }
      deleteDocumentRecord(doc.id);
      for (const fp of files) {
        await fsp.unlink(fp).catch(() => {});
      }
    }
  } catch (err) {
    console.error('Siivousajossa tapahtui virhe:', err);
  }
}

setInterval(() => {
  void runCleanup();
}, 6 * 60 * 60 * 1000).unref();

// Global error handler
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Palvelinvirhe:', err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Palvelimella tapahtui odottamaton virhe.' });
});

app.listen(config.PORT, () => {
  console.log(`Sido Allekirjoitus API käynnissä portissa ${config.PORT} (${config.publicUrl})`);
  console.log(`Sähköpostin lähetys: ${config.emailProvider === 'none' ? 'Ei määritetty (kehitystila – linkit näytetään ruudulla)' : config.emailProvider.toUpperCase()}`);
});
