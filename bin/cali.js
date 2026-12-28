#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { EXERCISES } from '../lib/exercises.js'
import { LEVELS } from '../lib/plan.js'
import * as local from '../lib/state.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
let remote
try { remote = JSON.parse(readFileSync(join(ROOT, 'data', 'remote.json'), 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw e }
const URL_ = remote?.url ?? `http://localhost:${process.env.CALI_PORT ?? 8766}`

async function call(path, body) {
  const r = await fetch(URL_ + path, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json' },
  }).catch(e => { throw new Error(`Cannot reach ${URL_}: ${e.message}`) })
  const j = await r.json().catch(() => ({ error: `${URL_} answered ${r.status}` }))
  if (!r.ok) throw new Error(j.error)
  return j
}
const store = remote ? {
  overview: () => call('/api/today'),
  changeSettings: async change => (await call('/api/settings', change)).settings,
  logSession: session => call('/api/done', session),
} : local
const bold = s => `\x1b[1m${s}\x1b[0m`
const dim = s => `\x1b[2m${s}\x1b[0m`
const name = id => EXERCISES[id].name
const sleep = ms => new Promise(r => setTimeout(r, ms))
const link = id => { const [v, start] = EXERCISES[id].clip; return `https://youtu.be/${v}${start ? `?t=${start}` : ''}` }

async function today() {
  const { plan, week, streak, settings } = await store.overview()
  console.log(`\n${bold(plan.name)}  ${Math.round(plan.seconds / 60)} min, ${plan.rounds} rounds, ${plan.work}s on / ${plan.rest}s off`)
  console.log(dim(`${LEVELS[settings.level - 1]}. Streak: ${streak} day${streak === 1 ? '' : 's'}.\n`))
  for (const id of plan.main) console.log(`  ${name(id).padEnd(24)} ${dim(link(id))}`)
  console.log('\n' + week.map(d => (d.today ? bold : dim)(`${d.done ? '✓' : '·'} ${d.label}`)).join('  '))
  console.log(dim('\ncali go to train here, cali open for the app with videos\n'))
}

const say = text => { if (process.platform === 'darwin') spawn('say', [text], { stdio: 'ignore' }).on('error', () => {}) }

async function count(label, secs, halfway) {
  const end = Date.now() + secs * 1000
  let last
  for (let left = secs; left > 0; left = Math.ceil((end - Date.now()) / 1000)) {
    if (left !== last) {
      const full = Math.round(24 * left / secs)
      process.stdout.write(`\r\x1b[K  ${'█'.repeat(full)}${dim('░'.repeat(24 - full))} ${String(left).padStart(2)}  ${label}`)
      if (left <= 3) process.stdout.write('\x07')
      if (halfway && left === Math.floor(secs / 2)) say('Switch sides')
    }
    last = left
    await sleep(100)
  }
}

async function go() {
  const { plan } = await store.overview()
  const started = Date.now()
  let part
  say(`${plan.name}. First, ${name(plan.steps[0].id)}`)
  await count(`Get ready: ${name(plan.steps[0].id)}`, 8)
  for (const [i, s] of plan.steps.entries()) {
    if (s.part !== part) console.log(`\r\x1b[K\n${bold(part = s.part)}`)
    say('Go')
    await count(`${name(s.id)}  ${dim(EXERCISES[s.id].cue)}`, s.work, EXERCISES[s.id].sided)
    console.log(`\r\x1b[K  ✓ ${name(s.id)}`)
    const next = plan.steps[i + 1]
    if (next) { say(`Next, ${name(next.id)}`); await count(dim(`Rest. Next: ${name(next.id)}`), s.rest) }
  }
  say('Done. Good work.')
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  let rating
  while (!['easy', 'right', 'hard'].includes(rating)) rating = (await rl.question('\r\x1b[K\nHow was it? easy / right / hard: ')).trim()
  rl.close()
  await done(rating, (Date.now() - started) / 1000)
}

async function done(rating = 'right', seconds) {
  logSession({ rating, seconds })
  const n = await store.overview().streak
  console.log(`Saved. Streak: ${n} day${n === 1 ? '' : 's'}.`)
}

async function set(key, value) {
  const swaps = key === 'swap' && value?.split('=')
  const change = {
    minutes: () => ({ minutes: Number(value) }), level: () => ({ level: Number(value) }),
    remind: () => ({ remind: value }),
    bar: () => ({ bar: { on: true, off: false }[value] ?? value }), swap: () => ({ swaps: [{ from: swaps[0], to: swaps[1] }] }),
  }[key]
  if (!change || value == null) throw new Error('Use: cali set minutes 15 | level 2 | bar on | remind 18:00 | swap push-up=plank')
  console.log(await store.changeSettings(change()))
}

async function coach(...words) {
  if (!words.length) throw new Error('Use: cali coach "my wrists hurt, change push-ups"')
  const { ask } = await import('../lib/coach.js')
  const { reply, changes } = await ask(words.join(' '), store)
  console.log(`\n${reply}\n`)
  for (const c of changes) console.log(`  ✓ ${c}`)
}

const up = () => fetch(URL_ + '/api/today').then(r => r.ok, () => false)

async function start() {
  if (!remote && !await up()) {
    spawn(process.execPath, [join(ROOT, 'server.js')], { detached: true, stdio: 'ignore' }).unref()
    for (let i = 0; i < 30 && !await up(); i++) await sleep(100)
    if (!await up()) throw new Error(`The app did not start. Run: node ${join(ROOT, 'server.js')}`)
  }
  console.log(URL_)
}

const open = async () => { await start(); spawn('open', [URL_], { stdio: 'ignore' }) }

const stats = async () => {
  const o = await store.overview()
  console.log(`Streak ${o.streak}, sessions ${o.sessions}, minutes ${o.minutesTotal}`)
}

const help = () => console.log(`cali                    today's session and week
cali go                 train in the terminal with timer and voice
cali open               open the app with videos (starts it if needed)
cali start              start the app without opening a browser
cali done [easy|right|hard]   log a session you did elsewhere
cali coach "message"    ask Claude; it can change your plan
cali set minutes 10|15|20, level 1|2|3, bar on|off,
                        remind 18:00|off, swap from=to
cali stats              streak and totals`)

const commands = { today, go, open, start, done: r => done(r), coach, set, stats, help }
const [cmd = 'today', ...args] = process.argv.slice(2)
try {
  if (!Object.hasOwn(commands, cmd)) { help(); process.exit(1) }
  await commands[cmd](...args)
} catch (e) { console.error(e.message); process.exit(1) }
