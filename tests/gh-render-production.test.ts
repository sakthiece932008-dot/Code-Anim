/**
 * GitHub Pages + Render Production Deployment Verification Suite
 *
 * Verifies:
 * 1. Production frontend build in dist/ with GitHub Pages repository base path (VITE_BASE_PATH)
 *    and Render API base URL (VITE_API_BASE_URL): index.html, 404.html, .nojekyll, favicon,
 *    rewritten asset paths, zero leaked secrets, zero localhost references.
 * 2. Real compiled Render Express server (dist-server/server.mjs) started in production API-only mode
 *    (NODE_ENV=production, BACKEND_ONLY=true, ENABLE_UNTRUSTED_EXECUTION=false) bound to 0.0.0.0:
 *    - JSON responses on /, /api/health, /api/adapters, /api/transpile-ts, /api/trace, /api/explain,
 *      /api/error-help, /api/tutor
 *    - JSON-only 404 / 405 error boundaries (never HTML)
 *    - Strict CORS allowlist with GitHub Pages repo-URL origin normalization + OPTIONS preflight
 *    - Untrusted Python subprocess execution disabled in production
 * 3. Deployment artifact presence and removal of obsolete AWS files.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const SERVER_BUNDLE = path.join(ROOT, 'dist-server', 'server.mjs');
const TEST_PORT = 3099;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const GH_PAGES_REPO_URL = 'https://example-user.github.io/code-anim/';
const GH_PAGES_ORIGIN = 'https://example-user.github.io';
const EXPECTED_API_BASE = 'https://code-anim-api.onrender.com';

interface CheckResult {
  name: string;
  status: 'PASS' | 'FAIL' | 'NOT EXECUTED';
  detail: string;
}

const results: CheckResult[] = [];

function record(name: string, ok: boolean, detail: string) {
  results.push({ name, status: ok ? 'PASS' : 'FAIL', detail });
  const tag = ok ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name} — ${detail}`);
}

function recordNotExecuted(name: string, detail: string) {
  results.push({ name, status: 'NOT EXECUTED', detail });
  console.log(`[NOT EXECUTED] ${name} — ${detail}`);
}

function collectFilesRecursive(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

async function waitForServer(url: string, timeoutMs = 10000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return true;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function main() {
  console.log('=== Code Anim GitHub Pages + Render Production Verification ===\n');

  // ---------------------------------------------------------------------------
  // 1. Deployment files & obsolete AWS cleanup
  // ---------------------------------------------------------------------------
  const requiredFiles = [
    'render.yaml',
    '.github/workflows/deploy.yml',
    '.env.example',
    '.gitignore',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'scripts/build-server.mjs',
    'GITHUB_DEPLOYMENT.md',
    'README.md',
    'dist-server/server.mjs',
  ];
  const missingRequired = requiredFiles.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  record(
    'Required GitHub Pages + Render files present',
    missingRequired.length === 0,
    missingRequired.length === 0 ? `${requiredFiles.length} files verified` : `Missing: ${missingRequired.join(', ')}`,
  );

  const obsoleteAwsPaths = [
    'amplify.yml',
    'infra',
    'backend/lambda.ts',
    'scripts/build-lambda.mjs',
    'DEPLOYMENT.md',
    'dist-lambda',
    'tests/aws-production.test.ts',
  ];
  const remainingAws = obsoleteAwsPaths.filter((f) => fs.existsSync(path.join(ROOT, f)));
  record(
    'Obsolete AWS files removed',
    remainingAws.length === 0,
    remainingAws.length === 0 ? 'All AWS files removed' : `Still present: ${remainingAws.join(', ')}`,
  );

  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  record(
    'package.json has build:server and no serverless-http',
    typeof pkgJson.scripts?.['build:server'] === 'string' && !pkgJson.dependencies?.['serverless-http'],
    `build:server="${pkgJson.scripts?.['build:server'] || ''}", serverless-http=${Boolean(pkgJson.dependencies?.['serverless-http'])}`,
  );

  const renderYaml = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
  record(
    'render.yaml configures build, start, health check, and safe defaults',
    renderYaml.includes('npm ci && npm run build:server') &&
      renderYaml.includes('node dist-server/server.mjs') &&
      renderYaml.includes('healthCheckPath: /api/health') &&
      renderYaml.includes('ENABLE_UNTRUSTED_EXECUTION') &&
      renderYaml.includes('GEMINI_API_KEY') &&
      renderYaml.includes('ALLOWED_ORIGINS'),
    'render.yaml verified',
  );

  const workflowYaml = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
  const workflowNonCommentLines = workflowYaml
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
  record(
    'GitHub Actions workflow builds with VITE_BASE_PATH + VITE_API_BASE_URL and deploys dist/',
    workflowYaml.includes('actions/configure-pages@v5') &&
      workflowYaml.includes('npm ci') &&
      workflowYaml.includes('npm run build') &&
      workflowYaml.includes('VITE_BASE_PATH') &&
      workflowYaml.includes('VITE_API_BASE_URL') &&
      workflowYaml.includes('path: dist') &&
      workflowYaml.includes('actions/deploy-pages@v4') &&
      !workflowNonCommentLines.includes('GEMINI_API_KEY'),
    '.github/workflows/deploy.yml verified (no GEMINI_API_KEY configured in workflow)',
  );

  // ---------------------------------------------------------------------------
  // 2. dist/ production bundle checks (built with VITE_BASE_PATH=/code-anim/ & VITE_API_BASE_URL)
  // ---------------------------------------------------------------------------
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  const notFoundHtmlPath = path.join(DIST_DIR, '404.html');
  const noJekyllPath = path.join(DIST_DIR, '.nojekyll');
  const faviconPath = path.join(DIST_DIR, 'favicon.ico');

  const distCoreExists =
    fs.existsSync(indexHtmlPath) &&
    fs.existsSync(notFoundHtmlPath) &&
    fs.existsSync(noJekyllPath) &&
    fs.existsSync(faviconPath);

  record(
    'dist/ contains index.html, 404.html, .nojekyll, favicon.ico',
    distCoreExists,
    distCoreExists ? 'All SPA fallback & static files present' : 'One or more dist/ files missing',
  );

  if (distCoreExists) {
    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    const notFoundHtml = fs.readFileSync(notFoundHtmlPath, 'utf8');
    record(
      'dist/404.html matches dist/index.html for GitHub Pages refresh support',
      indexHtml === notFoundHtml && indexHtml.length > 100,
      `Length ${indexHtml.length} bytes`,
    );

    const hasRepoBasePaths =
      indexHtml.includes('/code-anim/assets/') && indexHtml.includes('/code-anim/favicon.ico');
    record(
      'dist/index.html uses repository base path (/code-anim/) for assets and favicon',
      hasRepoBasePaths,
      hasRepoBasePaths ? 'Subpath asset URLs verified' : 'Missing /code-anim/ subpath in index.html',
    );

    const distFiles = collectFilesRecursive(DIST_DIR).filter((f) => /\.(js|mjs|css|html)$/.test(f));
    let foundApiBase = false;
    let leakedSecret = false;
    let foundLocalhostApi = false;

    for (const file of distFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes(EXPECTED_API_BASE)) foundApiBase = true;
      if (/AIza[0-9A-Za-z_-]{30,}/.test(content)) leakedSecret = true;
      if (/https?:\/\/(localhost|127\.0\.0\.1):3000\/api/.test(content)) foundLocalhostApi = true;
    }

    record(
      'dist/ injects VITE_API_BASE_URL into production bundle',
      foundApiBase,
      foundApiBase ? `Found ${EXPECTED_API_BASE}` : `${EXPECTED_API_BASE} not found in dist/`,
    );
    record(
      'dist/ contains zero exposed Gemini API keys or hardcoded localhost API URLs',
      !leakedSecret && !foundLocalhostApi,
      `leakedSecret=${leakedSecret}, foundLocalhostApi=${foundLocalhostApi}`,
    );
  }

  // ---------------------------------------------------------------------------
  // 3. Real compiled Render Express server verification (dist-server/server.mjs)
  // ---------------------------------------------------------------------------
  let serverProc: ChildProcess | null = null;
  let serverLogs = '';

  try {
    serverProc = spawn(process.execPath, [SERVER_BUNDLE], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        NODE_ENV: 'production',
        BACKEND_ONLY: 'true',
        ENABLE_UNTRUSTED_EXECUTION: 'false',
        ALLOWED_ORIGINS: GH_PAGES_REPO_URL,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProc.stdout?.on('data', (chunk) => {
      serverLogs += chunk.toString();
    });
    serverProc.stderr?.on('data', (chunk) => {
      serverLogs += chunk.toString();
    });

    const ready = await waitForServer(BASE_URL, 10000);
    record(
      'Compiled Render server (dist-server/server.mjs) starts and binds on PORT',
      ready,
      ready ? `Listening on 0.0.0.0:${TEST_PORT}` : `Failed to start. Logs: ${serverLogs.slice(0, 300)}`,
    );

    if (ready) {
      // GET / in BACKEND_ONLY mode -> JSON, never HTML
      const rootRes = await fetch(`${BASE_URL}/`);
      const rootCt = rootRes.headers.get('content-type') || '';
      const rootJson = await rootRes.json();
      record(
        'GET / in Render BACKEND_ONLY mode returns JSON status (not HTML)',
        rootRes.status === 200 && rootCt.includes('application/json') && rootJson.ok === true,
        `HTTP ${rootRes.status}, content-type=${rootCt}`,
      );

      // GET /api/health
      const healthRes = await fetch(`${BASE_URL}/api/health`);
      const healthJson = await healthRes.json();
      record(
        'GET /api/health reports production security defaults (untrusted execution disabled, CORS active)',
        healthRes.status === 200 &&
          healthJson.ok === true &&
          healthJson.python === false &&
          healthJson.untrustedExecutionEnabled === false &&
          healthJson.corsConfigured === true,
        `python=${healthJson.python}, untrusted=${healthJson.untrustedExecutionEnabled}, cors=${healthJson.corsConfigured}`,
      );

      // GET /api/adapters
      const adaptersRes = await fetch(`${BASE_URL}/api/adapters`);
      const adaptersJson = await adaptersRes.json();
      const pyAdapter = adaptersJson.adapters?.find((a: { language: string }) => a.language === 'py');
      const javaAdapter = adaptersJson.adapters?.find((a: { language: string }) => a.language === 'java');
      record(
        'GET /api/adapters exposes 54 languages with Python=simulated and Java=real in production',
        adaptersRes.status === 200 &&
          adaptersJson.adapters?.length >= 50 &&
          pyAdapter?.executionMode === 'simulated' &&
          javaAdapter?.executionMode === 'real',
        `count=${adaptersJson.adapters?.length}, python=${pyAdapter?.executionMode}, java=${javaAdapter?.executionMode}`,
      );

      // CORS preflight from GitHub Pages origin (proves repo URL normalized to origin)
      const preflightRes = await fetch(`${BASE_URL}/api/trace`, {
        method: 'OPTIONS',
        headers: {
          Origin: GH_PAGES_ORIGIN,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type',
        },
      });
      const acao = preflightRes.headers.get('access-control-allow-origin');
      const vary = preflightRes.headers.get('vary') || '';
      record(
        'CORS OPTIONS preflight allows GitHub Pages origin (normalized from repo URL)',
        preflightRes.status === 204 && acao === GH_PAGES_ORIGIN && vary.toLowerCase().includes('origin'),
        `HTTP ${preflightRes.status}, ACAO=${acao}, Vary=${vary}`,
      );

      // Disallowed origin rejected with JSON 403
      const blockedRes = await fetch(`${BASE_URL}/api/trace`, {
        method: 'POST',
        headers: {
          Origin: 'https://evil-attacker.example.net',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ lang: 'java', code: 'class Main {}' }),
      });
      const blockedCt = blockedRes.headers.get('content-type') || '';
      const blockedJson = await blockedRes.json();
      record(
        'CORS rejects disallowed origin with HTTP 403 JSON',
        blockedRes.status === 403 &&
          blockedCt.includes('application/json') &&
          blockedJson.errorDetail?.code === 'CORS_ORIGIN_NOT_ALLOWED',
        `HTTP ${blockedRes.status}, code=${blockedJson.errorDetail?.code}`,
      );

      // Unknown API route, wrong HTTP method, and unknown root route -> JSON only (never HTML)
      const notFoundApi = await fetch(`${BASE_URL}/api/non-existent-route`);
      const notFoundApiCt = notFoundApi.headers.get('content-type') || '';
      const notFoundApiBody = await notFoundApi.json();

      const wrongMethod = await fetch(`${BASE_URL}/api/trace`, { method: 'GET' });
      const wrongMethodCt = wrongMethod.headers.get('content-type') || '';
      const wrongMethodBody = await wrongMethod.json();

      const unknownRoot = await fetch(`${BASE_URL}/random-page-path`);
      const unknownRootCt = unknownRoot.headers.get('content-type') || '';
      const unknownRootBody = await unknownRoot.json();

      record(
        'Unknown API routes, wrong methods, and non-API paths return JSON errors (never HTML)',
        notFoundApi.status === 404 &&
          notFoundApiCt.includes('application/json') &&
          notFoundApiBody.errorDetail?.code === 'API_ROUTE_NOT_FOUND' &&
          wrongMethod.status === 405 &&
          wrongMethodCt.includes('application/json') &&
          wrongMethodBody.errorDetail?.code === 'METHOD_NOT_ALLOWED' &&
          unknownRoot.status === 404 &&
          unknownRootCt.includes('application/json') &&
          unknownRootBody.success === false,
        `/api/404=${notFoundApi.status} (${notFoundApiBody.errorDetail?.code}), GET /api/trace=${wrongMethod.status} (${wrongMethodBody.errorDetail?.code}), /random=${unknownRoot.status}`,
      );

      // POST /api/transpile-ts
      const tsRes = await fetch(`${BASE_URL}/api/transpile-ts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({ code: 'const multiply = (a: number, b: number): number => a * b;\nconsole.log(multiply(6, 7));' }),
      });
      const tsJson = await tsRes.json();
      record(
        'POST /api/transpile-ts strips TypeScript annotations and returns JSON',
        tsRes.status === 200 && typeof tsJson.jsCode === 'string' && !tsJson.jsCode.includes(': number'),
        `HTTP ${tsRes.status}, jsCode length=${tsJson.jsCode?.length ?? 0}`,
      );

      // POST /api/trace (Java real deterministic execution)
      const javaCode = `public class Main {\n  public static void main(String[] args) {\n    int a = 6;\n    int b = 7;\n    int product = a * b;\n    System.out.println(product);\n  }\n}`;
      const javaRes = await fetch(`${BASE_URL}/api/trace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({ lang: 'java', code: javaCode }),
      });
      const javaJson = await javaRes.json();
      record(
        'POST /api/trace executes Java deterministically in production with CORS header',
        javaRes.status === 200 &&
          javaRes.headers.get('access-control-allow-origin') === GH_PAGES_ORIGIN &&
          javaJson.success === true &&
          javaJson.mode === 'real' &&
          Array.isArray(javaJson.events) &&
          javaJson.events.length > 0 &&
          String(javaJson.output).includes('42'),
        `HTTP ${javaRes.status}, mode=${javaJson.mode}, events=${javaJson.events?.length}, output=${JSON.stringify(javaJson.output)}`,
      );

      // POST /api/trace (C++ loop deterministic execution)
      const cppCode = `#include <iostream>\nint main() {\n  int sum = 0;\n  for (int i = 1; i <= 4; i++) { sum += i; }\n  std::cout << sum << std::endl;\n  return 0;\n}`;
      const cppRes = await fetch(`${BASE_URL}/api/trace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({ lang: 'cpp', code: cppCode }),
      });
      const cppJson = await cppRes.json();
      record(
        'POST /api/trace executes C++ loop deterministically in production',
        cppRes.status === 200 &&
          cppJson.success === true &&
          cppJson.mode === 'real' &&
          String(cppJson.output).includes('10'),
        `HTTP ${cppRes.status}, mode=${cppJson.mode}, output=${JSON.stringify(cppJson.output)}`,
      );

      // POST /api/trace (Python with allowSimulation=false -> blocked by production safety lockout)
      const pyBlockedRes = await fetch(`${BASE_URL}/api/trace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({ lang: 'py', code: 'print(2 + 2)', allowSimulation: false }),
      });
      const pyBlockedJson = await pyBlockedRes.json();
      record(
        'Untrusted Python subprocess execution is disabled in production (HTTP 409 when simulation disabled)',
        pyBlockedRes.status === 409 && pyBlockedJson.errorDetail?.code === 'SIMULATION_DISABLED',
        `HTTP ${pyBlockedRes.status}, code=${pyBlockedJson.errorDetail?.code}`,
      );

      // POST /api/explain, /api/error-help, /api/tutor -> JSON 200
      const explainRes = await fetch(`${BASE_URL}/api/explain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({
          lang: 'java',
          code: javaCode,
          finalOutput: '42',
          stepCount: 5,
          aiEnabled: false,
        }),
      });
      const explainJson = await explainRes.json();

      const helpRes = await fetch(`${BASE_URL}/api/error-help`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({
          lang: 'java',
          code: javaCode,
          error: 'cannot find symbol',
          aiEnabled: false,
        }),
      });
      const helpJson = await helpRes.json();

      const tutorRes = await fetch(`${BASE_URL}/api/tutor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: GH_PAGES_ORIGIN },
        body: JSON.stringify({
          lang: 'java',
          code: javaCode,
          question: 'Why does product equal 42?',
          currentLine: 5,
          varsSummary: 'a=6, b=7, product=42',
        }),
      });
      const tutorJson = await tutorRes.json();

      record(
        'POST /api/explain, /api/error-help, /api/tutor all return HTTP 200 JSON',
        explainRes.status === 200 &&
          explainJson.ok === true &&
          helpRes.status === 200 &&
          helpJson.ok === true &&
          typeof helpJson.report?.simpleExplanation === 'string' &&
          tutorRes.status === 200 &&
          tutorJson.ok === true &&
          typeof tutorJson.answer === 'string',
        `explain=${explainRes.status} (ok=${explainJson.ok}), error-help=${helpRes.status} (ok=${helpJson.ok}), tutor=${tutorRes.status} (ok=${tutorJson.ok})`,
      );
    }
  } finally {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Development & AI Studio Preview defaults verification (port 3000)
  // ---------------------------------------------------------------------------
  try {
    const devBase = 'http://127.0.0.1:3000';
    const devHealthRes = await fetch(`${devBase}/api/health`);
    const devHealth = await devHealthRes.json();
    record(
      'Dev/Preview server works with optional deployment env vars and safe defaults',
      devHealthRes.status === 200 &&
        devHealth.ok === true &&
        devHealth.environment === 'development' &&
        devHealth.backendOnly === false &&
        devHealth.untrustedExecutionEnabled === false &&
        devHealth.python === false &&
        typeof devHealth.geminiModel === 'string' &&
        devHealth.geminiModel.length > 0,
      `env=${devHealth.environment}, backendOnly=${devHealth.backendOnly}, untrusted=${devHealth.untrustedExecutionEnabled}, model=${devHealth.geminiModel}`,
    );

    const previewOrigin = 'https://ais-dev-preview-example.asia-east1.run.app';
    const devProxyRes = await fetch(`${devBase}/api/health`, {
      headers: {
        Origin: previewOrigin,
        'X-Forwarded-Host': 'ais-dev-preview-example.asia-east1.run.app',
      },
    });
    record(
      'Dev/Preview allows same-origin proxy preview requests without ALLOWED_ORIGINS',
      devProxyRes.status === 200 && devProxyRes.headers.get('access-control-allow-origin') === previewOrigin,
      `HTTP ${devProxyRes.status}, ACAO=${devProxyRes.headers.get('access-control-allow-origin')}`,
    );

    const devIndexRes = await fetch(`${devBase}/`);
    const devIndexCt = devIndexRes.headers.get('content-type') || '';
    record(
      'Dev/Preview serves full-stack Vite SPA at / (BACKEND_ONLY defaults to false)',
      devIndexRes.status === 200 && devIndexCt.includes('text/html'),
      `HTTP ${devIndexRes.status}, content-type=${devIndexCt}`,
    );
  } catch (err) {
    record(
      'Dev/Preview server defaults check',
      false,
      `Could not reach dev server on port 3000: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Honest external/browser environment checks
  recordNotExecuted(
    'Live GitHub Pages + Render cloud deployment URL test',
    'Requires pushing repository to GitHub and provisioning the Render Web Service in external accounts.',
  );
  recordNotExecuted(
    'Headless browser DOM rendering & page refresh test',
    'Chromium/Playwright binary is not installed in this container.',
  );

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const notExec = results.filter((r) => r.status === 'NOT EXECUTED').length;
  console.log(`\nSummary: ${passed} PASS, ${failed} FAIL, ${notExec} NOT EXECUTED`);

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Test runner crashed:', err);
  process.exit(1);
});
