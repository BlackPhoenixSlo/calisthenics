// The server fills these in: VERSION changes whenever any file does, so a cache is always one consistent release.
const VERSION = '__VERSION__', FILES = __FILES__

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k)
  await clients.claim()
})()))
self.addEventListener('message', e => { if (e.data === 'update') skipWaiting() })

self.addEventListener('fetch', e => {
  const { origin, pathname } = new URL(e.request.url)
  if (e.request.method !== 'GET' || origin !== location.origin || pathname.startsWith('/api/')) return
  e.respondWith(caches.open(VERSION).then(c => c.match(pathname === '/' ? '/index.html' : pathname)).then(hit => hit ?? fetch(e.request)))
})

self.addEventListener('push', e => e.waitUntil((async () => {
  let title = 'Time to train', body = 'Your session is ready.'
  try {
    const { plan, week, streak } = await (await fetch('/api/today', { signal: AbortSignal.timeout(8000) })).json()
    title = `${plan.name}, ${Math.round(plan.seconds / 60)} minutes`
    body = week.some(d => d.today && d.done) ? 'Reminders are on. You are done for today.'
      : streak ? `Keep your ${streak}-day streak going.` : 'Start your streak today.'
  } catch { /* no signal: the plain text above still reminds */ }
  await registration.showNotification(title, { body, icon: '/icon.png', tag: 'daily' })
})()))
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(clients.matchAll({ type: 'window' }).then(([open]) => open ? open.focus() : clients.openWindow('/')))
})
