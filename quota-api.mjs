/**
 * Kimi Code (Kimi for Coding subscription) quota client.
 *
 * Fetches the live subscription quota windows from the Kimi Code API:
 *   GET https://api.kimi.com/coding/v1/usages
 *   Authorization: Bearer <KIMI_CODING_API_KEY>
 *   Accept: application/json
 *
 * The same endpoint and parsing rules are used by the official Kimi Code
 * Desktop app (v1.3.3, F:\kimi code\resources\app.asar -> /out/screenshot-DedB73AF.cjs,
 * base URL at offset 152258, URL builder `fie()` at 152400, fetcher `Die()` at 154739).
 *
 * Response (live sample, 2026-11-11):
 * {
 *   "usages": {
 *     "limit_5h": { "used_ratio": 1,      "reset_time": "2026-11-11T03:27:23Z" },
 *     "limit_7d": { "used_ratio": 0.2201, "reset_time": "2026-11-17T08:27:24Z" }
 *   },
 *   "usage":  { "limit": "100", "used": "22", "remaining": "78", "resetTime": "..." },
 *   "limits": [ { "window": { "duration": 300, "timeUnit": "TIME_UNIT_MINUTE" },
 *                 "detail": { "limit": "100", "used": "100", "resetTime": "..." } } ],
 *   "booster_wallet": { ... }
 * }
 *
 * `used_ratio` is a fraction in [0, 1]; the app renders `Math.round(clamp01(ratio) * 100)`
 * as "N% used". 5-hour window = `limit_5h`, weekly window = `limit_7d`.
 * `reset_time` is an RFC3339 UTC instant; the app shows a countdown ("resets in 4h 30m").
 *
 * The API key can be an API key (`sk-...`) or an OAuth access token; both are sent
 * as a Bearer token by the desktop app.
 *
 * @module quota-api
 */

/** Default Kimi Code API base URL (same default as the desktop app). */
export const DEFAULT_BASE_URL = 'https://api.kimi.com/coding/v1';

/** Data area path used by docs for reference only; this module never reads it. */
const WINDOW_DEFS = Object.freeze([
  Object.freeze({ id: 'fiveh', label: '5h limit', wireKeys: ['limit_5h'], minutes: 300 }),
  Object.freeze({ id: 'week', label: 'Weekly limit', wireKeys: ['limit_7d'], minutes: 7 * 24 * 60 }),
]);

/** Clamp a ratio-like number into [0, 1]. */
function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

/**
 * Coerce an API value (number or numeric string, as the API may send strings)
 * into a finite number. Returns undefined when not numeric.
 * @param {unknown} value
 * @returns {number | undefined}
 */
function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * Parse a reset timestamp into epoch milliseconds.
 * `usages.*.reset_time` is RFC3339 UTC (e.g. "2026-11-11T03:27:23Z");
 * the legacy `usage.resetTime` variant carries microseconds.
 * @param {unknown} value
 * @returns {number | undefined}
 */
function toEpochMs(value) {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
}

/**
 * Build one public window object from a raw API entry.
 * @param {{ used_ratio?: unknown, usedRatio?: unknown, reset_time?: unknown,
 *           resetAt?: unknown, resetTime?: unknown, limit?: unknown, used?: unknown }} entry
 * @param {{ id: string, label: string }} def
 * @param {number} nowMs
 * @returns {{ id: string, label: string, usedPercent: number, usedRatio: number,
 *             resetsAt?: string, resetsInMs?: number } | null}
 */
function normalizeWindow(entry, def, nowMs) {
  if (!entry || typeof entry !== 'object') return null;

  let ratio = toNumber(entry.used_ratio);
  if (ratio === undefined) ratio = toNumber(entry.usedRatio);
  if (ratio === undefined) {
    // Defensive fallback for the generic `limits[].detail` shape: used/limit.
    const used = toNumber(entry.used);
    const limit = toNumber(entry.limit);
    if (used !== undefined && limit !== undefined && limit > 0) ratio = used / limit;
  }
  if (ratio === undefined || ratio < 0) return null;

  const resetMs =
    toEpochMs(entry.reset_time) ?? toEpochMs(entry.resetTime) ?? toEpochMs(entry.resetAt);

  /** @type {{ id: string, label: string, usedPercent: number, usedRatio: number,
   *           resetsAt?: string, resetsInMs?: number }} */
  const out = {
    id: def.id,
    label: def.label,
    // Mirrors the desktop app: clamp then round to an integer percentage.
    usedPercent: Math.round(clamp01(ratio) * 100),
    // Raw ratio, NOT clamped, for callers that want exact values.
    usedRatio: ratio,
  };
  if (resetMs !== undefined) {
    out.resetsAt = new Date(resetMs).toISOString();
    out.resetsInMs = Math.max(0, resetMs - nowMs);
  }
  return out;
}

/** Convert a `limits[].window` object into minutes. */
function windowMinutes(window) {
  if (!window || typeof window !== 'object') return undefined;
  const duration = toNumber(window.duration);
  if (duration === undefined) return undefined;
  const unit = String(window.timeUnit ?? 'TIME_UNIT_MINUTE').toUpperCase();
  if (unit.includes('SECOND')) return duration / 60;
  if (unit.includes('HOUR')) return duration * 60;
  if (unit.includes('DAY')) return duration * 24 * 60;
  return duration; // TIME_UNIT_MINUTE and unknown units default to minutes
}

/**
 * Fallback extraction from the generic `limits` array (used when `usages` is absent).
 * Only windows whose duration is unambiguous are mapped: 300 minutes -> 5h,
 * 10080 minutes -> 7d.
 * @param {unknown} limits
 * @param {number} nowMs
 */
function windowsFromLimits(limits, nowMs) {
  if (!Array.isArray(limits)) return [];
  const found = new Map();
  for (const item of limits) {
    if (!item || typeof item !== 'object') continue;
    const minutes = windowMinutes(item.window);
    if (minutes === undefined) continue;
    const def = WINDOW_DEFS.find((d) => Math.abs(d.minutes - minutes) < 1);
    if (!def || found.has(def.id)) continue;
    const normalized = normalizeWindow(item.detail ?? {}, def, nowMs);
    if (normalized) found.set(def.id, normalized);
  }
  return [...found.values()];
}

/** Extract a human-useful message from a Kimi error body. */
function describeErrorBody(text) {
  if (!text) return '';
  try {
    const json = JSON.parse(text);
    const message = json?.error?.message ?? json?.message ?? json?.error;
    const type = json?.error?.type ?? json?.type;
    if (typeof message === 'string') {
      return type && typeof type === 'string' ? ` (${type}): ${message}` : `: ${message}`;
    }
  } catch {
    /* not JSON - fall through */
  }
  const compact = text.replace(/\s+/g, ' ').trim();
  return compact ? `: ${compact.slice(0, 300)}` : '';
}

/**
 * Fetch live Kimi Code subscription quota windows.
 *
 * Pure function: performs one HTTP GET, never reads files, never writes, never prints.
 *
 * @param {Object} options
 * @param {string} options.apiKey - Kimi Code API key or OAuth bearer token.
 * @param {string} [options.baseUrl='https://api.kimi.com/coding/v1'] - API base URL.
 * @param {number} [options.timeoutMs=8000] - Abort timeout in milliseconds.
 * @returns {Promise<{
 *   windows: Array<{
 *     id: 'fiveh' | 'week',
 *     label: string,
 *     usedPercent: number,
 *     usedRatio: number,
 *     resetsAt?: string,
 *     resetsInMs?: number,
 *   }>,
 *   fetchedAt: string,
 *   raw: unknown,
 * }>}
 *
 * @throws {Error & { code?: string, status?: number, type?: string, url?: string }} on
 *   missing apiKey, timeout, network error, non-2xx HTTP status, invalid JSON, or a
 *   malformed response with neither `usages` nor `limits`.
 */
export async function fetchQuota({ apiKey, baseUrl = DEFAULT_BASE_URL, timeoutMs = 8000 } = {}) {
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    throw Object.assign(new Error('fetchQuota: apiKey is required'), { code: 'NO_API_KEY' });
  }
  if (typeof baseUrl !== 'string' || baseUrl.trim() === '') {
    throw Object.assign(new Error('fetchQuota: baseUrl must be a non-empty string'), {
      code: 'BAD_BASE_URL',
    });
  }
  const timeout = Number(timeoutMs);
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw Object.assign(new Error('fetchQuota: timeoutMs must be a positive number'), {
      code: 'BAD_TIMEOUT',
    });
  }

  const url = `${baseUrl.replace(/\/+$/, '')}/usages`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw Object.assign(new Error(`fetchQuota: request timed out after ${timeout}ms (${url})`), {
        code: 'TIMEOUT',
        url,
      });
    }
    throw Object.assign(
      new Error(`fetchQuota: network error requesting ${url}: ${err instanceof Error ? err.message : String(err)}`),
      { code: 'NETWORK', url },
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let text = '';
    try {
      text = await response.text();
    } catch {
      /* ignore body read failures */
    }
    let type;
    try {
      type = JSON.parse(text)?.error?.type;
    } catch {
      /* not JSON */
    }
    throw Object.assign(
      new Error(`fetchQuota: HTTP ${response.status} from ${url}${describeErrorBody(text)}`),
      { code: 'HTTP', status: response.status, type, url, body: text.slice(0, 2000) },
    );
  }

  let raw;
  try {
    raw = await response.json();
  } catch (err) {
    throw Object.assign(new Error(`fetchQuota: invalid JSON from ${url}: ${err instanceof Error ? err.message : String(err)}`), {
      code: 'INVALID_JSON',
      url,
    });
  }

  const nowMs = Date.now();
  const usages = raw && typeof raw === 'object' ? raw.usages : undefined;
  const hasUsagesObject = usages !== undefined;
  const hasLimitsArray = Array.isArray(raw?.limits);

  if (!hasUsagesObject && !hasLimitsArray) {
    throw Object.assign(
      new Error(`fetchQuota: response from ${url} contained neither "usages" nor "limits"`),
      { code: 'NO_WINDOWS', url, body: JSON.stringify(raw).slice(0, 2000) },
    );
  }

  /** @type {ReturnType<typeof normalizeWindow>[]} */
  const windows = [];
  if (usages && typeof usages === 'object') {
    for (const def of WINDOW_DEFS) {
      // `limit_5h` / `limit_7d` are the only wire keys the desktop app reads.
      const entry = usages[def.wireKeys[0]];
      const normalized = normalizeWindow(entry, def, nowMs);
      if (normalized) windows.push(normalized);
    }
  }
  if (windows.length === 0 && hasLimitsArray) {
    windows.push(...windowsFromLimits(raw.limits, nowMs));
  }

  return {
    windows,
    fetchedAt: new Date(nowMs).toISOString(),
    raw,
  };
}

export default fetchQuota;
