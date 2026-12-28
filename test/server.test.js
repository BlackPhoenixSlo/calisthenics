import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url))
const PORT = 8797
const run = env => spawn(process.execPath, [SERVER], { env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: '', CALI_PORT: PORT, CALI_DATA: mkdtempSync(join(tmpdir(), 'cali-')), ...env }, stdio: ['ignore', 'pipe', 'ignore'] })
const call = (path, { headers, body } = {}) => new Promise((resolve, reject) => {
  const r = request({ port: PORT, host: '127.0.0.1', path, method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers } }, res => {
    let raw = ''
    res.on('data', d => { raw += d }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw }))
  }).on('error', reject)
  r.end(body && JSON.stringify(body))
})

let p
before(async () => { p = run({ CALI_HOSTS: 'cali.example', CALI_COACH_PER_DAY: 0 }); await new Promise(r => p.stdout.once('data', r)) })
after(() => p.kill())

test('works without a login, but only for known hosts and JSON posts', async () => {
  assert.equal((await call('/api/today', { headers: { host: 'cali.example' } })).status, 200)
  assert.equal((await call('/api/settings', { body: { minutes: 10 } })).status, 200)
  assert.equal((await call('/api/settings', { body: { minutes: 10 }, headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await call('/api/today', { headers: { host: 'evil.example' } })).status, 403)
})

test('the coach stops at its daily limit', async () => {
  const r = await call('/api/coach', { body: { message: 'hi' } })
  assert.equal(r.status, 400)
  assert.match(r.raw, /limit for today/)
})
