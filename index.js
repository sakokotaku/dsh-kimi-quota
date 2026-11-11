/**
 * Kimi Code quota host plugin.
 *
 * Serves the user's Kimi Code subscription usage (5-hour rolling window and
 * weekly window) to the Web GUI status bar over a same-origin GET route.
 *
 * Route: GET /kimi-quota/status[?force=1]
 *  200 { ok: true, windows: [{ id, label, usedPercent, resetsAt }], fetchedAt }
 *  200 { ok: false, error }        (kept 200 so the client never throws)
 *
 * The API key is resolved from config.apiKeyEnv (default KIMI_CODING_API_KEY):
 * process.env first, then ~/.dsh/.credentials.yaml. It is never returned.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { fetchQuota } from './quota-api.mjs'

const ROUTE = '/kimi-quota/status'
const DEFAULT_BASE_URL = 'https://api.kimi.com/coding/v1'

function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

/** Resolve an api-key style credential: env var, then the credentials file. */
function resolveKey(envName) {
  const fromEnv = process.env[envName]
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  try {
    const raw = readFileSync(join(dshHome(), '.credentials.yaml'), 'utf8')
    const escaped = envName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = raw.match(new RegExp(`^\\s*${escaped}:\\s*(\\S+)\\s*$`, 'm'))
    if (!match) return null
    const value = match[1].replace(/^['"]|['"]$/g, '').trim()
    return value === '' ? null : value
  } catch {
    return null
  }
}

function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body), 'utf8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
  })
  res.end(data)
}

export const name = '@local/kimi-quota'

export function apply(ctx, config = {}) {
  const apiKeyEnv = typeof config.apiKeyEnv === 'string' && config.apiKeyEnv
    ? config.apiKeyEnv
    : 'KIMI_CODING_API_KEY'
  const baseUrl = typeof config.baseUrl === 'string' && config.baseUrl ? config.baseUrl : DEFAULT_BASE_URL
  const cacheTtlMs = Number.isFinite(config.cacheTtlMs) ? Math.max(5_000, config.cacheTtlMs) : 30_000
  const timeoutMs = Number.isFinite(config.timeoutMs) ? Math.max(1_000, config.timeoutMs) : 8_000

  let cached = null // { payload, at }
  let inflight = null

  // DeepSeek Platform account balance (the provider this profile uses for DeepSeek models).
  // The account service owns login/credential/request-header handling; we only read its
  // sanitized balance projection (CNY/USD wallet strings, no tokens).
  let accountSvc = null
  ctx.inject(['deepseekAccount'], (accountCtx) => {
    accountSvc = accountCtx.deepseekAccount
    return () => {
      accountSvc = null
    }
  })

  // Same gate the shipped web GUI applies to its own fallback routes: reject requests that
  // do not carry the browser login cookie (or an untrusted Host/Origin). A plugin route is
  // registered directly in the exact route table, which bypasses that fallback check.
  // Fails open when the service is unavailable so an older profile still renders the pill.
  let connectionSvc = null
  ctx.inject(['connection'], (connectionCtx) => {
    connectionSvc = connectionCtx.connection
    return () => {
      connectionSvc = null
    }
  })

  function reject(req, res) {
    let rejection
    if (connectionSvc !== null && typeof connectionSvc.requestRejection === 'function') {
      try {
        rejection = connectionSvc.requestRejection(req)
      } catch {
        rejection = 403
      }
    }
    if (rejection === undefined) return false
    res.writeHead(rejection, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(rejection === 401 ? 'dsh web authentication required; reopen the URL printed by dsh web.\n' : 'forbidden\n')
    return true
  }

  async function readDeepseekBalance() {
    if (accountSvc === null || typeof accountSvc.getBalance !== 'function') {
      return { ok: false, error: 'account-unavailable' }
    }
    const client = {
      version: typeof config.clientVersion === 'string' && config.clientVersion ? config.clientVersion : '1.0.0',
      locale: typeof config.locale === 'string' && config.locale ? config.locale : 'zh_CN',
      timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
    }
    try {
      const result = await accountSvc.getBalance(client)
      if (result === null || result === undefined) return { ok: false, error: 'signed-out' }
      if (result.status !== 'ready') return { ok: false, error: 'query-failed' }
      const wallets = Array.isArray(result.value) ? result.value : []
      const bonusWallets = Array.isArray(result.bonusWallets) ? result.bonusWallets : []
      const wallet = wallets[0] ?? null
      const bonus = bonusWallets.find((w) => wallet === null || w.currency === wallet.currency) ?? null
      return {
        ok: true,
        currency: wallet === null ? null : wallet.currency,
        balance: wallet === null ? null : wallet.balance,
        bonus: bonus === null ? null : bonus.balance,
        wallets,
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async function load() {
    const deepseek = await readDeepseekBalance()
    const fetchedAt = new Date().toISOString()
    const key = resolveKey(apiKeyEnv)
    if (!key) {
      return { ok: false, error: `missing-key:${apiKeyEnv}`, windows: [], deepseek, fetchedAt }
    }
    try {
      const result = await fetchQuota({ apiKey: key, baseUrl, timeoutMs })
      return { ok: true, windows: result.windows, deepseek, fetchedAt: result.fetchedAt ?? fetchedAt }
    } catch (error) {
      // A Kimi failure must not hide the DeepSeek balance: report both halves.
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        windows: [],
        deepseek,
        fetchedAt,
      }
    }
  }

  async function status(force) {
    const fresh = cached !== null && Date.now() - cached.at < cacheTtlMs
    if (fresh && !force) return cached.payload
    if (inflight !== null) return inflight
    inflight = load()
      .then((payload) => {
        cached = { payload, at: Date.now() }
        return payload
      })
      .catch((error) => {
        const payload = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          windows: [],
          fetchedAt: new Date().toISOString(),
        }
        // Cache failures briefly so a broken key does not hammer the API.
        cached = { payload, at: Date.now() - cacheTtlMs + 10_000 }
        return payload
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  }

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () => webCtx.webServer.register({
        kind: 'exact',
        path: ROUTE,
        async handler(req, res) {
          if (req.method !== 'GET') {
            res.writeHead(405, { Allow: 'GET' })
            res.end()
            return
          }
          if (reject(req, res)) return
          let force = false
          try {
            force = new URL(req.url, 'http://127.0.0.1').searchParams.get('force') === '1'
          } catch {
            force = false
          }
          const payload = await status(force)
          sendJson(res, 200, payload)
        },
      }),
      'kimi-quota: status route',
    )
  })
}
