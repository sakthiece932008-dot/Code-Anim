# Deploying Code Anim to GitHub Pages + Render

> **Google AI Studio Development & Preview:** All deployment variables (`VITE_API_BASE_URL`, `VITE_BASE_PATH`, `ALLOWED_ORIGINS`, `BACKEND_ONLY`, `ENABLE_UNTRUSTED_EXECUTION`, `GEMINI_MODEL`) are **optional** during development and preview. You do not need a Render URL or GitHub Pages URL until you are ready to deploy.

This guide walks through deploying **Code Anim** in production with:

- **Frontend (Static SPA)**: [GitHub Pages](https://pages.github.com/) built automatically via GitHub Actions (`.github/workflows/deploy.yml`) into `dist/`
- **Backend (Express API)**: [Render](https://render.com/) Node.js Web Service defined in `render.yaml`, serving `/api/*` JSON endpoints and holding `GEMINI_API_KEY` securely on the server

---

## Architecture Summary

```text
Browser
  ├─ Loads UI from GitHub Pages (https://<username>.github.io/<repo>/)
  │     • Vite builds static assets into dist/ with repository base path
  │     • dist/404.html + dist/.nojekyll support SPA navigation & page refreshes
  │     • VITE_API_BASE_URL is baked in at build time (no API keys in frontend)
  │
  └─ Calls Render Express API (https://<service>.onrender.com/api/*)
        • Binds to 0.0.0.0 and process.env.PORT
        • Strict CORS allows your GitHub Pages origin (ALLOWED_ORIGINS)
        • Keeps GEMINI_API_KEY exclusively on the server
        • Disables untrusted subprocess execution (ENABLE_UNTRUSTED_EXECUTION=false)
        • Automatically uses AI Simulation for languages without safe native execution
        • Always returns JSON (never HTML) for all API responses & errors
```

---

## Step 1: Export from Google AI Studio & Verify Files

Before pushing to GitHub, confirm your exported repository contains:

- `render.yaml` — Render Web Service blueprint
- `.github/workflows/deploy.yml` — GitHub Actions workflow for GitHub Pages
- `vite.config.ts` — Repository subpath (`VITE_BASE_PATH`) + `404.html` / `.nojekyll` generation
- `scripts/build-server.mjs` — Bundles `server.ts` into `dist-server/server.mjs` for Render
- `package.json` & `package-lock.json` — Lockfile required by `npm ci`
- `.env.example` — Environment variable reference (never commit a real `.env` file)

Verify `.env` is ignored by Git (`.gitignore` already excludes `.env`, `dist/`, and `dist-server/`).

---

## Step 2: Push the Project to GitHub

Create a new GitHub repository (for example, `code-anim`) and push the code:

```bash
git init
git add .
git commit -m "Configure Code Anim for GitHub Pages and Render"
git branch -M main
git remote add origin https://github.com/<your-github-username>/<your-repo-name>.git
git push -u origin main
```

> **Security check:** Never commit `.env` or paste `GEMINI_API_KEY` into any repository file or GitHub Actions variable.

---

## Step 3: Deploy the Express Backend on Render

### Option A — Deploy via Blueprint (`render.yaml`, Recommended)

1. Sign in to [Render](https://dashboard.render.com/).
2. Click **New +** → **Blueprint**.
3. Connect your GitHub account and select your repository.
4. Render detects `render.yaml` and configures `code-anim-api` automatically:
   - **Build Command:** `npm ci && npm run build:server`
   - **Start Command:** `node dist-server/server.mjs`
   - **Health Check Path:** `/api/health`
   - **Preconfigured Env Vars:** `NODE_ENV=production`, `BACKEND_ONLY=true`, `ENABLE_UNTRUSTED_EXECUTION=false`, `GEMINI_MODEL=gemini-4-hydrogen`
5. Fill in the two prompted environment variables:
   - **`GEMINI_API_KEY`**: Your Google Gemini API key (kept strictly server-side).
   - **`ALLOWED_ORIGINS`**: Your GitHub Pages origin, e.g.:
     ```text
     https://<your-github-username>.github.io
     ```
     *(If you use a custom domain, add it comma-separated: `https://<your-github-username>.github.io,https://codeanim.example.com`. Repository paths like `/code-anim/` are automatically normalized to the browser origin.)*
6. Click **Apply** and wait for the service to reach **Live** status.
7. Copy your public Render backend URL, for example:
   ```text
   https://code-anim-api.onrender.com
   ```

### Option B — Manual Render Web Service

If you prefer manual creation (**New + → Web Service**):
- **Runtime:** Node
- **Build Command:** `npm ci && npm run build:server`
- **Start Command:** `node dist-server/server.mjs`
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `BACKEND_ONLY=true`
  - `ENABLE_UNTRUSTED_EXECUTION=false`
  - `GEMINI_MODEL=gemini-4-hydrogen`
  - `GEMINI_API_KEY=<your-gemini-api-key>`
  - `ALLOWED_ORIGINS=https://<your-github-username>.github.io`

---

## Step 4: Configure `VITE_API_BASE_URL` in GitHub Actions

1. Open your GitHub repository → **Settings** → **Secrets and variables** → **Actions**.
2. Switch to the **Variables** tab (not Secrets — this is a public backend URL).
3. Click **New repository variable**:
   - **Name:** `VITE_API_BASE_URL`
   - **Value:** `https://code-anim-api.onrender.com` *(your Render URL, without a trailing `/api`)*
4. Save the variable.

> **Important:** Do **not** add `GEMINI_API_KEY` to GitHub. The browser never talks to Gemini directly.

---

## Step 5: Enable GitHub Pages

1. In your GitHub repository, open **Settings** → **Pages**.
2. Under **Build and deployment** → **Source**, select **GitHub Actions**.
3. Go to the **Actions** tab, select **Deploy Code Anim to GitHub Pages**, and click **Run workflow** (or push a commit to `main`).

The workflow automatically:
1. Installs dependencies with `npm ci`.
2. Detects your repository's exact Pages base path via `actions/configure-pages` (`/<repo-name>/` for project sites, or `/` for user/custom domains) and passes it as `VITE_BASE_PATH`.
3. Builds the frontend into `dist/` with `VITE_API_BASE_URL` pointing at your Render backend.
4. Generates `dist/404.html` and `dist/.nojekyll` so client-side navigation and browser refreshes work cleanly.
5. Publishes `dist/` to `https://<your-github-username>.github.io/<your-repo-name>/`.

---

## Step 6: Verify Production Deployment

### 1. Check Render Backend Health & JSON Error Boundaries

Replace `<render-url>` and `<your-github-username>` with your actual values:

```bash
# 1. Health endpoint must return HTTP 200 JSON
curl -i https://<render-url>/api/health

# 2. Unknown API path must return HTTP 404 JSON (never HTML)
curl -i https://<render-url>/api/does-not-exist

# 3. CORS preflight from GitHub Pages must return HTTP 204 with Access-Control-Allow-Origin
curl -i -X OPTIONS https://<render-url>/api/trace \
  -H "Origin: https://<your-github-username>.github.io" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type"
```

Expected `/api/health` fields:
- `"ok": true`
- `"untrustedExecutionEnabled": false`
- `"corsConfigured": true`
- `"aiConfigured": true`

### 2. Check the Live GitHub Pages App

1. Open `https://<your-github-username>.github.io/<your-repo-name>/`.
2. Press **F5 / Refresh** — the app should reload cleanly with no GitHub Pages 404.
3. Open Browser DevTools → **Network** tab.
4. Paste a Java, JavaScript, Python, or C++ snippet and click **Visualize**:
   - Requests must go to `https://<render-url>/api/trace` (never to `github.io/api/...` or `localhost`).
   - Responses must return `Content-Type: application/json` and HTTP `200`.
   - JavaScript/TypeScript run directly in the browser Web Worker; Java/C/C++ run via the safe deterministic tracer; Python and other languages automatically use server-side AI Simulation.

---

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Browser shows `API Response Error` or HTML 404 | `VITE_API_BASE_URL` variable was empty during the GitHub Actions build | Set `VITE_API_BASE_URL` in **Settings → Secrets and variables → Actions → Variables** and re-run the workflow |
| Console shows CORS error or HTTP `403` `CORS_ORIGIN_NOT_ALLOWED` | Render `ALLOWED_ORIGINS` does not match your GitHub Pages origin | Set `ALLOWED_ORIGINS=https://<your-github-username>.github.io` in Render and redeploy |
| First visualization after idle takes ~30–50 seconds | Render Free tier spins down after 15 minutes of inactivity | Wait for the cold start to complete, or upgrade the Render service plan |
| Python runs in AI Simulation instead of native Python | Untrusted subprocess execution is disabled in public production (`ENABLE_UNTRUSTED_EXECUTION=false`) | Expected security behavior; AI Simulation automatically visualizes Python safely |
| AI Simulation returns `AI_UNAVAILABLE` | `GEMINI_API_KEY` is missing or invalid on Render | Verify `GEMINI_API_KEY` in the Render dashboard and check `/api/health` (`aiConfigured: true`) |
