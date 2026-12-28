import assert from 'node:assert/strict'
import { createPublicKey, verify } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EXERCISES } from '../lib/exercises.js'
import { DEFAULTS, applySettings, overview, record } from '../lib/plan.js'

process.env.CALI_DATA = mkdtempSync(join(tmpdir(), 'cali-'))
const { due, pushKey, setPhone, vapid } = await import('../lib/push.js')
const { changeSettings, load, logSession } = await import('../lib/state.js')

const at = (h, m, day = 28) => new Date(2026, 11, day, h, m)
const state = (remind, log = []) => ({ settings: { ...DEFAULTS, remind }, log })

test('reminds once at the chosen time, once more in the evening, and never after training', () => {
  assert.equal(due(state('18:00'), [], at(17, 59)), null)
  assert.equal(due(state('18:00'), [], at(18, 0)), '2026-12-28 18:00')
  assert.equal(due(state('18:00'), ['2026-12-28 18:00'], at(18, 1)), null)
  assert.equal(due(state('18:00'), [], at(18, 10)), null)
  assert.equal(due(state('18:00'), ['2026-12-28 18:00'], at(20, 30)), '2026-12-28 20:30')
  assert.equal(due(state('20:00'), [], at(20, 30)), null)
  assert.equal(due(state(null), [], at(20, 30)), null)
  assert.equal(due(state('18:00', [{ date: '2026-12-28' }]), [], at(18, 0)), null)
  assert.equal(due(state('18:00', [{ date: '2026-12-28', seconds: 0 }]), [], at(18, 0)), '2026-12-28 18:00')
  assert.equal(due(state('18:00', [{ date: '2026-12-27' }]), [], at(18, 0)), '2026-12-28 18:00')
})

test('reminder time is validated', () => {
  assert.equal(applySettings(DEFAULTS, { remind: '07:30' }).remind, '07:30')
  assert.equal(applySettings(DEFAULTS, { remind: 'off' }).remind, null)
  for (const remind of ['24:00', '7:30', '', 5]) assert.throws(() => applySettings(DEFAULTS, { remind }))
})

test('a session done offline lands on its own day, once, and counts for the streak', () => {
  const s = { id: 'abcdefgh-1', date: '2026-12-27', rating: 'right', seconds: 600 }
  let st = record(state('18:00', [{ date: '2026-12-28', seconds: 60 }]), s, at(9, 0))
  assert.equal(st.log[0].name, 'Mobility')
  assert.equal(overview(st, at(9, 0)).streak, 2)
  assert.equal(record(st, s, at(9, 0)).log.length, 2)
  for (const bad of [{ date: '2026-11-01' }, { date: '2027-01-05' }, { date: 'x' }, { id: 'a b' }, { rating: 'x' }]) assert.throws(() => record(st, { ...s, id: 'abcdefgh-2', ...bad }, at(9, 0)))
})

test('push tokens are signed with the key phones are given, and only push services are called', async () => {
  const raw = Buffer.from(pushKey(), 'base64url')
  assert.equal(raw.length, 65)
  const { key } = JSON.parse(readFileSync(join(process.env.CALI_DATA, 'push.json')))
  const [, token] = /t=([^,]+)/.exec(vapid(key, 'https://web.push.apple.com/abc'))
  const [head, claims, signature] = token.split('.')
  const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: key.x, y: key.y }, format: 'jwk' })
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://web.push.apple.com')
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/', 'https://fcm.googleapis.com.evil.example/', 'https://fcm.googleapis.com:8443/', 'nope', 7])
    await assert.rejects(setPhone({ endpoint, on: true }))
})

test('keeps a copy of the state from before the first change of the day', () => {
  changeSettings({ minutes: 10 })
  logSession({ rating: 'right', seconds: 5 })
  logSession({ rating: 'right', seconds: 5 })
  const dir = join(process.env.CALI_DATA, 'backups')
  assert.equal(readdirSync(dir).length, 1)
  assert.equal(JSON.parse(readFileSync(join(dir, readdirSync(dir)[0]))).log.length, 0)
  assert.equal(load().log.length, 2)
})

test('every exercise has its recorded lines', () => {
  for (const id of Object.keys(EXERCISES)) for (const kind of ['name', 'cue']) assert.ok(existsSync(new URL(`../public/voice/${kind}-${id}.mp3`, import.meta.url)), `${kind}-${id}`)
})
