# MadGum Lead Capture Server

Lightweight Express server that:
- Receives email submissions from the Shopify hero page
- Forwards leads to GoHighLevel as contacts
- Stores every lead in `leads.json` as a local backup
- Exposes a `/leads` endpoint for the admin dashboard

---

## Quick Start

### 1. Install dependencies

```bash
cd madgum/server
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in your values:

| Variable | Description |
|---|---|
| `GHL_API_KEY` | GoHighLevel private API key (Settings → Integrations → API Keys) |
| `GHL_LOCATION_ID` | GHL Location ID (Settings → Business Profile, or grab from the URL) |
| `PORT` | Port to run the server on (default: `3000`) |
| `ALLOWED_ORIGINS` | Comma-separated allowed CORS origins (use `*` for dev) |

### 3. Start the server

```bash
# Production
npm start

# Development (auto-restart on file changes)
npm run dev
```

The server starts at `http://localhost:3000`.

---

## Endpoints

### `POST /subscribe`

Capture a new lead.

**Request body:**
```json
{
  "email": "user@example.com",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "source": "madgum-shopify-hero"
}
```

**Success response (`200`):**
```json
{
  "ok": true,
  "message": "You're on the list.",
  "totalLeads": 42,
  "ghl": { "contact": { ... } }
}
```

**Error response (`400`):**
```json
{
  "ok": false,
  "error": "Invalid or missing email address."
}
```

---

### `GET /leads`

Returns all captured leads as JSON.

> **Warning:** This endpoint is unauthenticated. Add an API key check before exposing it publicly.

**Response:**
```json
{
  "ok": true,
  "count": 42,
  "leads": [
    {
      "email": "user@example.com",
      "timestamp": "2024-01-01T00:00:00.000Z",
      "source": "madgum-shopify-hero",
      "receivedAt": "2024-01-01T00:00:01.000Z"
    }
  ]
}
```

---

### `GET /health`

Health check endpoint.

```json
{
  "ok": true,
  "service": "madgum-server",
  "version": "1.0.0",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "ghlConfigured": true,
  "leadsOnFile": 42
}
```

---

## Deploying to Production

### Railway (recommended — free tier available)

1. Push the `server/` directory to a GitHub repo
2. Create a new project on [Railway](https://railway.app)
3. Connect your repo and set environment variables in the Railway dashboard
4. Railway will detect `package.json` and deploy automatically

### Render

1. Create a new Web Service on [Render](https://render.com)
2. Connect your repo
3. Set build command: `npm install`
4. Set start command: `npm start`
5. Add environment variables in the Render dashboard

### VPS / Digital Ocean

```bash
# On your server
git clone your-repo && cd madgum/server
npm install --production
cp .env.example .env && nano .env   # fill in your keys

# Run with PM2 for process management
npm install -g pm2
pm2 start index.js --name madgum-server
pm2 save
pm2 startup
```

---

## Connecting to Shopify

Once deployed, copy your server's public URL and:

1. In Shopify Admin → Online Store → Themes → Customize
2. Find the **MadGum Hero** section
3. Paste your server URL + `/subscribe` into the **Webhook URL** field
   - Example: `https://your-app.railway.app/subscribe`

Or update the `webhook_url` default in `madgum-hero.liquid` directly.

---

## GoHighLevel Setup

1. Log in to GoHighLevel
2. Go to **Settings → Integrations → API Keys**
3. Create a new API key with **Contacts: Write** permission
4. Copy the key into your `.env` as `GHL_API_KEY`
5. Find your Location ID: go to **Settings → Business Profile** — the Location ID appears in the URL or on the page
6. Paste it into `.env` as `GHL_LOCATION_ID`

Leads will be created as contacts with tags `madgum-waitlist` and `batch-002`, making them easy to filter and email in GHL.
