/**
 * index.js – Catalyst Cloud Function entry point.
 *
 * Zoho Catalyst Cloud Functions export a handler that receives the
 * Express app. The platform wraps it with their routing infrastructure.
 *
 * Local dev: node index.js (starts a plain Express server on port 3000)
 */

'use strict';

const express = require('express');
const cors    = require('cors');

const app = express();

// ── Middleware ──────────────────────────────────────────────────────────────
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || '*',
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logger (dev)
if (process.env.NODE_ENV !== 'production') {
  app.use((req, _res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
  });
}

// ── Health check ────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

// ── Routes ──────────────────────────────────────────────────────────────────
app.use('/api/auth',              require('./routes/auth'));
app.use('/api/purchase-requests', require('./routes/purchase-requests'));
app.use('/api/quotations',        require('./routes/quotations'));
app.use('/api/purchase-orders',   require('./routes/purchase-orders'));
app.use('/api/reports',           require('./routes/reports'));
app.use('/api/vendors',           require('./routes/vendors'));
app.use('/api/admin',             require('./routes/admin'));

// ── 404 / error handlers ────────────────────────────────────────────────────
app.use('/api/*', (_req, res) => res.status(404).json({ message: 'API endpoint not found.' }));

app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ message: err.message || 'Internal server error.' });
});

// ── Catalyst export / local server ─────────────────────────────────────────
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`ProcureFlow API running on http://localhost:${PORT}`));
}

// Catalyst Cloud Functions export format
module.exports = app;
