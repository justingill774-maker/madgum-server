'use strict';

require('dotenv').config();

const express  = require('express');
const cors     = require('cors');
const fetch    = require('node-fetch');
const fs       = require('fs');
const path     = require('path');

// ── Config ────────────────────────────────────────────────────────────────────
const PORT            = parseInt(process.env.PORT || '3000', 10);
const GHL_API_KEY     = process.env.GHL_API_KEY     || '';
const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim());

const LEADS_FILE = path.join(__dirname, 'leads.json');

// ── CORS ──────────────────────────────────────────────────────────────────────
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (curl, Postman, same-origin)
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error('Not allowed by CORS: ' + origin));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function readLeads() {
  try {
    if (!fs.existsSync(LEADS_FILE)) return [];
    const raw = fs.readFileSync(LEADS_FILE, 'utf8').trim();
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('[leads] Failed to read leads.json:', err.message);
    return [];
  }
}

function writeLead(lead) {
  const leads = readLeads();
  leads.push(lead);
  fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), 'utf8');
  return leads.length;
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

async function forwardToGHL(email) {
  if (!GHL_API_KEY || !GHL_LOCATION_ID) {
    console.warn('[ghl] GHL_API_KEY or GHL_LOCATION_ID not set — skipping GHL forwarding.');
    return { skipped: true };
  }

  const body = {
    email: email.trim(),
    locationId: GHL_LOCATION_ID,
    tags: ['madgum-waitlist', 'batch-002'],
  };

  const res = await fetch('https://services.leadconnectorhq.com/contacts/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GHL_API_KEY}`,
      'Version': '2021-07-28',
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = data.message || data.msg || res.statusText;
    throw new Error(`GHL API error ${res.status}: ${msg}`);
  }

  return data;
}

// ── App ───────────────────────────────────────────────────────────────────────
const app = express();

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));   // pre-flight
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── POST /subscribe ───────────────────────────────────────────────────────────
// Accepts: { email, timestamp?, source? }
// 1. Validates email
// 2. Saves to leads.json
// 3. Forwards to GoHighLevel
app.post('/subscribe', async (req, res) => {
  const { email, timestamp, source } = req.body || {};

  if (!isValidEmail(email)) {
    return res.status(400).json({ ok: false, error: 'Invalid or missing email address.' });
  }

  const lead = {
    email:     email.trim().toLowerCase(),
    timestamp: timestamp || new Date().toISOString(),
    source:    source    || 'unknown',
    receivedAt: new Date().toISOString(),
  };

  // ── 1. Persist locally ──────────────────────────────────────────────────────
  let totalLeads;
  try {
    totalLeads = writeLead(lead);
    console.log(`[leads] Saved lead #${totalLeads}: ${lead.email}`);
  } catch (err) {
    console.error('[leads] Failed to save lead:', err.message);
    return res.status(500).json({ ok: false, error: 'Failed to save lead locally.' });
  }

  // ── 2. Forward to GHL ───────────────────────────────────────────────────────
  let ghlResult;
  try {
    ghlResult = await forwardToGHL(lead.email);
    if (!ghlResult.skipped) {
      console.log(`[ghl] Contact created for ${lead.email}`);
    }
  } catch (err) {
    // Log the GHL error but don't fail the request — lead is already saved locally.
    console.error('[ghl] Failed to create GHL contact:', err.message);
    ghlResult = { error: err.message };
  }

  return res.status(200).json({
    ok: true,
    message: "You're on the list.",
    totalLeads,
    ghl: ghlResult,
  });
});

// ── GET /leads ────────────────────────────────────────────────────────────────
// Returns all captured leads as JSON.
// Protect this in production with an API key or auth middleware.
app.get('/leads', (req, res) => {
  const leads = readLeads();
  return res.json({
    ok:    true,
    count: leads.length,
    leads,
  });
});

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  return res.json({
    ok:        true,
    service:   'madgum-server',
    version:   '1.0.0',
    timestamp: new Date().toISOString(),
    ghlConfigured: !!(GHL_API_KEY && GHL_LOCATION_ID),
    leadsOnFile: readLeads().length,
  });
});

// ── 404 fallback ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'Not found.' });
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[server] Unhandled error:', err.message);
  res.status(500).json({ ok: false, error: 'Internal server error.' });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🟢 MadGum server running on http://localhost:${PORT}`);
  console.log(`   POST /subscribe  — capture a lead`);
  console.log(`   GET  /leads      — view all leads`);
  console.log(`   GET  /health     — server health\n`);
  if (!GHL_API_KEY || !GHL_LOCATION_ID) {
    console.warn('⚠️  GHL credentials not set. Copy .env.example to .env and fill in your keys.\n');
  }
});
