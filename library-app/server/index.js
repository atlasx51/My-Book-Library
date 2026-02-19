// server/index.js
'use strict';
require('dotenv').config();

const express    = require('express');
const helmet     = require('helmet');
const cors       = require('cors');
const rateLimit  = require('express-rate-limit');
const path       = require('path');

const authRoutes  = require('./routes/auth');
const bookRoutes  = require('./routes/books');

const app  = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';

// ── 1. TRUST PROXY (required for rate-limit on Railway/Render/Fly) ──
app.set('trust proxy', 1);

// ── 2. HELMET — sets all security headers including CSP ──────────────
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc:     ["'self'"],
      scriptSrc:      ["'self'", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com"],
      scriptSrcAttr:  ["'none'"],
      styleSrc:       ["'self'", "https://fonts.googleapis.com", "'unsafe-inline'"],
      fontSrc:        ["'self'", "https://fonts.gstatic.com"],
      imgSrc:         ["'self'", "data:", "https://covers.openlibrary.org"],
      connectSrc:     ["'self'", "https://openlibrary.org"],
      mediaSrc:       ["'self'"],
      frameSrc:       ["'none'"],
      objectSrc:      ["'none'"],
      baseUri:        ["'self'"],
      formAction:     ["'self'"],
      upgradeInsecureRequests: isProd ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false, // needed for camera API
  hsts: isProd ? { maxAge: 63072000, includeSubDomains: true, preload: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xContentTypeOptions: true,
  xDnsPrefetchControl: { allow: false },
  xFrameOptions: { action: 'deny' },
  xXssProtection: false, // deprecated; CSP handles this
  permissionsPolicy: {
    features: {
      camera:       ['self'],       // needed for barcode scanning
      microphone:   [],
      geolocation:  [],
      payment:      [],
      usb:          [],
    }
  }
}));

// ── 3. CORS ────────────────────────────────────────────────────────────
const allowedOrigins = isProd
  ? [process.env.ALLOWED_ORIGIN].filter(Boolean)
  : ['http://localhost:3000', 'http://127.0.0.1:3000'];

app.use(cors({
  origin: (origin, cb) => {
    // Allow requests with no origin (curl, mobile apps) in dev
    if (!origin && !isProd) return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: origin ${origin} not allowed.`));
  },
  methods: ['GET','POST','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
  credentials: true,
  maxAge: 86400,
}));

// ── 4. GLOBAL RATE LIMIT ───────────────────────────────────────────────
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
}));

// ── 5. BODY PARSER (limit payload size) ───────────────────────────────
app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

// ── 6. API ROUTES ──────────────────────────────────────────────────────
app.use('/api/auth',  authRoutes);
app.use('/api/books', bookRoutes);

// Health check (for Railway / Render uptime pings)
app.get('/api/health', (req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

// ── 7. SERVE FRONTEND ──────────────────────────────────────────────────
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir, {
  maxAge: isProd ? '7d' : 0,
  etag: true,
  index: 'index.html',
}));

// SPA fallback — all non-API routes serve index.html
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

// ── 8. GLOBAL ERROR HANDLER ────────────────────────────────────────────
app.use((err, req, res, _next) => {
  // Don't leak stack traces in production
  const status = err.status || err.statusCode || 500;
  const message = isProd && status === 500 ? 'Internal server error.' : err.message;
  if (status === 500) console.error('Unhandled error:', err);
  res.status(status).json({ error: message });
});

// ── 9. START ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅ Library server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
});

module.exports = app;
