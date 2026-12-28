import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { EXERCISES } from './exercises.js'
import { LEVELS, MINUTES } from './plan.js'
import * as local from './state.js'

const ids = Object.keys(EXERCISES)
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply'],
  properties: {
    reply: { type: 'string' },
    minutes: { enum: MINUTES },
    level: { enum: [1, 2, 3] },
    bar: { type: 'boolean' },
    remind: { type: 'string', description: 'Daily reminder time as HH:MM (24 hour), or off' },
    swaps: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['from', 'to'], properties: { from: { enum: ids }, to: { enum: ids } } },
    },
  },
}
const SYSTEM = `You are the coach inside a bodyweight training app with 10-20 minute daily sessions.
Reply in at most 60 words of plain text, no markdown. Be concrete.
You can change the plan by filling in the optional fields: minutes, level (1-3), bar (owns a pull-up bar), remind (daily reminder time), swaps.
A swap replaces an exercise everywhere until undone; swap an exercise to itself to undo it. Only fill a field when the user's message calls for that change, and say in the reply what you changed.
Match a swap to the same muscles and avoid what hurts. "bar" exercises need a pull-up bar.
For pain: swap away from it and say to stop if it continues. For sharp pain, chest pain, dizziness or injury: tell them to stop training and see a doctor.`

function describe(change, before) {
  const out = []
  if (change.minutes && change.minutes !== before.minutes) out.push(`Sessions are now ${change.minutes} minutes`)
  if (change.level && change.level !== before.level) out.push(`Level is now ${LEVELS[change.level - 1]}`)
  if (change.bar != null && change.bar !== before.bar) out.push(change.bar ? 'Pull-up bar added' : 'Pull-up bar removed')
  if (change.remind && change.remind !== (before.remind ?? 'off')) out.push(change.remind === 'off' ? 'Reminder is off' : `Reminder is at ${change.remind}`)
  for (const { from, to } of change.swaps ?? []) {
    out.push(from === to ? `${EXERCISES[from].name} is back` : `${EXERCISES[from].name} swapped for ${EXERCISES[to].name.toLowerCase()}`)
  }
  return out
}

function runClaude(input) {
  return new Promise((resolve, reject) => {
    // No tools, settings or MCP: this is reachable from the phone, so it may only return text.
    const p = spawn('claude', ['-p', '--model', process.env.CALI_MODEL ?? 'claude-sonnet-5-6', '--tools', '', '--safe-mode',
      '--strict-mcp-config', '--no-session-persistence', '--system-prompt', SYSTEM,
      '--json-schema', JSON.stringify(SCHEMA), '--output-format', 'json'], { cwd: tmpdir(), timeout: 60_000 })
    let out = '', err = ''
    p.stdout.on('data', d => { out += d })
    p.stderr.on('data', d => { err += d })
    p.on('error', e => reject(new Error(e.code === 'ENOENT' ? 'The claude command is not installed.' : e.message)))
    p.on('close', code => {
      let r
      try { r = JSON.parse(out) } catch { return reject(new Error(`Claude stopped (${code ?? 'timeout'}): ${(err || out).slice(0, 200)}`)) }
      if (r.is_error || !r.structured_output) return reject(new Error(`Claude: ${String(r.result ?? r.subtype).slice(0, 200)}`))
      resolve(r.structured_output)
    })
    p.stdin.on('error', () => {})
    p.stdin.end(input)
  })
}

export async function ask(message, store = local) {
  if (typeof message !== 'string' || !message.trim() || message.length > 1000) throw new Error('Write a message of up to 1000 characters.')
  const { plan, week, streak, settings, log } = await store.overview()
  const context = {
    today: { name: plan.name, main: plan.main, warmup: plan.warm, cooldown: plan.cool, rounds: plan.rounds, workSeconds: plan.work, restSeconds: plan.rest },
    week: week.map(d => `${d.label} ${d.name}${d.done ? ' (done)' : ''}`), streak, settings,
    recentSessions: log.slice(-14),
    exercises: ids.map(id => EXERCISES[id].bar ? `${id} (bar)` : id),
  }
  const { reply, ...change } = await runClaude(`App state:\n${JSON.stringify(context)}\n\nUser message:\n${message}`)
  await store.changeSettings(change)
  return { reply, changes: describe(change, settings) }
}
