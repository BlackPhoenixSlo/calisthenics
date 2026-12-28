import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ask } from './lib/coach.js'
import { pushKey, remind, setPhone } from './lib/push.js'
import { changeSettings, logSession, overview } from './lib/state.js'

export const PORT = Number(process.env.CALI_PORT ?? 8766)
const HOST = process.env.CALI_HOST ?? '127.0.0.1'
const HOSTS = ['localhost', '127.0.0.1', ...(process.env.CALI_HOSTS ?? '').split(',').filter(Boolean)]
const coach = HOST === '127.0.0.1' || !!process.env.CLAUDE_CODE_OAUTH_TOKEN
// The online app has no login (owner decision), so strangers can reach the coach: bound what they can spend.
const COACH_PER_DAY = Number(process.env.CALI_COACH_PER_DAY ?? 40)
let asked = { day: '', n: 0 }, asking = false
async function askCoach(message) {
  if (!coach) throw new Error('The coach is not connected on this server.')
  const day = new Date().toDateString()
  if (asked.day !== day) asked = { day, n: 0 }
  if (asked.n >= COACH_PER_DAY) throw new Error('The coach has reached its limit for today. Try again tomorrow.')
  if (asking) throw new Error('The coach is still answering. Try again in a moment.')
  asked.n++
  asking = true
  try { return await ask(message) } finally { asking = false }
}
const view = () => ({ ...overview(), coach, pushKey: pushKey() })
const ROOT = dirname(fileURLToPath(import.meta.url)), PUBLIC = join(ROOT, 'public')
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
}
const FILES = new Map(readdirSync(PUBLIC, { recursive: true }).filter(f => TYPES[extname(f)]).map(f => ['/' + f, join(PUBLIC, f)]))
// The phone builds its own plan when it has no signal, from the same code.
for (const f of ['/lib/plan.js', '/lib/exercises.js']) FILES.set(f, join(ROOT, f))
const cached = [...FILES.keys()].filter(f => f !== '/sw.js').sort()
const version = createHash('sha256')
for (const f of FILES.values()) version.update(readFileSync(f))
const WORKER = readFileSync(join(PUBLIC, 'sw.js'), 'utf8').replace('__VERSION__', version.digest('hex').slice(0, 16)).replace('__FILES__', JSON.stringify(cached))
// Big files that rarely change; everything else is revalidated on each load.
const CACHED = /^\/(vendor|thumbs|voice|music|fonts)\/|\.glb$/
const POSTS = {
  '/api/settings': b => { changeSettings(b); return view() },
  '/api/done': b => { logSession(b); return view() },
  '/api/push': async b => { await setPhone(b); return {} },
  '/api/coach': async b => ({ ...(await askCoach(b.message)), overview: view() }),
}

async function body(req) {
  let raw = ''
  for await (const c of req) { raw += c; if (raw.length > 10_000) throw new Error('Request too large') }
  const b = JSON.parse(raw)
  if (!b || typeof b !== 'object') throw new Error('Expected a JSON object')
  return b
}

const server = createServer(async (req, res) => {
  const send = (code, data) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data))
  // Host check stops DNS rebinding; the JSON content type forces a CORS preflight we never approve.
  const host = (req.headers.host ?? '').replace(/:\d+$/, '')
  if (!HOSTS.includes(host) && !host.endsWith('.ts.net')) return send(403, { error: 'Unknown host' })
  let path = req.url.split('?')[0]
  if (path === '/') path = '/index.html'
  try {
    if (req.method === 'GET' && FILES.has(path)) {
      const data = path === '/sw.js' ? WORKER : await readFile(FILES.get(path))
      return res.writeHead(200, { 'content-type': TYPES[extname(path)], 'cache-control': CACHED.test(path) ? 'max-age=86400' : 'no-cache' }).end(data)
    }
    if (req.method === 'GET' && path === '/api/today') return send(200, view())
    if (req.method === 'POST' && Object.hasOwn(POSTS, path)) {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'Send JSON' })
      return send(200, await POSTS[path](await body(req)))
    }
    send(404, { error: 'Not found' })
  } catch (e) { send(e.code ? 500 : 400, { error: e.message }) }
})
server.listen(PORT, HOST, () => console.log(`http://localhost:${PORT}`))
setInterval(() => remind().catch(e => console.error('reminder failed:', e.message)), 20_000)
