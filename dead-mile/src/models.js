import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadX, roadYaw, ROAD_HALF, ROAD_END, CHUNK } from './logic.js';

export const mat = (color, extra) => new T.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, ...extra });
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.userData = { g, w, h }; return t;
}
function speckle(g, w, h, n, cols, max = 2) {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; const r = Math.random() * max + 0.5; g.fillRect(Math.random() * w, Math.random() * h, r, r); }
}
export function box(w, h, d, m, x = 0, y = 0, z = 0) { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b; }
function limb(m, r0, r1, len) { const g = new T.CylinderGeometry(r0, r1, len, 6); g.translate(0, -len / 2, 0); const l = new T.Mesh(g, m); l.castShadow = true; return l; }

// ---- landscape ----
export function buildLand(world) {
  const groundTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4433'; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, ['#2f2c20', '#5e553c', '#3b3d28', '#6b5a3e', '#25231a'], 4);
  });
  groundTex.wrapS = groundTex.wrapT = T.RepeatWrapping;
  const roadTex = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#4b4b4d'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, ['#3a3a3c', '#59595b', '#2e2e30', '#666'], 3);
    g.fillStyle = '#a39a78'; g.fillRect(w / 2 - 5, 0, 10, h * 0.45);
    g.fillStyle = '#8d8d86'; g.fillRect(10, 0, 6, h); g.fillRect(w - 16, 0, 6, h);
    speckle(g, w, h, 2500, ['#4b4b4d'], 5);
    g.strokeStyle = '#1c1c1e'; g.lineWidth = 2;
    for (let i = 0; i < 9; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 7; k++) g.lineTo(x += Math.random() * 40 - 20, y += Math.random() * 30); g.stroke(); }
  });
  roadTex.wrapT = T.RepeatWrapping; roadTex.anisotropy = 4;
  const groundMat = mat(0xffffff, { map: groundTex }), roadMat = mat(0xffffff, { map: roadTex, roughness: 0.75 });

  const bark = new T.Color(0x5a4b3e), needle = new T.Color(0x2b3a26);
  const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };
  const trunk = (r0, r1, h) => paint(new T.CylinderGeometry(r0, r1, h, 6).translate(0, h / 2 - 0.4, 0), bark);
  const pine = [trunk(0.08, 0.3, 11)];
  for (let i = 0; i < 6; i++) pine.push(paint(new T.ConeGeometry(2.5 - i * 0.35, 2.3, 7, 1, true).rotateY(i).translate(0, 3.6 + i * 1.35, 0), needle));
  const dead = [trunk(0.09, 0.32, 9)];
  for (let i = 0; i < 11; i++) {
    const len = 2.6 - i * 0.14;
    dead.push(paint(new T.CylinderGeometry(0.012, 0.07, len, 4).translate(0, len / 2, 0).rotateZ(0.75 + (i % 3) * 0.25).rotateY(i * 2.4).translate(0, 1.9 + i * 0.58, 0), bark));
    dead.push(paint(new T.CylinderGeometry(0.006, 0.03, 1, 3).translate(0, 0.5, 0).rotateZ(0.2).translate(-len * 0.6, len * 0.45, 0).rotateY(i * 2.4).translate(0, 1.9 + i * 0.58, 0), bark));
  }
  const geos = [mergeGeometries(pine), mergeGeometries(dead)];
  const treeMat = mat(0xffffff, { vertexColors: true, flatShading: true, side: T.DoubleSide });

  const group = new T.Group(), chunks = [], o = new T.Object3D();
  for (const { c, trees } of world.chunks) {
    const s0 = c * CHUNK, g = new T.Group(); g.userData.s = s0 + CHUNK / 2;
    const land = new T.PlaneGeometry(130, CHUNK, 44, 16).rotateX(-Math.PI / 2), p = land.attributes.position, uv = land.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) - s0 - CHUNK / 2, x = p.getX(i) + roadX(-z);
      p.setXYZ(i, x, world.groundY(x, z) - 0.03, z); uv.setXY(i, x / 5, z / 5);
    }
    land.computeVertexNormals();
    const lm = new T.Mesh(land, groundMat); lm.receiveShadow = true; g.add(lm);
    const v = [], u = [], idx = [], N = 14;
    for (let i = 0; i <= N; i++) {
      const s = s0 + i / N * CHUNK, a = roadYaw(s);
      for (const side of [-1, 1]) { v.push(roadX(s) + side * ROAD_HALF * Math.cos(a), 0.01, -s - side * ROAD_HALF * Math.sin(a)); u.push((side + 1) / 2, s / 10); }
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(v, 3)); rg.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); rg.setIndex(idx); rg.computeVertexNormals();
    const rm = new T.Mesh(rg, roadMat); rm.receiveShadow = true; g.add(rm);
    [false, true].forEach((d, k) => {
      const list = trees.filter(t => t.dead === d); if (!list.length) return;
      const im = new T.InstancedMesh(geos[k], treeMat, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((t, i) => { o.position.set(t.x, world.groundY(t.x, t.z), t.z); o.rotation.set(0, t.rot, 0); o.scale.set(t.r * 3, t.h, t.r * 3); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
      im.computeBoundingSphere(); g.add(im);
    });
    group.add(g); chunks.push(g);
  }
  return { group, chunks };
}

// ---- things to find and avoid ----
export function buildItem(type) {
  const g = new T.Group(), red = mat(0xa02018), metal = mat(0x9a9a90, { metalness: 0.4, roughness: 0.5 });
  if (type === 'fuel') { g.add(box(0.36, 0.44, 0.2, red, 0, 0.22), box(0.2, 0.05, 0.05, red, 0, 0.5), box(0.06, 0.16, 0.06, metal, 0.13, 0.5)); }
  else if (type === 'fuse') { g.add(box(0.3, 0.2, 0.2, mat(0x7a7a40), 0, 0.1), box(0.08, 0.2, 0.08, metal, 0, 0.28)); }
  else { g.add(box(0.36, 0.04, 0.05, metal, 0, 0.06), box(0.16, 0.05, 0.18, mat(0xb08a20), -0.2, 0.06)); }
  const glint = new T.Mesh(new T.SphereGeometry(0.045, 6, 4), new T.MeshBasicMaterial({ color: 0xffd890 })); glint.position.y = 0.66; g.add(glint); g.userData.glint = glint;
  return g;
}
export function signTexture(lines, bad) {
  return canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = bad ? '#3b332b' : '#1f4a35'; g.fillRect(0, 0, w, h); g.strokeStyle = bad ? '#5b1a12' : '#c9cbbd'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = bad ? '#a3170f' : '#d8dacb'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 38px Overpass, Arial, sans-serif';
    lines.forEach((l, i) => g.fillText(l, w / 2 + (bad ? Math.random() * 14 - 7 : 0), h / 2 + (i - (lines.length - 1) / 2) * 46, w - 30));
    if (bad) for (let i = 0; i < 12; i++) g.fillRect(30 + Math.random() * 190, 60 + Math.random() * 30, 2, 20 + Math.random() * 60);
    speckle(g, w, h, 500, ['#2a1a10', '#4d3a28'], 4);
  });
}
export function buildSign() {
  const g = new T.Group(), post = mat(0x55504a);
  g.add(box(0.1, 2.6, 0.1, post, 0, 1.3), new T.Mesh(new T.PlaneGeometry(2.2, 1.4), mat(0xffffff, { side: T.DoubleSide }))); g.children[1].position.set(0, 2.3, 0.07); return g;
}
export function buildSite(stop) {
  const g = new T.Group(), wood = mat(0x4c3c2c), dark = mat(0x26221d), stone = mat(0x77776f), rust = mat(0x6b4030), pale = mat(0x8b8878), cloth = [mat(0x5c5a34), mat(0x6b2f22), mat(0x34485a)];
  const B = stop.boxes, sd = stop.side, at = (b, m, h = b.h) => box(b.w, h, b.d, m, b.x - stop.x, h / 2, b.z - stop.z);
  let lamp = new T.Vector3(0, 3, 0);
  if (stop.kind === 'gas') {
    g.add(at(B[0], pale), box(5.5, 0.2, 9.5, dark, sd * 7, 3.3), box(0.1, 1.2, 2.4, dark, sd * 4.46, 1.6, -2), box(0.1, 2.1, 1.1, mat(0x050505), sd * 4.46, 1.05, 2));
    for (const b of [B[1], B[2]]) { g.add(at(b, rust), box(0.82, 0.4, 0.8, dark, b.x - stop.x, 1.3, b.z - stop.z)); }
    g.add(box(7, 0.3, 8, pale, sd * -2, 3.7), box(0.2, 3.7, 0.2, rust, sd * -3, 1.85, 0)); lamp.set(sd * -2, 3.3, 0);
  } else if (stop.kind === 'camp') {
    B.forEach((b, i) => { const s = new T.Mesh(new T.CylinderGeometry(0.05, 1.9, 1.7, 4, 1).rotateY(Math.PI / 4), cloth[i]); s.scale.z = 1.15; s.position.set(b.x - stop.x, 0.8, b.z - stop.z); s.castShadow = true; g.add(s, box(0.7, 0.9, 0.06, mat(0x040404), b.x - stop.x, 0.45, b.z - stop.z + 1.05)); });
    for (let i = 0; i < 9; i++) g.add(box(0.3, 0.25, 0.3, stone, Math.cos(i * 0.7) * 0.9, 0.1, Math.sin(i * 0.7) * 0.9));
    for (let i = 0; i < 4; i++) { const l = box(0.12, 0.12, 1.3, dark, 0, 0.2); l.rotation.y = i * 0.8; g.add(l); } lamp.set(0, 0.9, 0);
  } else if (stop.kind === 'cabin') {
    B.forEach(b => g.add(at(b, wood)));
    const roofs = [-1, 1].map(k => { const r = box(9.4, 0.18, 5, dark, sd * 4, 3.9, k * 2.2); r.rotation.x = k * 0.42; return r; }); g.add(...roofs);
    g.add(box(1.6, 0.7, 0.8, wood, sd * 5, 0.35, 0), box(0.5, 0.9, 0.5, wood, sd * 3, 0.45, 2.6)); lamp.set(sd * 4, 2.5, 0);
    for (let i = 0; i < 5; i++) { const tw = new T.Group(); tw.position.set(sd * -1.6, 2.6 - (i % 2) * 0.4, -3.4 + i * 1.7); for (let k = 0; k < 3; k++) { const st = box(0.03, 0.7, 0.03, pale); st.rotation.z = k * 1.05; tw.add(st); } tw.rotation.y = Math.PI / 2; g.add(tw, box(0.01, 1.6, 0.01, pale, sd * -1.6, 3.5, tw.position.z)); }
  } else {
    B.forEach((b, i) => { const m = at(b, i ? stone : pale); if (i) { m.rotation.z = Math.sin(i * 7) * 0.12; m.rotation.x = Math.sin(i * 3) * 0.1; g.add(box(0.9, 0.12, 1.9, dark, b.x - stop.x, 0.03, b.z - stop.z + 1.1)); } g.add(m); });
    g.add(box(4, 0.3, 4, stone, sd * 9, 3.7), box(0.1, 2.3, 1.2, mat(0x030303), sd * 7.28, 1.15), box(0.12, 0.9, 0.12, stone, sd * 9, 4.3), box(0.12, 0.12, 0.6, stone, sd * 9, 4.4)); lamp.set(sd * 5.8, 2.7, 0);
  }
  const bulb = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), new T.MeshBasicMaterial({ color: 0xffc070 })); bulb.position.copy(lamp); g.add(bulb);
  g.position.set(stop.x, 0, stop.z); g.userData = { lamp: lamp.clone().add(g.position), bulb }; return g;
}
export function buildObstacle(o) {
  const g = new T.Group(), b = mat(0x554738);
  const t = new T.Mesh(new T.CylinderGeometry(0.22, 0.34, 4.6, 7).rotateZ(Math.PI / 2), b); t.position.set(o.side * 2.7, 0.35, 0); t.castShadow = true; g.add(t);
  for (let i = 0; i < 6; i++) { const l = limb(b, 0.06, 0.01, 1.3); l.position.set(o.side * (1 + i * 0.7), 0.4, 0); l.rotation.set(2.3 + (i % 3) * 0.8, 0, i % 2 ? 0.6 : -0.6); g.add(l); }
  g.position.set(roadX(o.s), 0, -o.s); g.rotation.y = roadYaw(o.s); return g;
}

// ---- it ----
const skinTex = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#b9b1a2'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2600, ['#9c9284', '#cac3b4', '#857668', '#7d5a50'], 1.4);
  g.strokeStyle = 'rgba(80,40,45,.45)'; for (let i = 0; i < 26; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += Math.random() * 16 - 8, y += Math.random() * 14); g.stroke(); }
});
let skin;
export function buildHead() {
  skin ??= mat(0xffffff, { map: skinTex(), roughness: 0.6 });
  const g = new T.Group(), black = new T.MeshBasicMaterial({ color: 0x000000 }), gum = mat(0x2a0506), tooth = mat(0xb5a67e);
  const sg = new T.SphereGeometry(0.2, 28, 24), p = sg.attributes.position;
  for (let i = 0; i < p.count; i++) {   // stretch, hollow the cheeks and sink the sockets
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z > 0) { for (const e of [-1, 1]) { const d = Math.hypot(x - e * 0.075, y - 0.035); z -= 0.075 * Math.exp(-(d * d) / 0.0016); } z -= 0.05 * Math.exp(-((Math.abs(x) - 0.12) ** 2 + (y + 0.08) ** 2) / 0.002); }
    p.setXYZ(i, x * (y < 0 ? 0.9 + y * 0.55 : 0.9), y * 1.5, z);
  }
  sg.computeVertexNormals(); const skull = new T.Mesh(sg, skin); skull.castShadow = true; g.add(skull);
  const eyes = [];
  for (const e of [-1, 1]) {
    const s = new T.Mesh(new T.SphereGeometry(0.052, 12, 10), black); s.position.set(e * 0.075, 0.053, 0.135); s.scale.set(1, 1.35, 0.6); s.rotation.z = e * 0.35; g.add(s);
    const i = new T.Mesh(new T.SphereGeometry(0.0085, 6, 5), new T.MeshBasicMaterial({ color: new T.Color(5, 4.6, 4) })); i.position.set(e * 0.071, 0.05, 0.168); g.add(i); eyes.push(i);
  }
  const mouth = new T.Group(); mouth.position.set(0, -0.14, 0.145); g.add(mouth);
  const hole = new T.Mesh(new T.SphereGeometry(0.075, 14, 12), black); hole.scale.set(0.95, 1.15, 0.75); mouth.add(hole);
  const lip = new T.Mesh(new T.TorusGeometry(0.073, 0.011, 6, 20), gum); lip.scale.set(0.95, 1.15, 1); lip.position.z = 0.02; mouth.add(lip);
  for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, t = new T.Mesh(new T.ConeGeometry(0.0085, 0.038 + (i % 3) * 0.012, 4), tooth); t.position.set(Math.cos(a) * 0.053, Math.sin(a) * 0.066, 0.05); t.rotation.z = a + Math.PI / 2; mouth.add(t); }
  mouth.scale.set(1.1, 0.3, 1);
  const hm = mat(0x0b0908, { side: T.DoubleSide });
  for (let i = 0; i < 34; i++) { const a = Math.PI * (0.02 + i / 33 * 0.96) + Math.PI, len = 0.45 + (i * 37 % 10) * 0.05, h = new T.Mesh(new T.PlaneGeometry(0.035, len).translate(0, -len / 2, 0), hm); h.position.set(Math.cos(a) * 0.17, 0.2, Math.sin(a) * 0.17); h.rotation.set(0, -a + Math.PI / 2, 0); h.rotateX(-0.16); g.add(h); }
  g.userData = { mouth, eyes }; return g;
}
export function buildMonster() {
  const g = new T.Group(), head = buildHead(), rag = mat(0x15110f, { side: T.DoubleSide });
  const body = new T.Group(); body.position.y = 1.55; g.add(body);
  const torso = new T.Mesh(new T.CylinderGeometry(0.2, 0.12, 1, 8), skin); torso.position.y = 0.5; torso.scale.z = 0.65; torso.castShadow = true; body.add(torso);
  for (let i = 0; i < 5; i++) { const r = new T.Mesh(new T.TorusGeometry(0.175 - i * 0.012, 0.014, 5, 14), skin); r.rotation.x = Math.PI / 2; r.scale.y = 0.72; r.position.y = 0.82 - i * 0.12; body.add(r); }
  const skirt = new T.Mesh(new T.CylinderGeometry(0.14, 0.28, 0.85, 9, 1, true), rag); skirt.position.y = -0.3; skirt.castShadow = true; body.add(skirt);
  const neck = limb(skin, 0.05, 0.06, 0.28); neck.position.y = 1.24; body.add(neck); head.position.set(0, 1.42, 0.06); body.add(head);
  const joint = (parent, x, y, r, l) => {
    const a = limb(skin, r, r * 0.7, l), b = limb(skin, r * 0.75, r * 0.5, l * 1.05); a.position.set(x, y, 0); b.position.y = -l; a.add(b); parent.add(a); return [a, b];
  };
  const arms = [-1, 1].map(s => joint(body, s * 0.23, 0.95, 0.045, 0.78)), legs = [-1, 1].map(s => joint(body, s * 0.09, 0.02, 0.065, 0.76));
  for (const [, f] of arms) for (let i = 0; i < 4; i++) { const c = limb(skin, 0.013, 0.003, 0.34); c.position.set((i - 1.5) * 0.022, -0.8, 0); c.rotation.set(-0.15, 0, (i - 1.5) * 0.14); f.add(c); }
  g.userData.pose = (time, speed, reach = 0) => {           // stepped frames make it move wrong
    const t = Math.floor(time * 11) / 11, k = t * (2 + speed * 1.5), w = Math.min(1, speed / 2);
    legs.forEach(([a, b], i) => { const p = Math.sin(k + i * Math.PI); a.rotation.x = -p * 0.75 * w; b.rotation.x = Math.max(0, p + 0.4) * 0.95 * w; });
    arms.forEach(([a, b], i) => { const p = Math.sin(k + i * Math.PI + 1); a.rotation.set(p * 0.5 * w - reach * 1.45, 0, (i ? 1 : -1) * (0.1 + 0.12 * w)); b.rotation.x = -0.25 - 0.5 * w * (1 - reach); });
    body.rotation.x = 0.1 + w * 0.3; head.rotation.set(-w * 0.25, 0, Math.sin(t * 1.3) * 0.28 + (Math.sin(t * 9) > 0.94 ? 0.6 : 0));
    head.userData.mouth.scale.y = 0.3 + reach * 0.9;
  };
  return g;
}

// ---- the car ----
export function buildCar() {
  const g = new T.Group(), paint = mat(0x3b4a52, { roughness: 0.55, metalness: 0.25 }), trim = mat(0x1c1917), seat = mat(0x3a2f28), chrome = mat(0x8a8a88, { metalness: 0.6, roughness: 0.4 });
  g.add(box(1.7, 0.42, 1.35, paint, 0, 0.72, -1.55), box(1.7, 0.42, 0.95, paint, 0, 0.72, 1.95), box(1.7, 0.16, 4.5, trim, 0, 0.42, 0.1), box(1.72, 0.18, 0.12, chrome, 0, 0.5, -2.26), box(1.72, 0.18, 0.12, chrome, 0, 0.5, 2.46));
  for (const s of [-1, 1]) {
    g.add(box(0.07, 0.5, 2.4, paint, s * 0.83, 0.72, 0.3));
    const a = box(0.05, 0.75, 0.06, paint, s * 0.77, 1.22, -0.66); a.rotation.x = 0.55; g.add(a, box(0.05, 0.55, 0.08, paint, s * 0.77, 1.22, 0.55), box(0.05, 0.6, 0.12, paint, s * 0.77, 1.2, 1.45));
    for (const z of [-1.5, 1.6]) { const w = new T.Mesh(new T.CylinderGeometry(0.33, 0.33, 0.2, 14).rotateZ(Math.PI / 2), trim); w.position.set(s * 0.78, 0.33, z); w.castShadow = true; g.add(w); }
    g.add(box(0.52, 0.16, 0.5, seat, s * 0.38, 0.6, 0.42), box(0.5, 0.62, 0.12, seat, s * 0.38, 0.92, 0.72));
  }
  const roof = box(1.5, 0.05, 1.95, paint, 0, 1.51, 0.5); g.add(roof, box(1.4, 0.16, 0.5, seat, 0, 0.6, 1.2), box(1.4, 0.5, 0.12, seat, 0, 0.86, 1.48));
  const dash = box(1.58, 0.26, 0.4, trim, 0, 0.86, -0.62); g.add(dash);
  const wheel = new T.Group(); wheel.position.set(-0.38, 0.98, -0.33); wheel.rotation.x = -0.35; const ring = new T.Mesh(new T.TorusGeometry(0.165, 0.015, 8, 24), trim); wheel.add(ring, box(0.31, 0.025, 0.02, trim), box(0.07, 0.07, 0.03, trim)); g.add(wheel);
  const dialTex = canvasTex(256, 64, () => {}), dial = new T.Mesh(new T.PlaneGeometry(0.36, 0.09), new T.MeshBasicMaterial({ map: dialTex })); dial.position.set(0.12, 1.035, -0.5); g.add(dial);
  const flash = [], lamp = (c, x, y, z) => { const l = new T.Mesh(new T.BoxGeometry(0.2, 0.12, 0.05), new T.MeshBasicMaterial({ color: c })); l.position.set(x, y, z); g.add(l); return l; };
  const heads = [lamp(0xfff0cc, -0.6, 0.74, -2.24), lamp(0xfff0cc, 0.6, 0.74, -2.24)], tails = [lamp(0xff1408, -0.6, 0.76, 2.44), lamp(0xff1408, 0.6, 0.76, 2.44)];
  for (const [x, z] of [[-0.78, -2.24], [0.78, -2.24], [-0.78, 2.44], [0.78, 2.44]]) { const l = lamp(0xff8a00, x, 0.74, z); l.scale.x = 0.5; flash.push(l); }
  const rt = new T.WebGLRenderTarget(384, 120, { type: T.HalfFloatType }), mirror = new T.Mesh(new T.PlaneGeometry(0.44, 0.1375), new T.MeshBasicMaterial({ map: rt.texture, fog: false, color: new T.Color(2.4, 2.4, 2.4) }));
  mirror.position.set(0, 1.4, -0.36); mirror.scale.x = -1; mirror.material.side = T.DoubleSide; mirror.rotation.y = -0.3; g.add(mirror);
  const frame = box(0.47, 0.165, 0.02, mat(0x4a4742, { emissive: 0x0c0d0e }), 0.004, 1.4, -0.374); frame.rotation.y = -0.3; g.add(frame);
  const rear = new T.PerspectiveCamera(20, 3.2, 0.3, 90); rear.position.set(0, 1.36, -0.2); rear.rotation.set(0.05, Math.PI, 0, 'YXZ'); rear.layers.enable(1); g.add(rear);

  // changes that appear after each death
  const hand = canvasTex(256, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.fillStyle = c.strokeStyle = 'rgba(105,8,5,.85)'; c.lineCap = 'round';
    for (const [x, y, r] of [[60, 75, -0.2], [185, 65, 0.3]]) { c.save(); c.translate(x, y); c.rotate(r); c.beginPath(); c.ellipse(0, 0, 15, 18, 0, 0, 7); c.fill(); c.lineWidth = 7; for (let i = 0; i < 5; i++) { const a = -2.5 + i * 0.44; c.beginPath(); c.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); c.lineTo(Math.cos(a) * 46, Math.sin(a) * 46); c.stroke(); } c.lineWidth = 3; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(i * 9 - 9, 12); c.lineTo(i * 9 - 8, 28 + i * 9); c.stroke(); } c.restore(); }
  });
  const prints = new T.Mesh(new T.PlaneGeometry(0.9, 0.45), mat(0xffffff, { map: hand, transparent: true, side: T.DoubleSide, depthWrite: false, emissive: 0x2a0202 })); prints.position.set(0.22, 1.22, -0.62); prints.rotation.x = -0.5;
  const doll = new T.Group(), dollHead = buildHead(); dollHead.scale.setScalar(0.33); dollHead.position.y = 0.16; doll.add(dollHead, box(0.08, 0.13, 0.05, mat(0x5b1a1a), 0, 0.045)); doll.position.set(0.3, 1.0, -0.56); doll.rotation.y = -0.6;
  const passenger = buildHead(); passenger.position.set(0.4, 1.2, 0.5); passenger.rotation.y = Math.PI; passenger.userData.eyes.forEach(e => { e.visible = false; });
  const pg = new T.Group(); pg.add(passenger, box(0.42, 0.6, 0.24, mat(0x15110f), 0.4, 0.82, 0.55));
  const ghost = buildHead(); ghost.position.set(0.3, 1.2, 1.05); ghost.rotation.set(0.1, Math.PI - 0.2, 0.25); ghost.scale.setScalar(1.05); ghost.traverse(o => { o.layers.set(1); o.castShadow = false; });
  g.add(prints, doll, pg, ghost);
  for (const x of [prints, doll, pg, ghost]) x.visible = false;
  g.userData = { roof, wheel, dialTex, dial, heads, tails, flash, mirror, rt, rear, ghost, passenger, changes: { handprints: prints, doll, passenger: pg } };
  return g;
}
export { ROAD_END };
