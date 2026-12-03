import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import URDFLoader from 'urdf-loader';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const wrap = document.getElementById('v3d');
const status = document.getElementById('v3s');
const AIR = '#7fb2d9';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
wrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
camera.position.set(2.6, 1.05, 1.1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.68, 0);
controls.enableDamping = true;
controls.minDistance = 1.2; controls.maxDistance = 5;
controls.maxPolarAngle = Math.PI * 0.52;

scene.add(new THREE.HemisphereLight(0xffffff, 0xb9a587, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2.5, 4, 2); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 2, bottom: -1, near: 0.5, far: 10 });
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-2, 1.5, -2); scene.add(fill);
const ground = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.ShadowMaterial({ opacity: 0.18 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const pivot = new THREE.Group(); scene.add(pivot);
let robot = null, rest = {}, garments = [], mode = 'dance', t0 = performance.now(), outfitKey = 'jozeN';

const resize = () => {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
};
new ResizeObserver(resize).observe(wrap);

/* materiali */
const fabric = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0, side: THREE.DoubleSide, ...o });
const meshTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'); g.fillStyle = AIR;
  for (let y = 2; y < 32; y += 6) for (let x = 2 + (y % 12 ? 3 : 0); x < 32; x += 6) { g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 3); return t;
})();
const meshMat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: meshTex, transparent: true, opacity: 0.95, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.9 });
/* tkanina z zračnimi conami ob straneh */
const ventTex = c => {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 256, 128);
  g.fillStyle = AIR;
  for (const cx of [0, 128, 256]) for (let y = 14; y < 80; y += 5) for (let x = cx - 14; x < cx + 14; x += 5) { g.beginPath(); g.arc(x, y, 1.3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
};

const W = name => { const v = new THREE.Vector3(); robot.links[name].getWorldPosition(v); return v; };

const tube = (a, b, r1, r2, mat, link, seg = 20) => {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, seg, 1, true), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  add(m, link); return m;
};
const add = (m, link) => {
  m.castShadow = true; scene.add(m); m.updateMatrixWorld(true);
  robot.links[link].attach(m); garments.push(m);
};
const shorten = (a, b, s0, s1) => { const d = new THREE.Vector3().subVectors(b, a).normalize(); return [a.clone().addScaledVector(d, s0), b.clone().addScaledVector(d, -s1)]; };

const ownBox = name => { const vis = robot.links[name].children.find(c => c.isURDFVisual); return new THREE.Box3().setFromObject(vis || robot.links[name]); };
function measure() {
  const r = {};
  for (const n of ['pelvis', 'torso_link', 'left_shoulder_pitch_link', 'right_shoulder_pitch_link', 'left_elbow_link', 'right_elbow_link', 'left_wrist_roll_rubber_hand', 'right_wrist_roll_rubber_hand', 'left_hip_roll_link', 'right_hip_roll_link', 'left_knee_link', 'right_knee_link', 'left_ankle_pitch_link', 'right_ankle_pitch_link', 'left_ankle_roll_link', 'right_ankle_roll_link', 'mid360_link']) r[n] = W(n);
  r.head = new THREE.Box3().setFromObject(robot.links.head_link);
  if (r.head.isEmpty()) { const m = r.mid360_link; r.head = new THREE.Box3(new THREE.Vector3(m.x - 0.12, m.y - 0.13, m.z - 0.07), new THREE.Vector3(m.x + 0.02, m.y + 0.01, m.z + 0.07)); }
  r.lat = new THREE.Vector3().subVectors(r.left_shoulder_pitch_link, r.right_shoulder_pitch_link);
  const shY = (r.left_shoulder_pitch_link.y + r.right_shoulder_pitch_link.y) / 2, lo = r.torso_link.y - 0.02, v = new THREE.Vector3();
  const tb = new THREE.Box3();
  for (const m of robot.links.torso_link.children) if (!m.isURDFLink && !m.isURDFJoint) m.traverse(c => { if (c.isMesh) { const pa = c.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(c.matrixWorld); if (v.y > lo && v.y < shY + 0.02) tb.expandByPoint(v); } } });
  r.torsoBox = tb;
  for (const s of ['left', 'right']) {
    const el = r[s + '_elbow_link'], hb = new THREE.Box3().setFromObject(robot.links[s + '_wrist_roll_rubber_hand']);
    const d = new THREE.Vector3().subVectors(hb.getCenter(new THREE.Vector3()), el).normalize();
    let far = 0; robot.links[s + '_wrist_roll_rubber_hand'].traverse(c => { if (c.isMesh) { const pa = c.geometry.attributes.position; for (let i = 0; i < pa.count; i += 3) { v.fromBufferAttribute(pa, i).applyMatrix4(c.matrixWorld); far = Math.max(far, v.clone().sub(el).dot(d)); } } });
    r[s + '_forearmEnd'] = el.clone().addScaledVector(d, Math.max(0.08, far - 0.1));
  }
  return r;
}

/* oblačila */
function build(o) {
  for (const g of garments) { g.parent && g.parent.remove(g); g.geometry.dispose(); }
  garments = [];
  if (!robot) return;
  const R = rest;
  const shY = (R.left_shoulder_pitch_link.y + R.right_shoulder_pitch_link.y) / 2;
  let cx = (R.left_shoulder_pitch_link.x + R.right_shoulder_pitch_link.x) / 2 - 0.012;
  const halfW = R.lat.length() / 2;
  const waistY = R.torso_link.y - 0.03, hipY = (R.left_hip_roll_link.y + R.right_hip_roll_link.y) / 2;
  const tb = R.torsoBox, tc = tb.getCenter(new THREE.Vector3()), ts = tb.getSize(new THREE.Vector3());
  const rx = ts.x / 2 * 1.16 + 0.01, rz = ts.z / 2 * 1.16 + 0.01;

  cx = tc.x;
  if (o.top) {
    const top = shY + 0.035, bot = o.short ? waistY + 0.03 : waistY - 0.04;
    const tex = o.vent === false ? null : ventTex(o.top);
    const mat = fabric(tex ? 0xffffff : o.top, tex ? { map: tex } : {});
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.88, top - bot, 40, 1, true), mat);
    body.scale.set(rx, 1, rz); body.position.set(cx, (top + bot) / 2, 0); add(body, 'torso_link');
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), fabric(o.top));
    cap.scale.set(rx, 0.045, rz); cap.position.set(cx, top, 0); add(cap, 'torso_link');
    if (o.vest) { const v = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.95, top - bot - 0.06, 40, 1, true, Math.PI * 0.2, Math.PI * 1.6), fabric(o.vest)); v.scale.set(rz + 0.006, 1, rx + 0.006); v.position.set(cx, (top + bot) / 2 - 0.02, 0); v.rotation.y = Math.PI / 2; add(v, 'torso_link'); }
    if (o.collar) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 8, 24), fabric(o.collar)); c.rotation.x = Math.PI / 2; c.position.set(cx + 0.012, top + 0.03, 0); add(c, 'torso_link'); }
    if (o.hood) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.026, 10, 24, Math.PI), fabric(o.top)); h.rotation.set(Math.PI / 2, 0, Math.PI / 2); h.position.set(cx - 0.03, top + 0.035, 0); add(h, 'torso_link'); }
    if (o.sleeves) {
      for (const s of ['left', 'right']) {
        const sh = R[s + '_shoulder_pitch_link'], el = R[s + '_elbow_link'], wr = R[s + '_forearmEnd'];
        const out = R.lat.clone().normalize().multiplyScalar(s === 'left' ? 0.02 : -0.02);
        const a = sh.clone().add(out);
        if (o.sleeves === 'short') { const [p, q] = shorten(a, el, -0.02, 0.07); tube(p, q, 0.058, 0.054, fabric(o.top), s + '_shoulder_yaw_link'); continue; }
        const [p, q] = shorten(a, el, -0.02, 0.035); tube(p, q, 0.056, 0.05, fabric(o.top), s + '_shoulder_yaw_link');
        const [p2, q2] = shorten(el, wr, 0.035, 0); tube(p2, q2, 0.046, 0.04, fabric(o.top), s + '_wrist_roll_rubber_hand');
        const dU = new THREE.Vector3().subVectors(el, a).normalize(), dF = new THREE.Vector3().subVectors(wr, el).normalize();
        tube(el.clone().addScaledVector(dU, -0.036), el.clone().addScaledVector(dF, 0.036), 0.052, 0.047, meshMat(), s + '_elbow_link');
      }
    }
  }
  if (o.bow) {
    for (const k of [-1, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.034, 3), fabric(o.bow)); c.rotation.set(Math.PI / 2 * k, 0, 0); c.position.set(cx + rx * 0.62, shY + 0.07, k * 0.018); add(c, 'torso_link'); }
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), fabric(o.bow)); k.position.set(cx + rx * 0.66, shY + 0.07, 0); add(k, 'torso_link');
  }
  if (o.ribbon) {
    const k = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.005, 6, 12), fabric(o.ribbon)); k.position.set(cx + rx * 0.66, shY + 0.07, 0); k.rotation.y = Math.PI / 2; add(k, 'torso_link');
    for (const s of [-1, 1]) { const tl = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.06, 0.012), fabric(o.ribbon)); tl.position.set(cx + rx * 0.7, shY + 0.035, s * 0.01); tl.rotation.x = s * 0.25; add(tl, 'torso_link'); }
  }
  if (o.leo) {
    const top = shY + 0.02, bot = hipY - 0.02;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.85, top - bot, 40, 1, true), fabric(o.leo));
    body.scale.set(rx * 0.86, 1, rz * 0.72); body.position.set(cx, (top + bot) / 2, 0); add(body, 'torso_link');
    for (let i = 0; i < 5; i++) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.11 + i * 0.006, 0.2 + i * 0.012, 0.03, 48, 1, true), fabric(0xffffff, { transparent: true, opacity: 0.6 })); ring.position.set(R.pelvis.x, hipY + 0.01 - i * 0.012, 0); add(ring, 'pelvis'); }
  }
  if (o.pants || o.skirt) {
    const top = waistY + 0.01, bot = hipY - 0.07;
    const hip = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, top - bot, 40, 1, true), fabric(o.pants || o.skirt));
    hip.scale.set(0.085, 1, rz + 0.012); hip.position.set(R.pelvis.x, (top + bot) / 2, 0); add(hip, 'pelvis');
  }
  if (o.pants) {
    for (const s of ['left', 'right']) {
      const hp = R[s + '_hip_roll_link'], kn = R[s + '_knee_link'], an = R[s + '_ankle_pitch_link'];
      const L = new THREE.Vector3().subVectors(kn, hp).length();
      if (o.legs === 'short') { const tb2 = ownBox(s + '_hip_yaw_link'), c2 = tb2.getCenter(new THREE.Vector3()), z2 = tb2.getSize(new THREE.Vector3()); const rT = Math.min(Math.max(z2.x, z2.z) / 2 * 1.06 + 0.008, 0.092); tube(new THREE.Vector3(c2.x, hp.y + 0.03, c2.z), new THREE.Vector3(c2.x, hp.y - L * 0.55, c2.z), rT, rT * 0.95, fabric(o.pants), s + '_hip_yaw_link'); continue; }
      const tb2 = ownBox(s + '_hip_yaw_link'), c2 = tb2.getCenter(new THREE.Vector3()), z2 = tb2.getSize(new THREE.Vector3());
      const rT = Math.min(Math.max(z2.x, z2.z) / 2 * 1.02 + 0.006, 0.086);
      tube(new THREE.Vector3(c2.x, hp.y + 0.03, c2.z), new THREE.Vector3(c2.x, kn.y + 0.045, c2.z), rT, rT * 0.9, fabric(o.pants), s + '_hip_yaw_link');
      { const kb = ownBox(s + '_knee_link'), kc = kb.getCenter(new THREE.Vector3()), ks = kb.getSize(new THREE.Vector3()); const rK = Math.max(ks.x, ks.z) / 2 * 1.08 + 0.01; tube(new THREE.Vector3(kc.x, kn.y + 0.05, kc.z), new THREE.Vector3(kc.x, kn.y - 0.05, kc.z), rK, rK, meshMat(), s + '_knee_link'); }
      const sb = ownBox(s + '_knee_link'), sc = sb.getCenter(new THREE.Vector3()), ss = sb.getSize(new THREE.Vector3());
      const rS = Math.max(ss.x, ss.z) / 2 * 1.05 + 0.008;
      tube(new THREE.Vector3(sc.x, kn.y - 0.045, sc.z), new THREE.Vector3(sc.x, an.y + 0.03, sc.z), rS, rS * 0.85, fabric(o.pants), s + '_knee_link');
    }
  }
  if (o.skirt) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(rz + 0.015, rz + 0.075, 0.2, 48, 1, true), fabric(o.skirt));
    sk.scale.set(0.085 / (rz + 0.015) * 1.1, 1, 1); sk.position.set(R.pelvis.x, hipY - 0.06, 0); add(sk, 'pelvis');
  }
  if (o.shoes) for (const s of ['left', 'right']) {
    const b = new THREE.Box3().setFromObject(robot.links[s + '_ankle_roll_link']); const c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3());
    const sh = new THREE.Mesh(new THREE.BoxGeometry(z.x + 0.012, z.y * 0.55, z.z + 0.012), fabric(o.shoes)); sh.position.set(c.x, b.min.y + z.y * 0.27, c.z); add(sh, s + '_ankle_roll_link');
    const sole = new THREE.Mesh(new THREE.BoxGeometry(z.x + 0.016, 0.012, z.z + 0.016), fabric(0xffffff)); sole.position.set(c.x, b.min.y + 0.004, c.z); add(sole, s + '_ankle_roll_link');
  }
  if (o.wig) wig(o.wig, o.hair, o.band);
}

function wig(style, color, band) {
  const b = rest.head, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const m = fabric(color, { roughness: 0.7 });
  const sx = s.x / 2 + 0.012, sy = s.y / 2 + 0.012, sz = s.z / 2 + 0.012;
  const piece = (ph0, phl, th0, thl) => { const g = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, ph0, phl, th0, thl), m); g.scale.set(sx, sy, sz); g.position.copy(c); add(g, 'torso_link'); return g; };
  const crown = 0.42;
  piece(0, Math.PI * 2, crown, 0.55);
  const back = Math.PI + 1.0, bl = Math.PI * 2 - 2.0;
  if (style === 'short') piece(back, bl, crown + 0.5, 0.45);
  if (style === 'bob') { piece(back, bl, crown + 0.5, 1.45); }
  if (style === 'pony') {
    piece(back, bl, crown + 0.5, 0.7);
    const p = new THREE.CatmullRomCurve3([new THREE.Vector3(c.x - sx * 0.95, c.y + sy * 0.55, 0), new THREE.Vector3(c.x - sx * 1.35, c.y + sy * 0.2, 0), new THREE.Vector3(c.x - sx * 1.3, c.y - sy * 0.8, 0), new THREE.Vector3(c.x - sx * 1.1, c.y - sy * 1.5, 0)]);
    const t = new THREE.Mesh(new THREE.TubeGeometry(p, 24, 0.016, 10), m); add(t, 'torso_link');
  }
  if (band) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), fabric(band)); r.scale.set(sx + 0.002, sz + 0.002, 0.25); r.rotation.x = Math.PI / 2; r.position.set(c.x, c.y + sy * 0.5, c.z); add(r, 'torso_link');
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.006, 24, 1, false, -Math.PI / 2, Math.PI), fabric(band)); brim.position.set(c.x + sx * 0.75, c.y + sy * 0.5, c.z); add(brim, 'torso_link');
  }
}

export const OUTFITS = {
  jozeN: { top: '#ffffff', sleeves: 'long', cuff: '#ffffff', collar: '#ffffff', bow: '#0b0b0c', pants: '#151515', shoes: '#0b0b0c', wig: 'short', hair: '#5a3d28' },
  jozeV: { top: '#ffffff', sleeves: 'long', collar: '#ffffff', bow: '#0b0b0c', vest: '#151515', pants: '#151515', shoes: '#0b0b0c', wig: 'short', hair: '#9a9690' },
  sportJ: { top: '#151515', sleeves: 'short', pants: '#151515', legs: 'short', shoes: '#ffffff', wig: 'short', hair: '#5a3d28', band: '#151515' },
  casualJ: { top: '#d8c9b0', sleeves: 'long', hood: 1, pants: '#8a7a5f', legs: 'short', wig: 'short', hair: '#5a3d28' },
  tonkaN: { top: '#ffffff', sleeves: 'long', collar: '#ffffff', ribbon: '#0b0b0c', skirt: '#151515', shoes: '#0b0b0c', wig: 'bob', hair: '#6b4630' },
  sportT: { top: '#151515', sleeves: 'short', skirt: '#151515', shoes: '#ffffff', wig: 'pony', hair: '#6b4630' },
  casualT: { top: '#d8c9b0', sleeves: 'short', skirt: '#8a7a5f', wig: 'bob', hair: '#b8925a' },
  ballet: { leo: '#ffffff', wig: 'pony', hair: '#6b4630' }
};

/* gib */
const setJ = (n, v) => robot.joints[n] && robot.joints[n].setJointValue(v);
const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
function pose(t) {
  if (!robot || rest.footY === undefined) return;
  let crouch = 0, tuck = 0, arms = 0, sway = 0, flipA = 0, lift = 0;
  if (mode === 'dance') {
    crouch = 0.18 + 0.14 * Math.sin(t * 4.2);
    sway = 0.22 * Math.sin(t * 2.1);
    arms = 1;
  } else if (mode === 'flip') {
    const T = (t % 3.2);
    if (T < 0.55) { crouch = 0.6 * ease(T / 0.55); }
    else if (T < 1.45) { const u = (T - 0.55) / 0.9; flipA = Math.PI * 2 * ease(u); lift = Math.sin(Math.PI * u) * 0.38; tuck = Math.sin(Math.PI * u); crouch = 0.6 * (1 - ease(u * 3)); }
    else if (T < 2.0) { const u = (T - 1.45) / 0.55; crouch = 0.55 * Math.sin(Math.PI * u); }
  }
  const k = crouch + tuck * 1.1;
  for (const s of ['left', 'right']) {
    const sg = s === 'left' ? 1 : -1;
    setJ(s + '_hip_pitch_joint', -k * 1.0 - tuck * 0.6);
    setJ(s + '_knee_joint', k * 2.0);
    setJ(s + '_ankle_pitch_joint', -k * 1.0 + tuck * 0.4);
    setJ(s + '_hip_roll_joint', 0);
    if (mode === 'dance') {
      setJ(s + '_shoulder_pitch_joint', -0.9 * Math.sin(t * 2.1 + (sg > 0 ? 0 : Math.PI)) - 0.3);
      setJ(s + '_shoulder_roll_joint', sg * (0.35 + 0.25 * Math.sin(t * 4.2)));
      setJ(s + '_elbow_joint', 0.9 + 0.4 * Math.sin(t * 4.2 + 1));
    } else if (mode === 'flip') {
      setJ(s + '_shoulder_pitch_joint', -2.2 * ease((t % 3.2) / 0.55) * (1 - ease(((t % 3.2) - 1.3) / 0.6)) - 0.1);
      setJ(s + '_shoulder_roll_joint', sg * 0.15);
      setJ(s + '_elbow_joint', 0.4);
    } else {
      setJ(s + '_shoulder_pitch_joint', 0.1); setJ(s + '_shoulder_roll_joint', sg * 0.12); setJ(s + '_elbow_joint', 0.5);
    }
  }
  setJ('waist_yaw_joint', sway);
  pivot.rotation.z = flipA;
  pivot.position.y = 0;
  scene.updateMatrixWorld(true);
  if (!flipA) {
    const fy = Math.min(W('left_ankle_roll_link').y, W('right_ankle_roll_link').y);
    pivot.position.y = rest.footY - fy;
  } else pivot.position.y = lift;
}

function loop(now) {
  const t = window.__ft !== undefined ? window.__ft : (now - t0) / 1000;
  pose(t);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

export function setOutfit(k) { outfitKey = k; const keep = mode; mode = 'stand'; pose(0); restPose(); build(OUTFITS[k]); mode = keep; }
export function setMode(m) { mode = m; t0 = performance.now(); }
function restPose() { for (const j in robot.joints) if (robot.joints[j].jointType !== 'fixed') robot.joints[j].setJointValue(0); pivot.rotation.z = 0; pivot.position.set(0, 0, 0); robot.updateMatrixWorld(true); }

/* sličice za kartice */
async function thumbs() {
  const tr = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  tr.setSize(360, 504); tr.outputColorSpace = THREE.SRGBColorSpace; tr.shadowMap.enabled = true;
  const cam = new THREE.PerspectiveCamera(28, 360 / 504, 0.05, 20);
  cam.position.set(2.7, 0.85, 0.75); cam.lookAt(0, 0.64, 0);
  const keep = mode; mode = 'stand';
  for (const img of document.querySelectorAll('img[data-o]')) {
    const k = img.dataset.o; if (!OUTFITS[k]) continue;
    restPose(); build(OUTFITS[k]); pose(0);
    tr.render(scene, cam);
    img.src = tr.domElement.toDataURL('image/png');
    img.closest('.pl')?.classList.add('has3d');
    await new Promise(r => setTimeout(r, 0));
  }
  tr.dispose(); mode = keep; restPose(); build(OUTFITS[outfitKey]);
}

const loader = new URDFLoader();
const mgr = new THREE.LoadingManager();
loader.manager = mgr;
let got = 0;
mgr.onProgress = (u, l, t) => { got = l; status.textContent = document.documentElement.lang === 'en' ? `Loading the G1 3D model: ${l} of ${t} parts` : `Nalagam 3D model G1: ${l} od ${t} delov`; };
loader.load('g1/g1.urdf', r => {
  r.rotation.x = -Math.PI / 2;
  mgr.onLoad = async () => {
    robot = r;
    const metal = new THREE.MeshStandardMaterial({ color: 0x8e949c, metalness: 0.25, roughness: 0.42 });
    r.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.material = metal; c.geometry.deleteAttribute('normal'); c.geometry.computeVertexNormals(); } });
    pivot.add(r); r.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(r);
    r.position.y = -box.min.y; r.updateMatrixWorld(true);
    rest = measure();
    rest.footY = Math.min(rest.left_ankle_roll_link.y, rest.right_ankle_roll_link.y);
    rest.pelvisY = rest.pelvis.y;
    const p = rest.pelvis.clone();
    r.position.sub(new THREE.Vector3(0, p.y, 0)); pivot.position.y = 0;
    pivot.position.set(0, 0, 0);
    /* pivot v medenici, da se salto vrti okoli težišča */
    const holder = new THREE.Group(); holder.position.y = p.y; scene.add(holder); holder.add(pivot);
    scene.updateMatrixWorld(true);
    rest = measure(); rest.footY = Math.min(rest.left_ankle_roll_link.y, rest.right_ankle_roll_link.y);
    build(OUTFITS[outfitKey]);
    status.textContent = '';
    wrap.classList.add('ready');
    await thumbs();
    document.dispatchEvent(new Event('g1ready'));
  };
});
requestAnimationFrame(loop);
window.G1 = { setOutfit, setMode };



