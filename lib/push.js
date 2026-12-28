import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dateKey, doneDays } from './plan.js'
import { DATA, load, writeJson } from './state.js'

const FILE = join(DATA, 'push.json')
const NUDGE = '20:30', LAST_WITH_NUDGE = '19:30'
const WINDOW_MIN = 10
const MAX_PHONES = 50
// The app has no login, so only real push services may be called; anything else would let strangers aim requests from the server.
const SERVICES = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/

function read() {
  try { return JSON.parse(readFileSync(FILE, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw e }
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const fresh = { key: privateKey.export({ format: 'jwk' }), phones: [], sent: [] }
  writeJson(FILE, fresh)
  return fresh
}

const publicKey = ({ x, y }) => Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('base64url')
export const pushKey = () => publicKey(read().key)

const encode = o => Buffer.from(JSON.stringify(o)).toString('base64url')
export function vapid(key, endpoint, now = Date.now()) {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://github.com/BlackPhoenixSlo/calisthenics' }
  const text = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode(claims)}`
  const signature = sign('sha256', Buffer.from(text), { key: createPrivateKey({ key, format: 'jwk' }), dsaEncoding: 'ieee-p1363' })
  return `vapid t=${text}.${signature.toString('base64url')}, k=${publicKey(key)}`
}

// Carries no text: the service worker fetches today's plan and writes the notification itself.
const send = (key, endpoint) => fetch(endpoint, {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
  headers: { authorization: vapid(key, endpoint), ttl: '3600', urgency: 'high' },
}).then(r => r.status, () => 0)

export async function setPhone({ endpoint, on }) {
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) throw new Error('Bad push address')
  const { protocol, hostname, port } = new URL(endpoint)
  if (protocol !== 'https:' || port || !SERVICES.test(hostname)) throw new Error('This browser uses a push service the app does not know')
  if (on) {
    // The first push doubles as proof that this phone can be reached.
    const status = await send(read().key, endpoint)
    if (status < 200 || status > 299) throw new Error(`Could not reach this phone (${status || 'no answer'}). Try again.`)
  }
  const push = read()
  push.phones = push.phones.filter(p => p !== endpoint)
  if (on) {
    if (push.phones.length >= MAX_PHONES) throw new Error('Too many phones have reminders on')
    push.phones.push(endpoint)
  }
  writeJson(FILE, push)
}

export function due({ settings: { remind }, log }, sent, now) {
  const today = dateKey(now)
  if (!remind || doneDays(log).has(today)) return null
  const minutes = now.getHours() * 60 + now.getMinutes()
  for (const time of remind < LAST_WITH_NUDGE ? [remind, NUDGE] : [remind]) {
    const [h, m] = time.split(':').map(Number)
    const late = minutes - h * 60 - m
    const id = `${today} ${time}`
    if (late >= 0 && late < WINDOW_MIN && !sent.includes(id)) return id
  }
  return null
}

export async function remind(now = new Date()) {
  const push = read()
  const id = push.phones.length && due(load(), push.sent, now)
  if (!id) return
  push.sent = [...push.sent, id].slice(-10)
  writeJson(FILE, push)
  const status = await Promise.all(push.phones.map(p => send(push.key, p)))
  console.log(`reminder ${id}: ${status.join(' ')}`)
  const gone = push.phones.filter((_, i) => [404, 410].includes(status[i]))
  if (gone.length) { const latest = read(); writeJson(FILE, { ...latest, phones: latest.phones.filter(p => !gone.includes(p)) }) }
}
