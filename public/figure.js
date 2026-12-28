import {
  ACESFilmicToneMapping, BoxGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Fog, GLTFLoader, Group, HemisphereLight,
  Matrix4, Mesh, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer,
} from '/vendor/three.js'
import { MOVES } from '/moves.js'

const V = a => new Vector3(...a)
const RAD = Math.PI / 180
const mix = (a, b, t) => a + (b - a) * t
const mixV = (a, b, t) => V(a).lerp(V(b), t)
const ease = t => t * t * (3 - 2 * t)
const X = V([1, 0, 0]), Y = V([0, 1, 0])

// Orthonormal frame with `main` exact and `hint` as close as possible.
function frame(main, hint) {
  const a = main.clone().normalize()
  let b = hint.clone().addScaledVector(a, -hint.dot(a))
  if (b.lengthSq() < 1e-6) b = (Math.abs(a.y) < 0.9 ? Y : X).clone().addScaledVector(a, -(Math.abs(a.y) < 0.9 ? a.y : a.x))
  b.normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(a, b, a.clone().cross(b)))
}
// Rotation taking the rest frame to the wanted frame.
const turn = (rest, main, hint) => frame(main, hint).multiply(rest.clone().invert())
const slerpDir = (a, b, t) => {
  const from = V(a).normalize(), to = V(b).normalize()
  return from.clone().applyQuaternion(new Quaternion().slerp(new Quaternion().setFromUnitVectors(from, to), t))
}

class Rig {
  constructor(model) {
    this.model = model
    this.bones = {}
    model.updateMatrixWorld(true)
    model.traverse(b => {
      if (!b.isBone) return
      this.bones[b.name.replace('Bip01_', '')] = b
      b.userData = { q: b.getWorldQuaternion(new Quaternion()), p: b.getWorldPosition(new Vector3()), local: b.quaternion.clone() }
    })
    this.fingers = Object.values(this.bones).filter(b => b.name.includes('Finger'))
    this.handTurn = {}
    const at = n => this.bones[n].userData.p
    const dir = (a, b) => at(b).clone().sub(at(a))
    this.rest = {}
    for (const s of ['L', 'R']) {
      const down = dir(`${s}_Calf`, `${s}_Foot`), toe = dir(`${s}_Foot`, `${s}_Toe0`).setY(0)
      this.rest[s] = {
        upperArm: frame(dir(`${s}_UpperArm`, `${s}_Forearm`), V([0, 0, -1])), foreArm: frame(dir(`${s}_Forearm`, `${s}_Hand`), V([0, 0, -1])),
        hand: frame(dir(`${s}_Hand`, `${s}_Finger2`), dir(`${s}_Hand`, `${s}_Finger0`)),
        thigh: frame(dir(`${s}_Thigh`, `${s}_Calf`), V([0, 0, 1])), calf: frame(down, V([0, 0, 1])), foot: frame(toe, Y),
        arm: [dir(`${s}_UpperArm`, `${s}_Forearm`).length(), dir(`${s}_Forearm`, `${s}_Hand`).length()],
        leg: [dir(`${s}_Thigh`, `${s}_Calf`).length(), dir(`${s}_Calf`, `${s}_Foot`).length()],
      }
    }
  }
  setWorld(name, q) {
    const b = this.bones[name]
    b.quaternion.copy(b.parent.getWorldQuaternion(new Quaternion()).invert().multiply(q))
    b.updateWorldMatrix(false, true)
  }
  rotate(name, delta) { this.setWorld(name, delta.clone().multiply(this.bones[name].userData.q)) }
  pos(name) { return this.bones[name].getWorldPosition(new Vector3()) }

  target(spec, joint, lengths, body) {
    if (spec.p) return V(spec.p)
    if (spec.d) return joint.clone().addScaledVector(V(spec.d).normalize(), spec.r * (lengths[0] + lengths[1]))
    if (spec.b) return V(spec.b).applyQuaternion(body).add(this.pos('Pelvis'))
    return V(spec.h).applyQuaternion(this.headTurn).add(this.pos('Head'))
  }
  limb(side, names, kind, sa, sb, t, pole, body) {
    const rest = this.rest[side], len = rest[kind], joint = this.pos(`${side}_${names[0]}`)
    const goal = sa.d && sb.d
      ? joint.clone().addScaledVector(slerpDir(sa.d, sb.d, t), mix(sa.r, sb.r, t) * (len[0] + len[1]))
      : this.target(sa, joint, len, body).lerp(this.target(sb, joint, len, body), t)
    const to = goal.sub(joint), dist = Math.min(Math.max(to.length(), 0.12), (len[0] + len[1]) * 0.999)
    const dir = to.normalize()
    const bendDir = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize()
    const cos = (len[0] ** 2 + dist ** 2 - len[1] ** 2) / (2 * len[0] * dist)
    const upper = dir.clone().multiplyScalar(cos).addScaledVector(bendDir, Math.sqrt(Math.max(0, 1 - cos * cos)))
    const lower = dir.clone().multiplyScalar(dist).addScaledVector(upper, -len[0]).normalize()
    const [ru, rl] = kind === 'arm' ? [rest.upperArm, rest.foreArm] : [rest.thigh, rest.calf]
    this.rotate(`${side}_${names[0]}`, turn(ru, upper, bendDir))
    const lowerTurn = turn(rl, lower, bendDir)
    this.rotate(`${side}_${names[1]}`, lowerTurn)
    return { lower, bendDir, lowerTurn }
  }

  // Pose between keyframes a and b. Assumes the model root has no rotation.
  apply(a, b, t) {
    const bodyOf = q => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(V(q.up).cross(V(q.fwd)).normalize(), V(q.up).normalize(), V(q.up).cross(V(q.fwd)).cross(V(q.up)).normalize()))
    const body = bodyOf(a).slerp(bodyOf(b), t)
    const n = k => mix(a[k], b[k], t)
    const pelvis = this.bones.Pelvis
    this.rotate('Pelvis', body)
    pelvis.position.copy(pelvis.parent.worldToLocal(mixV(a.p, b.p, t)))
    pelvis.updateWorldMatrix(false, true)

    let q = body.clone()
    const bend = new Quaternion().setFromAxisAngle(X, n('bend') / 3 * RAD), twist = new Quaternion().setFromAxisAngle(Y, n('twist') / 3 * RAD)
    for (const s of ['Spine', 'Spine1', 'Spine2']) { q = q.multiply(bend).multiply(twist); this.rotate(s, q) }
    const nod = new Quaternion().setFromAxisAngle(X, n('head') / 2 * RAD)
    this.rotate('Neck', q.multiply(nod))
    this.rotate('Head', q.multiply(nod))
    this.headTurn = q
    for (const s of ['L', 'R']) this.rotate(`${s}_Clavicle`, this.shrug(s, a, b, t))

    for (const s of ['L', 'R']) {
      const arm = this.limb(s, ['UpperArm', 'Forearm'], 'arm', a['a' + s], b['a' + s], t, mixV(a['e' + s], b['e' + s], t), body)
      const handTurn = h => h ? turn(this.rest[s].hand, V(h[0]), V(h[1])) : arm.lowerTurn.clone()
      this.handTurn[s] = handTurn(a['h' + s]).slerp(handTurn(b['h' + s]), t)
      this.rotate(`${s}_Hand`, this.handTurn[s])

      const leg = this.limb(s, ['Thigh', 'Calf'], 'leg', a['l' + s], b['l' + s], t, mixV(a['k' + s], b['k' + s], t), body)
      const front = leg.bendDir.clone().addScaledVector(leg.lower, -leg.bendDir.dot(leg.lower))
      const side = leg.lower.clone().negate().cross(front)
      const toe = slerpDir(a['f' + s], b['f' + s], t)
      const foot = turn(this.rest[s].foot, toe, toe.clone().cross(side))
      this.rotate(`${s}_Foot`, foot)
      // Toes stay flat on the floor when the heel is up.
      const low = Math.max(0, Math.min(1, (0.26 - this.pos(`${s}_Foot`).y) / 0.06))
      const tuck = low * Math.max(0, Math.min(1, (-toe.y - 0.3) / 0.4))
      this.rotate(`${s}_Toe0`, new Quaternion().setFromAxisAngle(side.normalize(), -tuck * 75 * RAD).multiply(foot))
    }
  }
  // Curl the fingers over the pull-up bar.
  grip() {
    for (const s of ['L', 'R']) for (const f of [1, 2, 3, 4]) ['', 1, 2].forEach((j, i) => {
      const b = this.bones[`${s}_Finger${f}${j}`]
      this.setWorld(b.name.replace('Bip01_', ''), new Quaternion().setFromAxisAngle(X, [60, 125, 175][i] * RAD).multiply(this.handTurn[s]).multiply(b.userData.q))
    })
  }
  relax() { for (const b of this.fingers) b.quaternion.copy(b.userData.local) }

  // Raise the collarbone with an overhead arm so the shoulder does not collapse.
  shrug(s, a, b, t) {
    const chest = this.headTurn && this.bones.Spine2.getWorldQuaternion(new Quaternion()).multiply(this.bones.Spine2.userData.q.clone().invert())
    const shoulder = this.pos(`${s}_UpperArm`), len = this.rest[s].arm
    const toHand = this.target(a['a' + s], shoulder, len, chest).lerp(this.target(b['a' + s], shoulder, len, chest), t).sub(shoulder).normalize()
    const lift = Math.max(0, toHand.dot(Y.clone().applyQuaternion(chest)))
    return chest.clone().multiply(new Quaternion().setFromAxisAngle(V([0, 0, 1]), (s === 'L' ? 1 : -1) * lift * 24 * RAD))
  }
}

const CAMS = {
  floor: { at: [0, 0.42, -0.05], size: [2.25, 1.3], view: 1.25, tilt: 0.2 },
  tall: { at: [0, 0.68, -0.1], size: [2, 1.75], view: 1.25, tilt: 0.14 },
  long: { at: [0, 0.4, 0.1], size: [2.6, 1.3], view: 1.25, tilt: 0.2 },
  burpee: { at: [0, 0.98, -0.1], size: [2.1, 2.2], view: 1, tilt: 0.12 },
  stand: { at: [0, 0.98, -0.05], size: [1.45, 2.15], view: 0.8, tilt: 0.12 },
  hang: { at: [0, 1.28, 0], size: [1.6, 2.75], view: 0.5, tilt: 0.04 },
}

export class Figure {
  static async create(host) {
    const { scene } = await new GLTFLoader().loadAsync('/athlete.glb')
    return new Figure(host, scene)
  }
  constructor(host, model) {
    this.host = host
    const r = this.renderer = new WebGLRenderer({ antialias: true })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.toneMapping = ACESFilmicToneMapping
    r.toneMappingExposure = 1.15
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFSoftShadowMap
    r.domElement.setAttribute('role', 'img')
    host.append(r.domElement)

    const scene = this.scene = new Scene()
    scene.background = new Color('#3b3f45')
    scene.fog = new Fog('#3b3f45', 6, 12)
    scene.add(new HemisphereLight('#dfe8f2', '#5a4a3c', 2.1))
    const key = new DirectionalLight('#fff1de', 3.4)
    key.position.set(2.5, 4, 2.5)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.6, bottom: -1.5 })
    key.shadow.bias = -0.0005
    key.shadow.normalBias = 0.02
    const rim = new DirectionalLight('#9fc0ea', 1.8)
    rim.position.set(-3, 2.5, -2)
    scene.add(key, rim)

    const mesh = (geo, color, rough = 0.85) => { const m = new Mesh(geo, new MeshStandardMaterial({ color, roughness: rough })); m.receiveShadow = true; scene.add(m); return m }
    mesh(new CircleGeometry(14, 48), '#4d5259').rotation.x = -Math.PI / 2
    this.mat = mesh(new BoxGeometry(0.78, 0.012, 2.1), '#17191c')
    this.box = mesh(new BoxGeometry(0.75, 1, 1), '#c27a43')
    this.wall = mesh(new BoxGeometry(2.2, 2.4, 0.08), '#6a7078')
    this.bar = new Group()
    const steel = new MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.35, metalness: 0.6 })
    const rail = new Mesh(new CylinderGeometry(0.016, 0.016, 1.3, 16), steel)
    rail.rotation.z = Math.PI / 2
    this.bar.add(rail)
    for (const x of [-0.65, 0.65]) { const post = new Mesh(new CylinderGeometry(0.025, 0.025, 2.4, 16), steel); post.position.set(x, -1.18, 0); this.bar.add(post) }
    scene.add(this.bar)
    for (const o of [this.box, rail]) o.castShadow = true

    model.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false } })
    scene.add(model)
    this.rig = new Rig(model)
    this.camera = new PerspectiveCamera(28, 1, 0.1, 30)
    this.spin = 0
    this.time = 0

    let from
    host.addEventListener('pointerdown', e => { from = e.clientX - this.spin * 120; host.setPointerCapture(e.pointerId) })
    host.addEventListener('pointermove', e => { if (from != null) { this.spin = (e.clientX - from) / 120; this.draw() } })
    for (const n of ['pointerup', 'pointercancel']) host.addEventListener(n, () => { from = null })
    new ResizeObserver(() => this.draw()).observe(host)
  }
  show(id) {
    const m = this.move = MOVES[id]
    this.time = 0
    this.spin = 0
    this.rig.relax()
    this.renderer.domElement.setAttribute('aria-label', `3D demo of ${id.replaceAll('-', ' ')}`)
    this.mat.visible = !!m.mat
    this.bar.visible = !!m.bar
    this.wall.visible = m.wall != null
    this.box.visible = !!m.box
    if (m.bar) this.bar.position.y = m.bar
    if (m.wall != null) this.wall.position.set(0, 1.2, m.wall - 0.04)
    if (m.box) { this.box.scale.set(1, m.box.h, m.box.d); this.box.position.set(0, m.box.h / 2, m.box.z) }
    this.draw()
  }
  play() {
    if (this.raf) return
    let last = performance.now()
    const step = now => {
      this.raf = requestAnimationFrame(step)
      this.time += Math.min(0.1, (now - last) / 1000)
      last = now
      this.draw()
    }
    this.raf = requestAnimationFrame(step)
  }
  pause() { cancelAnimationFrame(this.raf); this.raf = null }
  draw() {
    const m = this.move, w = this.host.clientWidth, h = this.host.clientHeight
    if (!m || !w || !h) return
    const at = this.time % m.secs
    const i = Math.max(1, m.keys.findIndex(k => k.t > at)), a = m.keys[i - 1], b = m.keys[i]
    this.rig.apply(a.q, b.q, ease((at - a.t) / (b.t - a.t)))
    if (m.bar) this.rig.grip()

    const c = CAMS[m.cam], cam = this.camera, aspect = w / h
    if (this.w !== w || this.h !== h) { this.renderer.setSize(w, h); cam.aspect = aspect; cam.updateProjectionMatrix(); this.w = w; this.h = h }
    const [width, height] = c.size, half = Math.tan(cam.fov / 2 * RAD)
    const dist = Math.max(height / 2 / half, width / 2 / half / aspect) + 0.35
    const angle = (m.view ?? c.view) - this.spin
    cam.position.set(Math.sin(angle) * Math.cos(c.tilt), Math.sin(c.tilt), Math.cos(angle) * Math.cos(c.tilt)).multiplyScalar(dist).add(V(c.at))
    cam.lookAt(V(c.at))
    this.renderer.render(this.scene, cam)
  }
}
