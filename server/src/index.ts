import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { scanRouter } from './routes/scan';
import { analyzeRouter } from './routes/analyze';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// Root endpoint
app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'MailFlow API Server',
    endpoints: {
      health: '/api/health',
      scan: '/api/scan',
      analyze: '/api/analyze'
    }
  });
});

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'MailFlow API', timestamp: new Date().toISOString() });
});

// Primary scan endpoint
app.use('/api/scan', scanRouter);

// Server-side deep scan: fetch any URL & extract hidden emails/names/phones/addresses
app.use('/api/analyze', analyzeRouter);

if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`[MailFlow API Server] Running on http://localhost:${PORT}`);
  });
}

export default app;

