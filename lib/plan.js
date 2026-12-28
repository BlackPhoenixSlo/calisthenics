import { EXERCISES } from './exercises.js'

export const MINUTES = [10, 15, 20]
export const LEVELS = ['Beginner', 'Middle', 'Advanced']
const MAX_EFFORT = 3
export const DEFAULTS = { minutes: 15, level: 1, effort: 1, bar: false, swaps: {}, remind: '18:00' }
const RATINGS = ['easy', 'right', 'hard']

// Each slot lists its exercise per level.
const same = id => [id, id, id]
const SLOTS = {
  push: ['incline-push-up', 'push-up', 'diamond-push-up'],
  push2: ['knee-push-up', 'pike-push-up', 'decline-push-up'],
  dip: same('chair-dip'),
  squat: ['squat', 'squat', 'jump-squat'],
  lunge: ['reverse-lunge', 'reverse-lunge', 'split-squat'],
  hinge: same('glute-bridge'),
  wall: same('wall-sit'),
  core: ['dead-bug', 'leg-raise', 'hollow-hold'],
  plank: ['plank', 'side-plank', 'side-plank'],
  twist: same('bicycle-crunch'),
  cardio: ['high-knees', 'mountain-climber', 'burpee'],
  jacks: same('jumping-jacks'),
  pull: same('superman'),
  barPull: ['dead-hang', 'negative-pull-up', 'pull-up'],
  back: same('snow-angel'),
  bird: same('bird-dog'),
  worlds: same('worlds-greatest'),
  cat: same('cat-cow'),
  hip: same('hip-flexor'),
  cobra: same('cobra'),
  child: same('childs-pose'),
}

// Indexed by Date.getDay(). Slots are in priority order: short sessions use the first few.
const DAYS = [
  { name: 'Mobility', slots: ['worlds', 'hip', 'cat', 'bird', 'cobra'] },
  { name: 'Push', slots: ['push', 'core', 'push2', 'cardio', 'dip'] },
  { name: 'Legs', slots: ['squat', 'hinge', 'lunge', 'wall', 'cardio'] },
  { name: 'Core', slots: ['core', 'plank', 'twist', 'cardio', 'back'] },
  { name: 'Back', slots: ['pull', 'bird', 'back', 'plank', 'hinge'] },
  { name: 'Full body', slots: ['push', 'squat', 'core', 'lunge', 'cardio'] },
  { name: 'Sweat', slots: ['cardio', 'squat', 'jacks', 'push', 'twist'] },
]
const WARMUP = ['jumping-jacks', 'arm-circles', 'worlds-greatest']
const COOLDOWN = ['cobra', 'childs-pose']
const EASY_WORK = 30
const EASY_REST = 5

export const dateKey = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

// Most moves that still fit at least two rounds; ties go to more variety.
function shape(slots, available) {
  const fewest = Math.min(3, available)
  let best = { moves: fewest, rounds: 1 }
  for (let moves = fewest; moves <= available; moves++) {
    const rounds = Math.floor(slots / moves)
    if (rounds >= 2 && moves * rounds >= best.moves * best.rounds) best = { moves, rounds }
  }
  return best
}

export function buildPlan(date, settings) {
  const s = { ...DEFAULTS, ...settings }
  const day = DAYS[date.getDay()]
  const swap = id => s.swaps[id] ?? id
  const pick = slot => swap(SLOTS[slot === 'pull' && s.bar ? 'barPull' : slot][s.level - 1])

  // Every main move takes exactly one minute, so effort trades rest for work.
  const work = EASY_WORK + 5 * s.effort
  const warm = WARMUP.map(swap)
  const cool = COOLDOWN.map(swap)
  const easySecs = (warm.length + cool.length) * (EASY_WORK + EASY_REST)
  // Swaps can map two slots to the same move; keep it once and let the next slot move up.
  const options = [...new Set(day.slots.map(pick))]
  const { moves, rounds } = shape(Math.floor((s.minutes * 60 - easySecs) / 60), options.length)
  const main = options.slice(0, moves)

  const steps = [
    ...warm.map(id => ({ id, part: 'Warm-up', work: EASY_WORK, rest: EASY_REST })),
    ...Array.from({ length: rounds }, (_, r) =>
      main.map(id => ({ id, part: `Round ${r + 1} of ${rounds}`, work, rest: 60 - work }))).flat(),
    ...cool.map(id => ({ id, part: 'Cool-down', work: EASY_WORK, rest: EASY_REST })),
  ]
  steps.at(-1).rest = 0
  return {
    date: dateKey(date), name: day.name, warm, main, cool, rounds, work, rest: 60 - work, steps,
    seconds: steps.reduce((t, x) => t + x.work + x.rest, 0),
  }
}

// Opening a session and ending it straight away is not a day trained.
export const MIN_SECONDS = 60
export const doneDays = log => new Set(log.filter(l => !(l.seconds < MIN_SECONDS)).map(l => l.date))

export function week(today, settings, log) {
  const done = doneDays(log)
  const monday = addDays(today, -((today.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i)
    const p = buildPlan(d, settings)
    return { date: p.date, label: d.toLocaleDateString('en', { weekday: 'short' }), name: p.name, cover: p.main[0], done: done.has(p.date), today: i === (today.getDay() + 6) % 7 }
  })
}

// Today not being done yet does not break a streak.
export function streak(today, log) {
  const done = doneDays(log)
  let n = 0
  for (let i = done.has(dateKey(today)) ? 0 : 1; done.has(dateKey(addDays(today, -i))); i++) n++
  return n
}

// Rating a session moves effort; running off either end changes level.
export function adapt(settings, rating) {
  let { level, effort } = settings
  if (rating === 'easy') {
    if (effort < MAX_EFFORT) effort++
    else if (level < LEVELS.length) { level++; effort = 1 }
  } else if (rating === 'hard') {
    if (effort > 0) effort--
    else if (level > 1) { level--; effort = 2 }
  }
  return { ...settings, level, effort }
}

// Validates changes from the UI, CLI or coach. Throws on anything unknown.
export function applySettings(settings, change) {
  const next = { ...settings, swaps: { ...settings.swaps } }
  if (change.minutes != null) {
    if (!MINUTES.includes(change.minutes)) throw new Error(`minutes must be ${MINUTES.join(', ')}`)
    next.minutes = change.minutes
  }
  if (change.level != null) {
    if (![1, 2, 3].includes(change.level)) throw new Error('level must be 1, 2 or 3')
    if (change.level !== settings.level) next.effort = DEFAULTS.effort
    next.level = change.level
  }
  if (change.bar != null) {
    if (typeof change.bar !== 'boolean') throw new Error('bar must be true or false')
    next.bar = change.bar
  }
  if (change.remind != null) {
    if (change.remind !== 'off' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(change.remind)) throw new Error('remind must be a time like 18:00, or off')
    next.remind = change.remind === 'off' ? null : change.remind
  }
  for (const { from, to } of change.swaps ?? []) {
    if (!Object.hasOwn(EXERCISES, from) || !Object.hasOwn(EXERCISES, to)) throw new Error(`unknown exercise: ${from} or ${to}`)
    if (from === to) delete next.swaps[from]
    else next.swaps[from] = to
  }
  return next
}

export function overview({ settings, log }, now = new Date()) {
  return {
    plan: buildPlan(now, settings), week: week(now, settings, log), streak: streak(now, log),
    sessions: log.length, minutesTotal: Math.round(log.reduce((t, l) => t + l.seconds, 0) / 60),
    settings, log, exercises: EXERCISES,
  }
}

// Adds a finished session. The phone sends its own date and id, because it may sync days later or retry.
export function record({ settings, log }, { id, rating, seconds, date }, now = new Date()) {
  if (!RATINGS.includes(rating)) throw new Error(`rating must be ${RATINGS.join(', ')}`)
  if (id != null && !/^[\w-]{8,40}$/.test(id)) throw new Error('bad session id')
  if (id && log.some(l => l.id === id)) return { settings, log }
  let day = now
  if (date != null) {
    day = new Date(`${date}T12:00`)
    const age = (now - day) / 86_400_000
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(age > -2 && age < 31)) throw new Error('That session is too old to save')
  }
  const plan = buildPlan(day, settings)
  const secs = Number.isFinite(seconds) ? Math.min(Math.max(0, Math.round(seconds)), plan.seconds) : plan.seconds
  return {
    settings: adapt(settings, rating),
    log: [...log, { ...(id && { id }), date: plan.date, name: plan.name, seconds: secs, rating }].sort((a, b) => a.date.localeCompare(b.date)),
  }
}
