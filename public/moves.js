// Choreography for the 3D figure. Metres; the figure faces +Z at rest, its left is +X.
// Pose: p pelvis, up spine direction, fwd chest direction, bend/twist/head degrees (bend + = forward).
// Limb targets (a = arm, l = leg): {p} world point, {d,r} direction and reach from the joint,
// {b} offset in the pelvis frame, {h} offset in the head frame.
// e/k = where elbow/knee points, h = [finger direction, thumb direction], f = toe direction.

const THIGH_SHIN = 0.8, BODY = 1.333, ARM = 0.55, TIPTOE = 0.15, WRIST = 0.045

const flip = v => [-v[0], v[1], v[2]]
const flipLimb = l => l && Object.fromEntries(Object.entries(l).map(([k, v]) => [k, Array.isArray(v) ? flip(v) : v]))
const both = ({ a, e, h, l, k, f }) => ({
  ...(a && { aL: a, aR: flipLimb(a) }), ...(e && { eL: e, eR: flip(e) }), ...(h !== undefined && { hL: h, hR: h && h.map(flip) }),
  ...(l && { lL: l, lR: flipLimb(l) }), ...(k && { kL: k, kR: flip(k) }), ...(f && { fL: f, fR: flip(f) }),
})
const mirror = q => ({
  ...q, p: flip(q.p), up: flip(q.up), fwd: flip(q.fwd), twist: -q.twist,
  aL: flipLimb(q.aR), aR: flipLimb(q.aL), eL: flip(q.eR), eR: flip(q.eL), hL: q.hR && q.hR.map(flip), hR: q.hL && q.hL.map(flip),
  lL: flipLimb(q.lR), lR: flipLimb(q.lL), kL: flip(q.kR), kR: flip(q.kL), fL: flip(q.fR), fR: flip(q.fL),
})

const FLAT = [[0, 0, 1], [-1, 0, 0]]
const HANG = { d: [0.22, -1, 0.06], r: 0.97 }
const HIPS = { a: { b: [0.17, 0.1, 0.03] }, e: [1, 0, -0.5], h: [[-0.5, -0.5, 0.7], [0, 0.6, -0.8]] }

const stand = {
  p: [0, 0.89, 0], up: [0, 1, 0], fwd: [0, 0, 1], bend: 0, twist: 0, head: 0,
  ...both({ a: HANG, e: [0.3, 0, -1], h: null, l: { p: [0.1, 0.1, 0] }, k: [0.1, 0, 1], f: [0.15, 0, 1] }),
}
const supine = {
  ...stand, p: [0, 0.12, 0], up: [0, 0, 1], fwd: [0, 1, 0],
  ...both({ a: { p: [0.3, 0.05, 0.02] }, e: [1, 0.2, 0], h: [[0.1, 0, -1], [-1, 0, 0]], l: { d: [0.06, 0.02, -1], r: 0.99 }, k: [0.1, 1, 0], f: [0.1, 0.7, -0.7] }),
}
const prone = {
  ...stand, p: [0, 0.12, 0], up: [0, 0, 1], fwd: [0, -1, 0], head: -15,
  ...both({ a: { d: [0.2, -0.05, 1], r: 0.98 }, e: [1, 0.2, 0], h: null, l: { d: [0.08, -0.02, -1], r: 0.99 }, k: [0, -1, 0], f: [0, -0.25, -1] }),
}
const kneel = both({ l: { p: [0.1, 0.07, -0.4] }, k: [0, -1, 0.6], f: [0, -0.1, -1] })
const quad = {
  ...stand, ...kneel, p: [0, 0.46, 0], up: [0, 0.24, 0.97], fwd: [0, -0.97, 0.24], head: -10,
  ...both({ a: { p: [0.2, WRIST, 0.53] }, e: [0.6, 0, -1], h: FLAT }),
}

// Straight body from ankles to shoulders, `reach` = shoulder height above the hands.
function plank(reach, { feet = 0, hands = 0, x = 0.24, z0 = -0.85, dz = 0, e = [0.7, 0.2, -1], h = FLAT, knees } = {}) {
  const pivotY = knees ? 0.07 : TIPTOE + feet, toHip = knees ? 0.4 : THIGH_SHIN, len = knees ? BODY - 0.4 : BODY
  const line = r => { const s = (hands + WRIST + r - pivotY) / len; return [s, Math.sqrt(1 - s * s)] }
  const [s, c] = line(reach), top = line(ARM)[1]
  return {
    ...stand, p: [0, pivotY + toHip * s, z0 + toHip * c], up: [0, s, c], fwd: [0, -c, s], head: -12,
    ...both({
      a: { p: [x, hands + WRIST, z0 + len * top + dz] }, e, h,
      l: { p: knees ? [0.1, 0.24, z0 - 0.33] : [0.09, pivotY, z0] }, k: [0, -1, 0.2], f: knees ? [0, 0.4, -1] : [0, -1, 0.15],
    }),
  }
}
const LOW = 0.19

const pushUp = (opts, secs = 2.4) => loop([0, plank(ARM - 0.005, opts)], [secs * 0.45, plank(LOW, opts)], [secs * 0.55, plank(LOW, opts)], [secs, plank(ARM - 0.005, opts)])
function loop(...keys) { return { keys: keys.map(([t, q]) => ({ t, q })), secs: keys.at(-1)[0] } }
// Plays one side, then its mirror image.
const alternate = (secs, a, b) => loop([0, a], [secs * 0.42, b], [secs * 0.58, b], [secs, mirror(a)], [secs * 1.42, mirror(b)], [secs * 1.58, mirror(b)], [secs * 2, a])
const hold = (a, b) => loop([0, a], [1.8, b], [3.6, a])

const squatDown = { ...stand, p: [0, 0.5, -0.27], up: [0, 0.82, 0.57], fwd: [0, -0.57, 0.82], head: -25, ...both({ l: { p: [0.17, 0.1, 0] }, k: [0.4, 0, 1], f: [0.3, 0, 1] }) }
const squatUp = { ...stand, ...both({ l: { p: [0.17, 0.1, 0] }, k: [0.4, 0, 1], f: [0.3, 0, 1] }), p: [0, 0.875, 0] }
const REACH = both({ a: { d: [0.02, 0.05, 1], r: 0.95 } })
const BACK = both({ a: { d: [0.25, -0.5, -0.9], r: 0.95 } })
const AIR = both({ l: { d: [0.06, -1, -0.05], r: 0.98 }, f: [0.05, -0.8, 0.6] })

const lungeHips = { ...stand, ...both(HIPS) }
const lunge = { ...lungeHips, p: [0, 0.52, -0.38], lR: { p: [-0.1, TIPTOE, -0.82] }, fR: [0, -0.8, 0.5], kR: [0, -1, 0.7], up: [0, 1, 0.08], fwd: [0, -0.08, 1] }

const tabletop = { ...supine, ...both({ a: { d: [0, 1, 0], r: 0.98 }, e: [1, 0, -0.3], h: null, l: { p: [0.1, 0.52, -0.38] }, f: [0, 0.4, -1] }) }
const crunch = { ...supine, up: [0, 0.12, 1], fwd: [0, 1, -0.12], bend: 45, head: 20, ...both({ a: { h: [0.1, 0.1, -0.07] }, e: [1, 0.1, -0.2], h: [[-0.7, 0.6, 0], [0, -0.3, -1]] }) }

const hang = y => ({ ...stand, p: [0, y, 0], head: 0, ...both({ a: { p: [0.27, 2.245, -0.03] }, e: [1, -0.6, -0.1], h: [[0, 1, 0.1], [-1, 0, 0]], l: { d: [0.04, -1, -0.12], r: 0.97 }, k: [0, 0, 1], f: [0, -0.7, 0.7] }) })
const hangLow = hang(1.19), hangTop = { ...hang(1.69), p: [0, 1.69, -0.15], head: -8 }

const dip = (y, z) => ({ ...stand, p: [0, y, z], up: [0, 1, -0.06], fwd: [0, 0.06, 1], ...both({ a: { p: [0.23, 0.495, -0.04] }, e: [0.15, 0.1, -1], h: [[0.1, -0.25, 1], [-1, 0, 0.1]], l: { p: [0.1, 0.1, 0.83] }, k: [0, 1, 0.2], f: [0, 0.5, 1] }) })

const pikeTop = { ...stand, p: [0, 0.82, 0], up: [0, -0.55, 0.83], fwd: [0, -0.83, -0.55], head: 5, ...both({ a: { p: [0.25, WRIST, 0.62] }, e: [0.8, 0.1, -0.8], h: FLAT, l: { p: [0.1, TIPTOE, -0.42] }, k: [0, -0.3, 1], f: [0, -0.85, 0.5] }) }
const pikeLow = { ...pikeTop, p: [0, 0.78, 0.13], up: [0, -0.8, 0.6], fwd: [0, -0.6, -0.8], head: -15 }

const bridgeLow = { ...supine, ...both({ l: { p: [0.12, 0.1, -0.44] }, f: [0, 0, -1] }) }
const worlds = { ...stand, p: [0, 0.42, 0], up: [0, 0.22, 0.97], fwd: [0, -0.97, 0.22], aL: { p: [0.03, 0.12, 0.42] }, aR: { p: [-0.2, WRIST, 0.55] }, eL: [0.4, -1, 0], eR: [-0.6, 0, -1], hL: FLAT, hR: FLAT.map(flip), lL: { p: [0.2, 0.1, 0.4] }, lR: { p: [-0.1, TIPTOE, -0.74] }, kL: [0.3, 1, 0.3], kR: [0, -1, 0.2], fL: [0.1, 0, 1], fR: [0, -1, 0.2], head: -5 }
const worldsOpen = { ...worlds, twist: 70, aL: { d: [0.35, 1, 0], r: 0.98 }, hL: null, eL: [0, 0, -1], head: 0 }

const run = { ...stand, p: [0, 0.93, 0], lL: { p: [0.09, 0.56, 0.3] }, fL: [0, -0.3, 1], lR: { p: [-0.09, 0.14, -0.02] }, fR: [0, -0.3, 1], aL: { p: [0.24, 1.08, -0.02] }, aR: { p: [-0.18, 1.36, 0.27] }, eL: [0.3, 0, -1], eR: [-0.3, -1, -0.3] }
const runMid = { ...run, p: [0, 0.97, 0], lL: { p: [0.09, 0.3, 0.12] }, lR: { p: [-0.09, 0.3, 0.12] }, aL: { p: [0.23, 1.18, 0.14] }, aR: { p: [-0.23, 1.18, 0.14] } }

const climb = plank(ARM - 0.01), climbIn = { ...climb, lL: { p: [0.09, 0.25, -0.2] }, kL: [0.2, -0.2, 1], fL: [0, -0.8, 0.6] }

const kick = { ...quad, aL: { d: [0, 0.12, 1], r: 0.98 }, hL: null, lR: { d: [0, 0.05, -1], r: 0.98 }, fR: [0, -0.7, -0.7] }

const crouch = { ...stand, p: [0, 0.4, -0.12], up: [0, 0.3, 0.95], fwd: [0, -0.95, 0.3], head: -20, ...both({ a: { p: [0.22, WRIST, 0.46] }, e: [0.7, 0.2, -1], h: FLAT, l: { p: [0.14, 0.14, -0.05] }, k: [0.4, 0.4, 1], f: [0.2, -0.4, 1] }) }
const burpeePlank = r => plank(r, { x: 0.22, z0: -0.8 })

const jackOpen = { ...stand, p: [0, 0.84, 0], ...both({ l: { p: [0.36, 0.11, 0] }, a: { d: [0.4, 1, 0.05], r: 0.97 }, e: [1, 0, 0] }) }
const jackMid = { ...stand, p: [0, 0.94, 0], ...both({ l: { p: [0.22, 0.17, 0] }, f: [0.1, -0.5, 1], a: { d: [1, 0, 0.08], r: 0.97 }, e: [0, -1, -0.5] }) }

const circle = Array.from({ length: 9 }, (_, i) => {
  const t = i / 8 * Math.PI * 2
  return [i * 0.2, { ...stand, ...both({ a: { d: [1, 0.05 + 0.32 * Math.cos(t), 0.32 * Math.sin(t)], r: 0.98 }, e: [0, -1, -0.6] }) }]
})

const sideHold = y => ({
  ...stand, p: [0, y, 0], up: [0, (0.55 - y) / 0.533 * 0.98, 0.94], fwd: [1, 0, 0],
  aR: { p: [0.26, 0.045, 0.5] }, eR: [0, -1, 0], hR: [[1, 0, 0], [0, 0, -1]], aL: { d: [0, 1, 0], r: 0.98 }, eL: [-1, 0, 0], hL: null,
  lL: { p: [0, 0.17, -0.75] }, lR: { p: [0.02, 0.06, -0.75] }, kL: [1, 0, 0], kR: [1, 0, 0], fL: [1, 0, -0.1], fR: [1, 0, -0.1],
})
const elbows = drop => {
  const q = plank(0.29, { hands: 0, z0: -0.85 }), z = q.p[2] + q.up[2] * 0.533
  return { ...q, p: [0, q.p[1] - drop, q.p[2]], ...both({ a: { p: [0.17, 0.05, z + 0.27] }, e: [0.1, -1, -0.1] }) }
}
const split = { ...stand, ...both(HIPS), p: [0, 0.8, -0.1], lL: { p: [0.1, 0.1, 0.12] }, lR: { p: [-0.1, 0.52, -0.66] }, kR: [0, -1, 0.5], fR: [0, -0.15, -1], up: [0, 1, 0.1], fwd: [0, -0.1, 1] }
const flexor = { ...stand, ...both(HIPS), p: [0, 0.47, -0.02], lL: { p: [0.12, 0.1, 0.42] }, lR: { p: [-0.1, 0.07, -0.42] }, kR: [0, -1, 0.5], fR: [0, -0.1, -1] }

const MAT = { mat: true }
const FLOOR = { cam: 'floor' }, TALL = { cam: 'tall' }, LONG = { cam: 'long' }, STAND = { cam: 'stand' }
const box = (h, z, d = 0.5) => ({ box: { h, z, d } })

export const MOVES = {
  'jumping-jacks': { ...STAND, view: 0.25, ...loop([0, stand], [0.25, jackMid], [0.5, jackOpen], [0.75, jackMid], [1, stand]) },
  'arm-circles': { ...STAND, view: 0.5, ...loop(...circle) },
  'cat-cow': { ...FLOOR, ...MAT, ...loop([0, { ...quad, up: [0, 0.62, 0.78], fwd: [0, -0.78, 0.62], bend: 58, head: 35 }], [0.4, { ...quad, up: [0, 0.62, 0.78], fwd: [0, -0.78, 0.62], bend: 58, head: 35 }], [2, { ...quad, up: [0, -0.06, 1], fwd: [0, -1, -0.06], bend: -36, head: -35 }], [2.4, { ...quad, up: [0, -0.06, 1], fwd: [0, -1, -0.06], bend: -36, head: -35 }], [4, { ...quad, up: [0, 0.62, 0.78], fwd: [0, -0.78, 0.62], bend: 58, head: 35 }]) },
  'worlds-greatest': { ...TALL, ...MAT, view: 0.95, ...alternate(3, worlds, worldsOpen) },
  'high-knees': { ...STAND, view: 0.9, ...loop([0, run], [0.17, runMid], [0.34, mirror(run)], [0.51, mirror(runMid)], [0.68, run]) },
  'incline-push-up': { ...TALL, ...box(0.5, 0.25), ...pushUp({ hands: 0.5 }) },
  'knee-push-up': { ...FLOOR, ...MAT, ...pushUp({ knees: true, z0: -0.4 }) },
  'push-up': { ...FLOOR, ...MAT, ...pushUp() },
  'diamond-push-up': { ...FLOOR, ...MAT, view: 0.8, ...pushUp({ x: 0.065, dz: -0.07, e: [1, 0.1, -0.7], h: [[-0.6, 0, 0.8], [-0.8, 0, -0.6]] }) },
  'pike-push-up': { ...FLOOR, ...MAT, ...loop([0, pikeTop], [1.1, pikeLow], [1.3, pikeLow], [2.4, pikeTop]) },
  'decline-push-up': { ...FLOOR, ...box(0.42, -0.95), ...pushUp({ feet: 0.42 }) },
  'chair-dip': { ...TALL, ...box(0.45, -0.27), ...loop([0, dip(0.52, 0.13)], [1, dip(0.29, 0.16)], [1.2, dip(0.29, 0.16)], [2.2, dip(0.52, 0.13)]) },
  'squat': { ...STAND, view: 1, ...loop([0, squatUp], [1.1, { ...squatDown, ...REACH }], [1.3, { ...squatDown, ...REACH }], [2.3, squatUp], [2.6, squatUp]) },
  'jump-squat': { ...STAND, view: 1, ...loop([0, { ...squatDown, ...BACK }], [0.3, { ...squatUp, ...REACH }], [0.55, { ...squatUp, ...AIR, ...both({ a: { d: [0.2, 1, 0.3], r: 0.97 } }), p: [0, 1.16, 0] }], [0.8, { ...squatUp, ...REACH }], [1.2, { ...squatDown, ...BACK }], [1.5, { ...squatDown, ...BACK }]) },
  'reverse-lunge': { ...STAND, view: 1.1, ...alternate(2, lungeHips, lunge) },
  'split-squat': { ...STAND, view: 1.1, ...box(0.42, -0.85, 0.45), ...loop([0, split], [1.1, { ...split, p: [0, 0.52, -0.22] }], [1.3, { ...split, p: [0, 0.52, -0.22] }], [2.4, split]) },
  'glute-bridge': { ...FLOOR, ...MAT, ...loop([0, bridgeLow], [0.9, { ...bridgeLow, p: [0, 0.4, 0.07], up: [0, -0.52, 0.85], fwd: [0, 0.85, 0.52], head: 28 }], [1.5, { ...bridgeLow, p: [0, 0.41, 0.07], up: [0, -0.53, 0.85], fwd: [0, 0.85, 0.53], head: 28 }], [2.4, bridgeLow]) },
  'wall-sit': { ...STAND, view: 1.05, wall: -0.16, ...hold({ ...stand, p: [0, 0.5, 0], ...both({ l: { p: [0.13, 0.1, 0.4] }, a: { p: [0.17, 0.6, 0.3] }, e: [1, -0.3, -0.5], h: [[-0.1, 0, 1], [-1, 0, 0]] }) }, { ...stand, p: [0, 0.495, 0], bend: 2, ...both({ l: { p: [0.13, 0.1, 0.4] }, a: { p: [0.17, 0.6, 0.3] }, e: [1, -0.3, -0.5], h: [[-0.1, 0, 1], [-1, 0, 0]] }) }) },
  'plank': { ...FLOOR, ...MAT, ...hold(elbows(0), elbows(0.015)) },
  'side-plank': { ...TALL, ...MAT, view: 1.4, ...hold(sideHold(0.37), sideHold(0.355)) },
  'hollow-hold': { ...LONG, ...MAT, ...hold({ ...supine, up: [0, 0.1, 1], fwd: [0, 1, -0.1], bend: 32, head: 12, ...both({ a: { d: [0.12, 0.42, 1], r: 0.98 }, e: [1, 0, 0], h: null, l: { d: [0.04, 0.26, -1], r: 0.99 }, f: [0, 0.4, -1] }) }, { ...supine, up: [0, 0.1, 1], fwd: [0, 1, -0.1], bend: 34, head: 12, ...both({ a: { d: [0.12, 0.46, 1], r: 0.98 }, e: [1, 0, 0], h: null, l: { d: [0.04, 0.3, -1], r: 0.99 }, f: [0, 0.4, -1] }) }) },
  'dead-bug': { ...LONG, ...MAT, ...alternate(1.8, tabletop, { ...tabletop, aR: { d: [-0.05, 0.12, 1], r: 0.98 }, lL: { d: [0.05, 0.12, -1], r: 0.99 } }) },
  'leg-raise': { ...FLOOR, ...MAT, ...loop([0, { ...supine, ...both({ l: { d: [0.03, 0.08, -1], r: 0.99 }, f: [0, 0.5, -1] }) }], [1.3, { ...supine, ...both({ l: { d: [0.03, 1, -0.08], r: 0.99 }, f: [0, 1, 0.4] }) }], [1.5, { ...supine, ...both({ l: { d: [0.03, 1, -0.08], r: 0.99 }, f: [0, 1, 0.4] }) }], [3.2, { ...supine, ...both({ l: { d: [0.03, 0.08, -1], r: 0.99 }, f: [0, 0.5, -1] }) }]) },
  'mountain-climber': { ...FLOOR, ...MAT, ...loop([0, climbIn], [0.35, mirror(climbIn)], [0.7, climbIn]) },
  'bicycle-crunch': { ...LONG, ...MAT, view: 1.15, ...loop(...[0, 1, 2].flatMap(i => { const q = { ...crunch, twist: 38, lL: { p: [0.1, 0.5, -0.14] }, lR: { d: [-0.05, 0.22, -1], r: 0.97 }, fL: [0, 0.2, -1], fR: [0, 0.5, -1] }; const s = i % 2 ? mirror(q) : q; return i < 2 ? [[i, s], [i + 0.25, s]] : [[i, s]] })) },
  'superman': { ...LONG, ...MAT, ...loop([0, prone], [0.9, { ...prone, bend: -34, head: -10, ...both({ a: { d: [0.2, 0.3, 1], r: 0.98 }, l: { d: [0.1, 0.24, -1], r: 0.99 } }) }], [1.6, { ...prone, bend: -34, head: -10, ...both({ a: { d: [0.2, 0.3, 1], r: 0.98 }, l: { d: [0.1, 0.24, -1], r: 0.99 } }) }], [2.6, prone]) },
  'snow-angel': { ...LONG, ...MAT, view: 0.9, ...loop(...[[0, -1], [0.9, 0], [1.8, 1], [2.1, 1], [3, 0], [3.9, -1]].map(([t, z]) => [t, { ...prone, bend: -20, ...both({ a: { d: [z ? 0.28 : 1, 0.12, z], r: 0.98 } }) }])) },
  'bird-dog': { ...LONG, ...MAT, ...alternate(2, quad, kick) },
  'burpee': { cam: 'burpee', view: 1.1, ...loop([0, stand], [0.45, crouch], [0.75, burpeePlank(ARM - 0.02)], [1.05, burpeePlank(LOW)], [1.4, burpeePlank(ARM - 0.02)], [1.7, crouch], [2.1, { ...stand, ...AIR, ...both({ a: { d: [0.25, 1, 0.1], r: 0.97 } }), p: [0, 1.12, 0] }], [2.4, stand], [2.6, stand]) },
  'dead-hang': { cam: 'hang', bar: 2.32, view: 0.45, ...hold(hangLow, { ...hangLow, ...both({ l: { d: [0.04, -1, -0.06], r: 0.97 } }) }) },
  'negative-pull-up': { cam: 'hang', bar: 2.32, view: 0.6, ...loop([0, hangTop], [0.5, hangTop], [4.2, hangLow], [4.6, hangLow], [5.2, hangTop]) },
  'pull-up': { cam: 'hang', bar: 2.32, view: 0.6, ...loop([0, hangLow], [1, hangTop], [1.2, hangTop], [2.4, hangLow], [2.6, hangLow]) },
  'childs-pose': { ...FLOOR, ...MAT, ...hold(...[0, 1].map(i => ({ ...stand, p: [0, 0.25 - i * 0.01, -0.22], up: [0, 0.32, 0.95], fwd: [0, -0.95, 0.32], bend: 40, head: 12, ...both({ a: { p: [0.17, 0.05, 0.74 + i * 0.03] }, e: [1, 0.2, 0], h: FLAT, l: { p: [0.09, 0.07, -0.25] }, k: [0.35, -0.3, 1], f: [0, -0.1, -1] }) }))) },
  'cobra': { ...FLOOR, ...MAT, ...loop(...[[0, 0], [1.4, 1], [3, 1], [4.4, 0]].map(([t, u]) => [t, { ...prone, p: [0, 0.12, 0], up: [0, 0.3 * u, 1], fwd: [0, -1, 0.3 * u], bend: -55 * u, head: u ? 8 : -5, ...both({ a: { p: [0.24, WRIST, 0.4] }, e: [0.4, 0.6, -1], h: FLAT }) }])) },
  'hip-flexor': { ...STAND, ...MAT, view: 1.1, ...loop([0, flexor], [1.4, { ...flexor, p: [0, 0.4, 0.2] }], [3, { ...flexor, p: [0, 0.4, 0.2] }], [4.4, flexor]) },
}
