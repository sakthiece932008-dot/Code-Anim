/**
 * Centralized frontend API URL resolver for local development, AI Studio Preview, and GitHub Pages production.
 *
 * - Development / AI Studio Preview: `VITE_API_BASE_URL` is omitted (empty), so `/api/*` requests
 *   use the same-origin Express + Vite dev server.
 * - GitHub Pages Production: `VITE_API_BASE_URL` is set to the Render backend URL
 *   (e.g. `https://code-anim-api.onrender.com`), routing all `/api/*` requests directly to the
 *   Express backend instead of GitHub Pages static hosting.
 */

function getImportMetaEnv(): Record<string, string | boolean | undefined> | undefined {
  try {
    return (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> }).env;
  } catch {
    return undefined;
  }
}

export function isDevelopmentEnvironment(): boolean {
  const env = getImportMetaEnv();
  return env?.DEV === true || env?.PROD !== true;
}

export function isProductionEnvironment(): boolean {
  const env = getImportMetaEnv();
  return env?.PROD === true;
}

function readEnvApiBaseUrl(): string {
  try {
    const env = getImportMetaEnv();
    // In development / Google AI Studio Preview, default to empty string (same-origin /api/*)
    // so no production Render URL is ever required before deployment.
    if (env?.DEV === true) {
      return '';
    }

    const raw = typeof env?.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL.trim() : '';
    if (!raw || raw.includes('<') || raw.includes('>')) return '';

    const normalized = raw.replace(/\/+$/, '');

    // Validate URL and never allow localhost / loopback URLs inside a production bundle
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return '';
      }
      if (
        env?.PROD === true &&
        (parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          parsed.hostname === '0.0.0.0' ||
          parsed.hostname === '[::1]')
      ) {
        return '';
      }
    } catch {
      return '';
    }

    return normalized;
  } catch {
    return '';
  }
}

export function getApiBaseUrl(): string {
  return readEnvApiBaseUrl();
}

export function isApiBaseUrlConfigured(): boolean {
  return getApiBaseUrl().length > 0;
}

/**
 * Builds the full URL for a backend API route such as `/api/trace` or `/api/health`.
 */
export function buildApiUrl(routePath: string): string {
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const base = getApiBaseUrl();
  if (!base) {
    return cleanPath;
  }
  // Avoid double `/api/api/...` if VITE_API_BASE_URL was configured ending in `/api`
  if (base.endsWith('/api') && cleanPath.startsWith('/api/')) {
    return `${base}${cleanPath.slice(4)}`;
  }
  return `${base}${cleanPath}`;
}
