import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS, applySettings, dateKey, overview as view, record } from './plan.js'

export const DATA = process.env.CALI_DATA ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'data')
const FILE = join(DATA, 'state.json'), BACKUPS = join(DATA, 'backups')
const KEEP_BACKUPS = 30

export function load() {
  let raw
  try { raw = readFileSync(FILE, 'utf8') } catch (e) {
    if (e.code !== 'ENOENT') throw e
    return { settings: { ...DEFAULTS }, log: [] }
  }
  const s = JSON.parse(raw)
  return { settings: { ...DEFAULTS, ...s.settings }, log: s.log }
}

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + '.tmp', JSON.stringify(value, null, 2))
  renameSync(file + '.tmp', file)
}

// Before the first change of each day, keep the state as it was.
function backup() {
  const copy = join(BACKUPS, `${dateKey(new Date())}.json`)
  if (!existsSync(FILE) || existsSync(copy)) return
  mkdirSync(BACKUPS, { recursive: true })
  copyFileSync(FILE, copy)
  for (const old of readdirSync(BACKUPS).sort().slice(0, -KEEP_BACKUPS)) rmSync(join(BACKUPS, old))
}

function save(state) {
  backup()
  writeJson(FILE, state)
}

export const overview = now => view(load(), now)

export function changeSettings(change) {
  const state = load()
  state.settings = applySettings(state.settings, change)
  save(state)
  return state.settings
}

export const logSession = (session, now) => save(record(load(), session, now))
