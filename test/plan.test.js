import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { EXERCISES } from '../lib/exercises.js'
import { MOVES } from '../public/moves.js'
import { DEFAULTS, MINUTES, adapt, applySettings, buildPlan, streak } from '../lib/plan.js'

const day = n => new Date(2026, 11, 28 + n)

test('every day, level, length and bar setting gives known moves within the chosen time', () => {
  for (let d = 0; d < 7; d++) for (const minutes of MINUTES) for (const level of [1, 2, 3]) for (const bar of [true, false]) {
    const p = buildPlan(day(d), { ...DEFAULTS, minutes, level, bar })
    const at = `${p.name} ${minutes} L${level}`
    for (const s of p.steps) assert.ok(EXERCISES[s.id], `${at} ${s.id}`)
    if (!bar) assert.ok(p.steps.every(s => !EXERCISES[s.id].bar), at)
    assert.ok(p.seconds <= minutes * 60 && p.seconds >= minutes * 60 - 125, `${at}: ${p.seconds}s`)
    assert.equal(new Set(p.main).size, p.main.length, at)
    assert.ok(p.rounds >= 2, at)
  }
})

test('streak survives an unfinished today and breaks on a gap', () => {
  const log = ['2026-12-25', '2026-12-26', '2026-12-27'].map(date => ({ date }))
  assert.equal(streak(day(0), log), 3)
  assert.equal(streak(day(1), log), 0)
  assert.equal(streak(day(0), [...log, { date: '2026-12-28' }]), 4)
  assert.equal(streak(day(0), log.slice(0, 1)), 0)
})

test('ratings change effort, then level, and stop at the ends', () => {
  assert.deepEqual(adapt({ level: 1, effort: 3 }, 'easy'), { level: 2, effort: 1 })
  assert.deepEqual(adapt({ level: 3, effort: 3 }, 'easy'), { level: 3, effort: 3 })
  assert.deepEqual(adapt({ level: 2, effort: 0 }, 'hard'), { level: 1, effort: 2 })
  assert.deepEqual(adapt({ level: 1, effort: 0 }, 'hard'), { level: 1, effort: 0 })
})

test('swaps apply, undo, and reject unknown exercises', () => {
  const s = applySettings(DEFAULTS, { swaps: [{ from: 'incline-push-up', to: 'plank' }] })
  assert.equal(buildPlan(day(0), s).main[0], 'plank')
  assert.deepEqual(applySettings(s, { swaps: [{ from: 'incline-push-up', to: 'incline-push-up' }] }).swaps, {})
  assert.deepEqual(DEFAULTS.swaps, {})
  const twice = applySettings(DEFAULTS, { swaps: [{ from: 'knee-push-up', to: 'incline-push-up' }] })
  assert.deepEqual(buildPlan(day(0), twice).main, ['incline-push-up', 'dead-bug', 'high-knees', 'chair-dip'])
  assert.throws(() => applySettings(DEFAULTS, { swaps: [{ from: 'plank', to: 'constructor' }] }))
  assert.throws(() => applySettings(DEFAULTS, { minutes: 45 }))
})

test('every exercise has a 3D move and a thumbnail', () => {
  for (const id of Object.keys(EXERCISES)) {
    const m = MOVES[id]
    assert.ok(m, id)
    assert.ok(m.keys.every((k, i) => i === 0 || k.t > m.keys[i - 1].t), id)
    assert.ok(existsSync(new URL(`../public/thumbs/${id}.jpg`, import.meta.url)), id)
  }
})
