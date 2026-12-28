import { overview, record } from '/lib/plan.js'

const $ = id => document.getElementById(id)
let data
const move = id => data.exercises[id]
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

async function api(path, body) {
  const offline = () => { throw Object.assign(new Error('No connection right now. Try again when you are back online.'), { offline: true }) }
  const r = await fetch(path, {
    signal: AbortSignal.timeout(path === '/api/coach' ? 70_000 : 10_000),
    ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(offline)
  const j = r.status < 500 ? await r.json().catch(offline) : offline()
  if (!r.ok) throw new Error(j.error)
  return j
}

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids)
  return n
}
function shot(id) {
  const n = el('span', { className: 'shot' })
  n.style.backgroundImage = `url(/thumbs/${id}.jpg)`
  return n
}

// Offline: the last known state and any unsent sessions live on the phone. The server ignores repeated ids.

const stored = (key, fallback) => { try { return JSON.parse(localStorage[key]) } catch { return fallback } }
function use(fresh) {
  const { settings, log, coach, pushKey } = fresh
  localStorage.state = JSON.stringify({ settings, log, coach, pushKey })
  let state = { settings, log }
  for (const q of stored('unsent', [])) try { state = record(state, q) } catch { /* the server will reject it too */ }
  data = { ...overview(state), coach, pushKey }
  render()
}
let sending
const sync = () => sending ??= (async () => {
  let fresh, rejected
  for (let q; (q = stored('unsent', [])[0]);) {
    try { fresh = await api('/api/done', q) } catch (e) { if (e.offline) throw e; rejected = e.message }
    localStorage.unsent = JSON.stringify(stored('unsent', []).filter(x => x.id !== q.id))
  }
  use(fresh ?? await api('/api/today'))
  $('fatal').textContent = rejected ?? ''
})().finally(() => { sending = null })

// Home

function render() {
  const { plan, week, streak, settings } = data
  document.querySelector('[data-open=coach]').hidden = !data.coach
  const doneToday = week.some(d => d.today && d.done)
  $('streak').textContent = streak ? `${plural(streak, 'day')} in a row` : 'Day one starts now'
  $('title').textContent = plan.name
  $('summary').textContent = doneToday
    ? stored('unsent', []).length ? 'Done for today. It will sync when you are back online.' : 'Done for today. Come back tomorrow, or go again.'
    : `${Math.round(plan.seconds / 60)} minutes, including warm-up and cool-down.`
  $('start').textContent = doneToday ? 'Train again' : 'Start'
  $('main-title').textContent = `${plural(plan.rounds, 'round')}, ${plan.work} seconds on, ${plan.rest} off`
  $('week').replaceChildren(...week.map(d => {
    const pic = shot(d.cover)
    if (d.done) pic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 5L20 7"/></svg>'
    const li = el('li', { className: `${d.today ? 'today' : ''} ${d.done ? 'done' : ''}`, title: d.name }, pic, d.label)
    li.ariaLabel = `${d.label}, ${d.name}${d.done ? ', done' : ''}`
    return li
  }))
  const row = id => el('li', {}, el('button', { onclick: () => showDemo(id) }, shot(id), el('span', {}, el('b', { textContent: move(id).name }), el('small', { textContent: move(id).cue }))))
  $('moves').replaceChildren(...plan.main.map(row))
  $('extras').replaceChildren(...[...new Set([...plan.warm, ...plan.cool])].map(row))
  for (const seg of document.querySelectorAll('.seg[data-key]')) for (const b of seg.children) b.ariaPressed = String(String(settings[seg.dataset.key]) === b.dataset.v)
  if (document.activeElement !== $('remind')) $('remind').value = settings.remind ?? ''
  $('swaps').replaceChildren(...Object.entries(settings.swaps).map(([from, to]) =>
    el('div', { className: 'swap' }, el('span', { textContent: `${move(to).name} instead of ${move(from).name.toLowerCase()}` }),
      el('button', { textContent: 'Undo', onclick: () => change({ swaps: [{ from, to: from }] }) }))))
}

async function change(body) {
  $('settings-error').textContent = ''
  try { use(await api('/api/settings', body)) } catch (e) { $('settings-error').textContent = e.message }
}
for (const seg of document.querySelectorAll('.seg[data-key]')) seg.onclick = e => {
  if (e.target.dataset.v) change({ [seg.dataset.key]: JSON.parse(e.target.dataset.v) })
}

// Reminders

const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const phone = async () => (await navigator.serviceWorker.ready).pushManager
async function showReminder() {
  const on = canPush && Notification.permission === 'granted' && !!await (await phone()).getSubscription()
  $('notify').hidden = !canPush
  $('notify').className = on ? 'on' : ''
  $('notify').textContent = on ? 'Turn off here' : 'Turn on here'
  $('notify-help').textContent = !canPush ? 'On iPhone, first add this app to your Home Screen: tap Share, then Add to Home Screen. Open it from there and come back here.'
    : on ? 'You get one more at 20:30 if you have not trained by then.' : 'Get a notification on this phone every day.'
}
$('remind').onchange = e => { if (e.target.value) change({ remind: e.target.value }) }
$('notify').onclick = async () => {
  const button = $('notify')
  $('settings-error').textContent = ''
  button.disabled = true
  try {
    // Asked before anything else: Safari only allows it straight from the tap.
    const turningOn = button.className !== 'on'
    if (turningOn) button.textContent = 'Turning on…'
    if (turningOn && await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for this app in your phone settings.')
    const old = await (await phone()).getSubscription()
    if (!turningOn) {
      await api('/api/push', { endpoint: old.endpoint, on: false })
      await old.unsubscribe()
    } else {
      const slow = new Promise((_, no) => setTimeout(() => no(new Error('Your phone did not answer in time. Try again.')), 60_000))
      const sub = old ?? await Promise.race([slow, (await phone()).subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(data.pushKey.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)) })])
      try { await api('/api/push', { endpoint: sub.endpoint, on: true }) } catch (e) { await sub.unsubscribe(); throw e }
      if (!data.settings.remind) await change({ remind: '18:00' })
    }
  } catch (e) { $('settings-error').textContent = e.message }
  button.disabled = false
  showReminder()
}
document.querySelector('[data-open=settings]').addEventListener('click', showReminder)

function show(id) {
  for (const m of document.querySelectorAll('main')) m.hidden = m.id !== id
  scrollTo(0, 0)
}

// YouTube: one looping, muted clip. YouTube's own loop ignores the start point, so we seek.

const ytReady = new Promise((resolve, reject) => {
  window.onYouTubeIframeAPIReady = resolve
  document.head.append(el('script', { src: 'https://www.youtube.com/iframe_api', onerror: reject }))
})
let ytFailed = false
ytReady.catch(() => { ytFailed = true })
const canStream = () => navigator.onLine && !ytFailed

class Clip {
  constructor(host) {
    this.host = host
    setInterval(() => {
      if (!this.ready || !this.clip) return
      const [, start, end] = this.clip
      if (this.player.getPlayerState() === YT.PlayerState.PLAYING && this.player.getCurrentTime() >= end) this.player.seekTo(start, true)
    }, 150)
  }
  async play(clip) {
    if (clip[0] === this.clip?.[0]) { if (this.ready) this.player.playVideo(); return }
    this.clip = clip
    if (this.player) { if (this.ready) this.load(); return }
    try { await ytReady } catch { return }
    if (this.player) return
    this.player = new YT.Player(this.host.appendChild(el('div')), {
      width: '100%', height: '100%', videoId: this.clip[0],
      playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1, rel: 0, disablekb: 1, iv_load_policy: 3, start: this.clip[1] },
      events: {
        onReady: () => { this.ready = true; this.player.mute(); this.load() },
        onStateChange: e => { if (e.data === YT.PlayerState.ENDED) { this.player.seekTo(this.clip[1], true); this.player.playVideo() } },
      },
    })
  }
  load() { this.player.loadVideoById({ videoId: this.clip[0], startSeconds: this.clip[1] }) }
  get playing() { return !!this.ready && this.player.getPlayerState() === YT.PlayerState.PLAYING }
  pause() { if (this.ready) this.player.pauseVideo() }
  stop() { if (this.ready) this.player.stopVideo(); this.clip = null }
}

// The 3D figure is one canvas that moves between the demo sheet and the session.
const figureHost = el('div', { className: 'figure' })
let figure
const figureReady = import('/figure.js').then(m => m.Figure.create(figureHost)).then(f => { figure = f }, () => { figure = null })

let view = localStorage.view ?? '3d'
class Screen {
  constructor(root) {
    this.root = root
    this.video = root.querySelector('.video')
    this.clip = new Clip(this.video)
    this.button = root.querySelector('.swap-view')
    this.button.onclick = () => { localStorage.view = view = view === '3d' ? 'video' : '3d'; this.play(this.id) }
  }
  async play(id, slow = false) {
    clearTimeout(this.wait)
    const want = slow || !canStream() ? '3d' : view
    const changed = this.id !== id || this.shown !== want
    this.id = id
    if (want === '3d') await figureReady
    if (this.id !== id) return
    const use3d = want === '3d' && figure
    this.shown = want
    this.video.hidden = !!use3d
    this.button.textContent = use3d ? 'Real video' : 'Show 3D'
    this.button.hidden = figure === null || !canStream()
    if (use3d) {
      this.clip.stop()
      this.root.prepend(figureHost)
      figureHost.hidden = false
      if (changed) figure.show(id)
      figure.play()
    } else {
      figureHost.hidden = true
      figure?.pause()
      this.clip.play(move(id).clip)
      // A stalled video would leave the exercise without any demo.
      this.wait = setTimeout(() => { if (this.id === id && !this.clip.playing) this.play(id, true) }, 6000)
    }
  }
  pause() { clearTimeout(this.wait); this.clip.pause(); figure?.pause() }
  stop() { clearTimeout(this.wait); this.id = null; this.clip.stop(); figure?.pause() }
}
const demoScreen = new Screen($('demo-screen'))
const sessionScreen = new Screen($('stage'))

function showDemo(id) {
  const e = move(id)
  $('demo-name').textContent = e.name
  $('demo-cue').textContent = e.cue
  $('demo-link').href = `https://www.youtube.com/watch?v=${e.clip[0]}`
  $('demo').showModal()
  demoScreen.play(id)
}
$('demo').onclose = () => demoScreen.stop()

// Dialogs

for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => $(b.dataset.open).showModal()
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close()
for (const d of document.querySelectorAll('dialog')) d.onclick = e => { if (e.target === d && e.clientY < d.getBoundingClientRect().top) d.close() }

$('ask').onsubmit = async e => {
  e.preventDefault()
  const message = $('message').value.trim()
  if (!message) return
  const send = e.target.querySelector('button')
  const answer = el('p', { textContent: 'Thinking…' })
  $('chat').append(el('p', { className: 'me', textContent: message }), answer)
  send.disabled = true
  try {
    const r = await api('/api/coach', { message })
    answer.textContent = r.reply
    $('chat').append(...r.changes.map(c => el('p', { className: 'change', textContent: c })))
    $('message').value = ''
    use(r.overview)
  } catch (err) { answer.textContent = err.message; answer.className = 'error' }
  send.disabled = false
  $('coach').scrollTo(0, $('coach').scrollHeight)
}

// Sound and screen

// 'app' plays our music, 'voice' plays none, 'own' leaves room for another app's music.
let sound = localStorage.sound ?? 'app'
let audio, wake, closing
function openAudio() {
  stopAudio()
  // iPhone: 'playback' is heard in silent mode but stops other apps. 'ambient' mixes with them but silent mode mutes it. No mode does both.
  if (navigator.audioSession) navigator.audioSession.type = sound === 'own' ? 'ambient' : 'playback'
  audio = new AudioContext()
  audio.resume()
  if (sound === 'app') playMusic()
}
function stopAudio() {
  clearTimeout(closing)
  turn++
  speaking = []
  audio?.close()
  audio = music = null
  if (navigator.audioSession) navigator.audioSession.type = 'auto'
}

const TRACKS = 3, LOUD = .4, DUCKED = .13
let music
async function playMusic() {
  const mine = audio
  const gain = music = audio.createGain()
  gain.gain.value = LOUD
  gain.connect(audio.destination)
  // One track decoded at a time: each is about 25 MB in memory.
  for (let n = Math.floor(Math.random() * TRACKS), failed = 0; audio === mine && failed < TRACKS; n++) {
    const buffer = await load(`/music/${n % TRACKS + 1}.mp3`).catch(() => null)
    if (audio !== mine) return
    if (!buffer) { failed++; continue }
    failed = 0
    const source = mine.createBufferSource()
    source.buffer = buffer
    source.connect(gain)
    source.start()
    await new Promise(done => { source.onended = done })
  }
}
const level = (to, at, over) => music?.gain.setTargetAtTime(to, at, over)
function beep(freq, ms) {
  const o = audio.createOscillator(), g = audio.createGain()
  o.frequency.value = freq
  g.gain.setValueAtTime(.25, audio.currentTime)
  g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + ms / 1000)
  o.connect(g).connect(audio.destination)
  o.start(); o.stop(audio.currentTime + ms / 1000)
}
const lines = {}
const load = path => fetch(path).then(r => { if (!r.ok) throw new Error(path); return r.arrayBuffer() }).then(b => audio.decodeAudioData(b))
const line = name => lines[name] ??= load(`/voice/${name}.mp3`)
  .catch(() => { delete lines[name]; return null })
let speaking = []
function hush() {
  for (const n of speaking) n.stop()
  speaking = []
}
let turn = 0
async function say(...names) {
  const mine = ++turn
  hush()
  const buffers = await Promise.all(names.map(line))
  if (mine !== turn) return
  let at = audio.currentTime
  music?.gain.cancelScheduledValues(at)
  level(DUCKED, at, .05)
  for (const buffer of buffers) if (buffer) {
    const n = audio.createBufferSource()
    n.buffer = buffer
    n.connect(audio.destination)
    n.start(at)
    speaking.push(n)
    at += buffer.duration
  }
  level(LOUD, at, .3)
}
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen') } catch { /* battery saver refuses; the timer still runs */ } }

// Session: a flat list of phases, timed against the clock so a locked phone catches up.

let s
function start() {
  openAudio()
  const { steps } = data.plan
  const phases = [{ step: 0, rest: true, secs: 8 }]
  steps.forEach((x, i) => {
    phases.push({ step: i, secs: x.work })
    if (x.rest) phases.push({ step: i + 1, rest: true, secs: x.rest })
  })
  s = { steps, phases, at: 0, trained: 0 }
  for (const id of new Set(steps.map(x => x.id))) { line(`name-${id}`); line(`cue-${id}`) }
  $('progress').replaceChildren(...steps.map(() => el('i')))
  show('session')
  keepAwake()
  enter(0)
  s.tick = setInterval(tick, 100)
}

function enter(i) {
  if (i >= s.phases.length) return finish()
  audio.resume()
  const p = s.phases[i]
  const step = s.steps[p.step], e = move(step.id)
  Object.assign(s, { at: i, left: p.secs * 1000, last: Date.now(), shown: null, paused: false })
  $('pause').textContent = 'Pause'
  $('part').textContent = step.part
  $('timer').classList.toggle('resting', !!p.rest)
  for (const n of document.querySelectorAll('.face .move')) n.textContent = p.rest ? `Next: ${e.name}` : e.name
  for (const n of document.querySelectorAll('.face .cue')) n.textContent = e.cue
  ;[...$('progress').children].forEach((n, k) => { n.className = k < p.step ? 'past' : k === p.step ? 'now' : '' })
  sessionScreen.play(step.id)
  if (p.rest) {
    const [, round, of] = /^Round (\d+) of (\d+)$/.exec(step.part) ?? []
    const last = round && round === of && s.steps[p.step - 1]?.part !== step.part
    say(!i ? 'get-ready' : last ? 'last-round' : 'next', `name-${step.id}`, ...(p.secs >= 15 ? [`cue-${step.id}`] : []))
  } else { beep(880, 500); say('go') }
  tick()
}

function tick() {
  const now = Date.now(), gone = now - s.last
  s.last = now
  if (s.paused) return
  const p = s.phases[s.at]
  if (!p.rest || s.at) s.trained += Math.min(gone, Math.max(0, s.left))
  s.left -= gone
  if (s.left <= 0) return enter(s.at + 1)
  const secs = Math.ceil(s.left / 1000)
  $('timer').style.setProperty('--left', `${s.left / p.secs / 10}%`)
  if (secs === s.shown) return
  s.shown = secs
  for (const n of document.querySelectorAll('.face .secs')) n.textContent = secs
  if (secs <= 3) beep(520, 150)
  if (!p.rest && secs === Math.floor(p.secs / 2)) say(move(s.steps[p.step].id).sided ? 'switch' : 'halfway')
}

function setPaused(on) {
  if (s.paused === on) return
  s.paused = on
  s.last = Date.now()
  $('pause').textContent = on ? 'Resume' : 'Pause'
  if (on) {
    sessionScreen.pause()
    turn++; hush()
    level(LOUD, audio.currentTime, .3)
    audio.suspend()
  } else {
    audio.resume()
    sessionScreen.play(s.steps[s.phases[s.at].step].id)
  }
}

function finish() {
  clearInterval(s.tick)
  sessionScreen.stop()
  audio.resume()
  wake?.release()
  wake = null
  const secs = Math.round(s.trained / 1000)
  $('finish-time').textContent = `You trained for ${secs < 60 ? plural(secs, 'second') : plural(Math.round(secs / 60), 'minute')}.`
  $('finish-error').textContent = ''
  say('done')
  closing = setTimeout(stopAudio, 10_000)
  show('finish')
}

// Picking a sound plays it, so you know what you will hear.
const SOUND_HELP = {
  app: 'Music and voice, also in silent mode. Stops music from other apps.',
  voice: 'Only the voice, also in silent mode. Stops music from other apps.',
  own: 'Start your music first. It keeps playing under the voice. Turn silent mode off, or your iPhone mutes the voice.',
}
function showSound() {
  for (const b of $('sound').children) b.ariaPressed = String(b.dataset.v === sound)
  $('sound-help').textContent = SOUND_HELP[sound]
}
$('sound').onclick = e => {
  if (!e.target.dataset.v) return
  localStorage.sound = sound = e.target.dataset.v
  showSound()
  openAudio()
  say('get-ready', `name-${data.plan.main[0]}`)
  closing = setTimeout(stopAudio, 8000)
}
$('settings').addEventListener('close', stopAudio)
showSound()

$('start').onclick = start
$('pause').onclick = () => setPaused(!s.paused)
$('skip').onclick = () => enter(s.at + 1)
$('back').onclick = () => {
  // Go to the previous work phase, or restart this one if it is well under way.
  const p = s.phases[s.at]
  if (!p.rest && p.secs * 1000 - s.left > 4000) return enter(s.at)
  let i = s.at - 1
  while (i > 0 && s.phases[i].rest) i--
  enter(Math.max(0, i))
}
$('quit').onclick = finish
$('discard').onclick = () => { stopAudio(); show('home') }
for (const b of document.querySelectorAll('[data-rate]')) b.onclick = () => {
  const session = { id: crypto.randomUUID(), date: data.plan.date, rating: b.dataset.rate, seconds: Math.round(s.trained / 1000) }
  localStorage.unsent = JSON.stringify([...stored('unsent', []), session])
  stopAudio()
  use(stored('state'))
  show('home')
  refresh()
}

const refresh = () => sync().catch(e => { $('fatal').textContent = data ? '' : e.message })
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  if (!$('session').hidden) { keepAwake(); if (!s.paused) audio.resume() }
  else if (!$('home').hidden) refresh()
})
addEventListener('online', () => { if ($('session').hidden) refresh() })
if (localStorage.state) use(stored('state'))
refresh()

// Take a new release only when no session would be cut off.
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller
  const update = worker => { if (worker && had && !$('home').hidden && !document.querySelector('dialog[open]')) worker.postMessage('update') }
  navigator.serviceWorker.register('/sw.js').then(r => {
    update(r.waiting)
    r.onupdatefound = () => { const w = r.installing; w.onstatechange = () => { if (w.state === 'installed') update(w) } }
  }, () => {})
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload() })
}
