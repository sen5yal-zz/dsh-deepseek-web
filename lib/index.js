/**
 * dsh-deepseek-web — host half.
 *
 * Opens chat.deepseek.com in a standalone Chrome/Edge app window with a
 * dedicated persistent profile. The client half adds the sidebar entry and
 * calls these routes:
 *
 *   POST /api/dsh-deepseek-web/open   → launch/focus the browser window
 *   GET  /api/dsh-deepseek-web/diag   → read the client's last diagnostic state
 *   POST /api/dsh-deepseek-web/diag   ← client reports where it got to
 *
 * The plugin does not touch DeepSeek credentials: the login happens inside the
 * user's normal Chrome/Edge window, and the profile directory is what keeps it.
 */

import { existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'

/** Host services this plugin uses. */
export const inject = ['webServer']

/** Route prefix; the client uses the same path it receives from here. */
const ROUTE = '/api/dsh-deepseek-web'

/** Target of the standalone window. */
const URL_DEEPSEEK = 'https://chat.deepseek.com/'

/** Larger diagnostic payloads are refused. */
const MAX_BODY_BYTES = 64 * 1024

/** Read one JSON request body with a hard size cap. */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('diagnostic payload too large')
    chunks.push(chunk)
  }
  if (size === 0) return undefined
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** Reply with JSON; `cache-control: no-store` keeps the snapshot out of caches. */
function writeJson(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

/** Chrome and Edge install locations on Windows. */
function browserCandidates() {
  const pf = process.env.ProgramFiles
  const pf86 = process.env['ProgramFiles(x86)']
  const la = process.env.LOCALAPPDATA
  return [
    ...(pf ? [join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe')] : []),
    ...(pf86 ? [join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe')] : []),
    ...(la ? [join(la, 'Google', 'Chrome', 'Application', 'chrome.exe')] : []),
    ...(pf86 ? [join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe')] : []),
    ...(pf ? [join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe')] : []),
    ...(la ? [join(la, 'Microsoft', 'Edge', 'Application', 'msedge.exe')] : []),
  ]
}

/** First installed Chromium browser, Chrome before Edge. */
function findBrowser() {
  for (const exe of browserCandidates()) {
    try {
      if (existsSync(exe)) return exe
    } catch {
      // 忽略
    }
  }
  return undefined
}

/**
 * Open DeepSeek in a standalone Chromium app window with a dedicated profile.
 * The profile keeps cookies/localStorage on disk, so the login survives restarts.
 * @param home - DSH home directory.
 * @returns outcome for the client.
 */
function openWindow(home) {
  if (home === undefined) return { ok: false, detail: 'profile home is unavailable' }
  const exe = findBrowser()
  if (exe === undefined) {
    return { ok: false, detail: '没有找到 Google Chrome 或 Microsoft Edge。请安装其中之一后重试。' }
  }
  const profile = join(home, 'dsh-deepseek-web', 'browser-profile')
  try {
    mkdirSync(profile, { recursive: true })
  } catch (error) {
    return { ok: false, detail: '无法创建浏览器用户数据目录: ' + String(error?.message ?? error) }
  }
  const args = [
    `--app=${URL_DEEPSEEK}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble',
    '--noerrdialogs',
    '--disable-features=Translate,msEdgeDefaultBrowserPrompt,msImplicitSignin',
    '--window-size=1100,760',
  ]
  const kind = exe.includes('msedge') ? 'edge' : 'chrome'
  try {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false })
    child.unref()
    return {
      ok: true,
      detail: `已用 ${kind === 'edge' ? 'Edge' : 'Chrome'} 打开 DeepSeek 独立窗口`,
      browser: kind,
      profile,
    }
  } catch (error) {
    return { ok: false, detail: '启动失败: ' + String(error?.message ?? error) }
  }
}

/**
 * Host plugin body: register the open and diagnostic routes.
 * @param ctx - the host context.
 */
export function apply(ctx) {
  const home = ctx.get('profileContext')?.home
  const profileName = ctx.get('profileContext')?.name
  /** Last diagnostic payload published by the client half (in memory, not persisted). */
  let lastDiag

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE,
        handler: async (req, res) => {
          const pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname
          if (pathname === `${ROUTE}/diag`) {
            // Loopback diagnostics: lets the client half publish where it got to,
            // and lets a developer read it without opening devtools.
            if (req.method === 'POST') {
              let body
              try {
                body = await readJsonBody(req)
              } catch (error) {
                writeJson(res, 400, { ok: false, error: String(error?.message ?? error) })
                return
              }
              lastDiag = { at: new Date().toISOString(), data: body ?? null }
              writeJson(res, 200, { ok: true })
              return
            }
            writeJson(res, 200, { ok: true, diag: lastDiag ?? null })
            return
          }
          if (pathname === `${ROUTE}/open`) {
            if (req.method !== 'POST') {
              writeJson(res, 405, { ok: false, error: 'method not allowed' })
              return
            }
            // The body is unused; drain it so the keep-alive connection stays clean.
            if (typeof req.resume === 'function') req.resume()
            // The Web profile is served to browsers; spawning a local browser
            // window on the host is not what a web-served UI should do.
            if (profileName === 'web') {
              writeJson(res, 400, { ok: false, detail: '此插件仅支持 DSH 桌面版。' })
              return
            }
            const result = openWindow(home)
            writeJson(res, result.ok ? 200 : 500, result)
            return
          }
          writeJson(res, 404, { ok: false, error: 'not found' })
        },
      }),
    'dsh-deepseek-web: routes',
  )
}