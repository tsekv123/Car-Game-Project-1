import * as T from 'three';
import * as L from './logic.js';
import * as A from './audio.js';
import * as M from './models.js';

const $ = id => document.getElementById(id), { clamp } = L, rand = Math.random;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('deadmile.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('deadmile.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const opt = { vol: store.get('vol', 70), sens: store.get('sens', 50), calm: store.get('calm', matchMedia('(prefers-reduced-motion: reduce)').matches) };
const touch = matchMedia('(pointer: coarse)').matches;

// ---- renderer and the worn-out tape look ----
const canvas = $('view');
const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
const scene = new T.Scene(), NIGHT = new T.Color(0x05080c), BLOOD = new T.Color(0x100404);
scene.background = NIGHT.clone(); scene.fog = new T.FogExp2(0x05080c, 0.03);
const cam = new T.PerspectiveCamera(72, 1, 0.05, 150); cam.rotation.order = 'YXZ'; scene.add(cam);
const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType });
const U = { map: { value: rt.texture }, t: { value: 0 }, fear: { value: 0 }, fade: { value: 0 }, lines: { value: 480 }, calm: { value: 0 } };
const post = new T.Scene(), postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
post.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
  uniforms: U, depthTest: false,
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `varying vec2 v; uniform sampler2D map; uniform float t,fear,fade,lines,calm;
  float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  void main(){
    vec2 u=v; float amt=fear*(1.-calm*.7);
    float row=floor(u.y*lines), tick=floor(t*18.);
    u.x+=(h(vec2(row,tick))-.5)*(.0012+.007*amt*amt);
    float band=smoothstep(.06,0.,abs(fract(u.y+t*.07)-.5)); u.x+=band*(h(vec2(row,tick+3.))-.5)*(.004+.05*amt);
    float ca=.0011+.0045*amt+length(u-.5)*.002;
    vec3 c=vec3(texture2D(map,u+vec2(ca,0)).r,texture2D(map,u).g,texture2D(map,u-vec2(ca,0)).b);
    c*=1.35; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2));
    c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,.8-.35*amt);
    c+=(h(vec2(floor(u*vec2(lines*1.7,lines)))+tick)-.5)*(.075+.13*amt);
    c*=.93+.07*sin(v.y*lines*3.1416); vec2 q=v-.5; c*=1.-dot(q,q)*(1.15+amt);
    gl_FragColor=vec4(c*(1.-fade),1.); }`,
})));
let quality = 540;
function resize() {
  const w = innerWidth || 1, h = innerHeight || 1, H = Math.min(h * Math.min(devicePixelRatio, 1.5), quality), dpr = Math.min(devicePixelRatio, 1.5);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); rt.setSize(Math.max(2, Math.round(H * w / h)), Math.max(2, Math.round(H)));
  U.lines.value = Math.min(H, 420); cam.aspect = w / h; cam.fov = w < h ? 86 : 72; cam.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---- lights (a fixed set that moves around, so shaders never recompile mid-scare) ----
const hemi = new T.HemisphereLight(0x46607c, 0x1a1510, 0.95), moon = new T.DirectionalLight(0x6d86a8, 0.3); moon.position.set(-30, 50, -20);
const beam = new T.SpotLight(0xffe9c4, 0, 85, 0.6, 0.65, 1.15); beam.castShadow = true; beam.shadow.mapSize.set(1024, 1024); beam.shadow.camera.near = 0.3; beam.shadow.bias = -0.002;
const siteLight = new T.PointLight(0xffa050, 0, 30, 1.3), tail = new T.PointLight(0xff1c0c, 0, 32, 0.9), dashLight = new T.PointLight(0x7fd0b0, 0, 3.5, 1.2), faceLight = new T.PointLight(0xdfe8ff, 0, 4, 1);
scene.add(hemi, moon, beam, beam.target, siteLight, tail, dashLight); cam.add(faceLight); faceLight.position.set(0.12, -0.3, -0.05);
const moonDisc = new T.Mesh(new T.CircleGeometry(4, 24), new T.MeshBasicMaterial({ color: 0x8c9aa8, fog: false })); scene.add(moonDisc);
const dust = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: 900 }, () => rand() * 24 - 12), 3)), new T.PointsMaterial({ color: 0x59626b, size: 0.025, transparent: true, opacity: 0.55 })); scene.add(dust);

const monster = M.buildMonster(), face = M.buildHead(), car = M.buildCar(), C = car.userData;
scene.add(monster, car); cam.add(face); face.visible = false;

// ---- state ----
let world, land, dyn, G, last = 0, clock = 0;
const input = { keys: new Set(), sx: 0, sy: 0, act: false, actHit: false, run: false, sneak: false };
const NAMES = { fuel: 'Fuel can', fuse: 'Fuse', key: 'Spare key' };
const STORY = [
  ['The pump still has a customer’s hand-print on it. Six fingers.'],
  ['Four sleeping bags. All zipped shut. All full of leaves.', 'A note on the can: “it only comes when it can hear you”'],
  ['Someone scratched a tally into the wall. It stops at your birthday.', 'The table is set for two. One plate is warm.'],
  ['The newest stone has today’s date on it.', 'The next grave is open, and it is your height.', 'The key tag reads: PROPERTY OF THE LAST DRIVER'],
];
const RADIO = ['“…if your car stops on Dead Mile, turn everything off. It hunts by sound. It hunts by light…”', '“…police found the car running. Seat belt still buckled…”', '“…caller, are you still there? Caller, who is that breathing?…”', '“…do not look in your mirror. Do not look in your m—”', '“…and this next song goes out to the driver on Dead Mile. We can see you…”'];

function newWorld(seed) {
  if (land) { scene.remove(land.group, dyn.group); }
  world = L.makeWorld(seed); land = M.buildLand(world); scene.add(land.group);
  dyn = { group: new T.Group(), sites: [], signs: [], obstacles: [] };
  world.stops.forEach(p => {
    const g = M.buildSite(p); dyn.sites.push(g); dyn.group.add(g);
    p.items.forEach(it => { it.mesh = M.buildItem(it.type); it.mesh.position.set(it.x, world.groundY(it.x, it.z), it.z); it.mesh.rotation.y = rand() * 6; dyn.group.add(it.mesh); });
  });
  world.obstacles.forEach(o => { const g = M.buildObstacle(o); dyn.obstacles.push(g); dyn.group.add(g); });
  [[70, 'DEAD MILE', 'NEXT 2 MILES'], [300, 'NO STOPPING'], [580, 'KEEP LIGHTS', 'LOW'], [1220, 'QUIET', 'PLEASE'], [1830, 'NEXT EXIT', 'CLOSED'], [2450, 'ALMOST', 'HOME'], [2740, 'DEAD MILE', 'ENDS']].forEach(([s, ...lines], i) => {
    const g = M.buildSign(); g.position.set(L.roadX(s) + 4.9, 0, -s); g.rotation.y = L.roadYaw(s) - 0.12;
    const bad = [['YOU DIED', 'HERE'], ['IT WALKS', 'BEHIND YOU'], ['IT SEES', 'YOUR LIGHTS'], ['SHHHHH'], ['THERE IS', 'NO EXIT'], ['CHECK THE', 'BACK SEAT'], ['DEAD MILE', 'BEGINS']][i];
    g.userData = { good: M.signTexture(lines), bad: M.signTexture(bad, true) }; g.children[1].material.map = g.userData.good; dyn.signs.push(g); dyn.group.add(g);
  });
  scene.add(dyn.group);
}
function placeCar(s) { Object.assign(G.car, { x: L.roadX(s) + 1.7, z: -s, yaw: L.roadYaw(s), speed: 0 }); }
function reset(mode) {
  G = {
    mode, paused: false, t: 0, run: 0, deaths: 0, next: 0, leg: 0, power: true, lights: true, torch: false, torchFlick: 1,
    car: {}, p: { x: 0, z: 0, eye: 1.62, bob: 0, stamina: 1, noise: 0 }, yaw: 0, pitch: 0, m: L.newMonster(), pursuit: null, show: null,
    hold: 0, fixed: false, fear: 0, fade: 1, fadeTo: 0, cue: 40, heart: 0, step: 0, mstep: 0, shake: 0, black: 0, hazard: 0, ghost: 0,
  };
  placeCar(0); C.ghost.visible = false; applyChanges(); face.visible = false;
}
function applyChanges() {
  const on = L.changesFor(G.deaths);
  for (const [k, o] of Object.entries(C.changes)) o.visible = on.includes(k);
  dyn.signs.forEach(s => { s.children[1].material.map = on.includes('signs') ? s.userData.bad : s.userData.good; });
  const red = on.includes('moon'); moonDisc.material.color.set(red ? 0xb01c10 : 0x8c9aa8); moon.color.set(red ? 0xb04030 : 0x6d86a8); hemi.color.set(red ? 0x60302c : 0x3b5068);
  scene.fog.color.copy(red ? BLOOD : NIGHT); scene.background.copy(scene.fog.color);
}

// ---- words on screen ----
let subT = 0;
function say(text, secs = 4.5) { $('sub').textContent = text; $('sub').classList.add('on'); subT = secs; }
function objective() {
  const p = world.stops[G.next], el = $('goal');
  if (!['dead', 'foot'].includes(G.mode) || !p) { el.textContent = ''; return; }
  el.replaceChildren(...(G.fixed ? ['Get in. Drive.'] : p.items.every(i => i.taken) ? ['Back to the car. Fix it.'] : p.items.map(i => (i.taken ? '■ ' : '□ ') + NAMES[i.type])).map(x => Object.assign(document.createElement('div'), { textContent: x })));
}
function prompt(text, k = 0) { const e = $('prompt'); e.classList.toggle('on', !!text); if (text) { $('ptext').textContent = text; $('pbar').style.width = k * 100 + '%'; $('pbar').parentNode.style.visibility = k ? 'visible' : 'hidden'; } }

// ---- flow ----
const inCar = () => ['drive', 'dead', 'crank', 'end'].includes(G.mode);
function begin() {
  A.start(opt.vol / 100); newWorld((rand() * 2 ** 31) | 0); reset('drive'); G.fadeTo = 0; G.yaw = 0;
  document.body.className = 'play'; lock(); A.play('door');
  setTimeout(() => G.run < 9 && say(touch ? 'Left thumb drives. Right thumb looks. LIGHT kills the headlights.' : 'W to drive, A and D to steer, F for lights, mouse to look. Check your mirror.', 6), 1200);
}
function caught() {
  G.mode = 'scare'; G.t = 0; G.pursuit = null; G.show = null; prompt(''); objective(); A.play('scream'); A.engine(false, 0);
  face.visible = true; monster.visible = false; if (navigator.vibrate) navigator.vibrate(500);
}
function wake() {
  G.deaths++; applyChanges(); face.visible = false; G.m = L.newMonster(24); G.yaw = G.pitch = 0; G.fadeTo = 0; G.fade = 1; G.fear = 0; G.ghost = 0; C.ghost.visible = false;
  const from = G.next ? world.stops[G.next - 1].s + 4 : 0;
  if (G.atStop) { G.mode = 'dead'; G.power = G.lights = G.torch = false; G.car.speed = 0; }
  else {
    placeCar(from); G.mode = 'drive'; G.power = G.lights = true;
    world.events.forEach(e => { if (e.s > from && e.segment === G.next) e.done = false; }); world.obstacles.forEach(o => { if (o.s > from) o.hit = false; });
  }
  A.play('door'); objective();
  say(['You wake up in the driver’s seat. Something is different.', 'Again. Read the signs this time.', 'It left you a present on the dashboard.', 'The moon was not that colour before.', 'You are not alone in the car any more.'][G.deaths - 1] ?? 'It is getting bored of you.', 5);
}
function finish() {
  document.body.className = 'over'; document.exitPointerLock?.(); prompt(''); A.suspend(true);
  const mm = Math.floor(G.run / 60), ss = String(Math.floor(G.run % 60)).padStart(2, '0'), best = store.get('best', null);
  if (!best || G.run < best) store.set('best', G.run);
  $('stats').textContent = `You reached the end in ${mm}:${ss} and it caught you ${G.deaths} time${G.deaths === 1 ? '' : 's'}${G.deaths ? '' : '. Until now'}.`;
}
function pause(on) {
  if (!G || document.body.className === 'over' || G.mode === 'title' || G.paused === on) return;
  G.paused = on; document.body.classList.toggle('paused', on); A.suspend(on); input.keys.clear(); input.sx = input.sy = 0; if (on) document.exitPointerLock?.(); else lock();
}

// ---- input ----
let locked = false;
function lock() { if (touch) return; try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* drag to look instead */ } }
document.addEventListener('pointerlockchange', () => { const now = document.pointerLockElement === canvas; if (locked && !now) pause(true); locked = now; });
const look = (dx, dy, k = 1) => { const s = 0.00045 * (opt.sens / 25) * k; G.yaw -= dx * s; G.pitch = clamp(G.pitch - dy * s, -1.3, 1.3); if (inCar()) { G.yaw = clamp(G.yaw, -2.75, 2.75); G.pitch = clamp(G.pitch, -0.7, 0.7); } };
addEventListener('mousemove', e => { if (G && !G.paused && !touch && G.mode !== 'title' && (locked || e.buttons)) look(e.movementX, e.movementY); });
canvas.addEventListener('mousedown', () => { if (!locked && G.mode !== 'title' && !G.paused) lock(); });
function toggleLight() {
  if (G.mode === 'drive' && G.power) G.lights = !G.lights; else if (['foot', 'dead'].includes(G.mode)) G.torch = !G.torch; else return; A.play('click');
}
addEventListener('keydown', e => {
  if (!G || G.mode === 'title' || document.body.className === 'over') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') return pause(!G.paused);
  if (G.paused) return;
  input.keys.add(e.code); if (e.code === 'KeyE') input.actHit = true; if (e.code === 'KeyF') toggleLight(); if (e.code === 'KeyC') input.sneak = !input.sneak;
});
addEventListener('keyup', e => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); pause(true); });
document.addEventListener('visibilitychange', () => document.hidden && pause(true));
let stick = null, eye = null;
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || !G || G.mode === 'title') return; if (e.clientX < innerWidth * 0.45 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; } else if (!eye) eye = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => {
  if (stick?.id === e.pointerId) { const dx = clamp((e.clientX - stick.x) / 52, -1, 1), dy = clamp((e.clientY - stick.y) / 52, -1, 1); input.sx = dx; input.sy = -dy; $('knob').style.transform = `translate(${dx * 38}px,${dy * 38}px)`; }
  if (eye?.id === e.pointerId) { if (!G.paused) look(e.clientX - eye.x, e.clientY - eye.y, 4.5); eye.x = e.clientX; eye.y = e.clientY; }
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (stick?.id === e.pointerId) { stick = null; input.sx = input.sy = 0; $('stick').style.display = 'none'; $('knob').style.transform = ''; } if (eye?.id === e.pointerId) eye = null; });
const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); on(); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => off?.()); };
hold('bAct', () => { input.act = input.actHit = true; }, () => { input.act = false; }); hold('bRun', () => { input.run = true; }, () => { input.run = false; });
hold('bLight', toggleLight); hold('bSneak', () => { input.sneak = !input.sneak; $('bSneak').classList.toggle('lit', input.sneak); }); hold('bPause', () => pause(true));
if (touch) document.documentElement.classList.add('touch');
$('start').onclick = begin; $('again').onclick = () => { A.suspend(false); begin(); }; $('resume').onclick = () => pause(false);
$('quit').onclick = () => { G.paused = false; document.exitPointerLock?.(); A.suspend(true); title(); };
for (const [id, k] of [['vol', 'vol'], ['sens', 'sens']]) { $(id).value = opt[k]; $(id).oninput = e => { opt[k] = +e.target.value; store.set(k, opt[k]); A.setVolume(opt.vol / 100); }; }
$('calm').checked = opt.calm; $('calm').onchange = e => { opt.calm = e.target.checked; store.set('calm', opt.calm); };

// ---- simulation ----
const V = new T.Vector3(), key = (...k) => k.some(x => input.keys.has(x));
const mPos = () => ({ x: monster.position.x, y: 1.8, z: monster.position.z });
function putMonster(x, z, yaw, speed, reach = 0) { monster.visible = true; monster.position.set(x, world.groundY(x, z), z); monster.rotation.y = yaw; monster.userData.pose(clock, speed, reach); }
const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

function runEvent(e) {
  e.done = true; const s = -G.car.z;
  if (e.kind === 'radio') { G.radio = 7; say(RADIO[Math.min(G.next, 4)], 7); if (G.next > 1) A.play('lullaby'); }
  else if (e.kind === 'knock') { A.play('knock', { x: G.car.x, y: 1.9, z: G.car.z }); G.shake = 0.5; setTimeout(() => say('That was on the roof.', 3), 1500); }
  else if (e.kind === 'backseat') { G.ghost = 9; A.play('whisper'); }
  else if (e.kind === 'pursuit') { G.pursuit = L.newPursuit(); A.play('howl', { x: L.roadX(s - 25), z: -s + 25 }); say(touch ? 'BEHIND YOU. Go fast, or tap LIGHT and go dark.' : 'BEHIND YOU. Floor it, or press F and go dark.', 4); }
  else G.show = { kind: e.kind, s: s + (e.kind === 'figure' ? 52 : 27), t: 0, side: rand() < 0.5 ? -1 : 1 };
}
function updateShow(dt) {
  const h = G.show; if (!h) return; const s = -G.car.z; h.t += dt;
  if (h.kind === 'figure') {
    const x = L.roadX(h.s) - 1.2; putMonster(x, -h.s, faceTo(x, -h.s, G.car.x, G.car.z), 0);
    if (h.s - s < 13) { G.show = null; monster.visible = false; G.blink = opt.calm ? 0.2 : 0.7; A.play('sting'); A.play('whisper'); G.fear = 1; }
  } else {
    const l = h.side * (11 - h.t * 13), x = L.roadX(h.s) + l; putMonster(x, -h.s, -h.side * Math.PI / 2, 9);
    if (h.t < dt * 1.5) A.play('sting'); if (h.t > 1.7) { G.show = null; monster.visible = false; }
  }
}

function drive(dt) {
  const c = G.car, s = -c.z, stop = world.stops[G.next];
  const steer = clamp((key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0) + input.sx, -1, 1);
  const throttle = G.mode === 'end' ? -0.5 : clamp((key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown', 'Space') ? 1 : 0) + (Math.abs(input.sy) > 0.2 ? input.sy : 0), -1, 1);
  const off = L.stepCar(c, { power: G.power, throttle, steer }, dt); if (off && c.speed > 3) G.shake = Math.max(G.shake, 0.12);
  C.wheel.rotation.z += (-steer * 1.3 - C.wheel.rotation.z) * Math.min(1, dt * 7);
  if (G.mode === 'end') return;
  if (L.hitObstacle(c, world.obstacles)) { A.play('crash'); G.shake = 1; }
  for (const e of world.events) if (!e.done && s > e.s && e.segment === G.next && G.power) runEvent(e);
  updateShow(dt);
  if (G.pursuit) {
    const st = L.stepPursuit(G.pursuit, Math.max(0, c.speed), G.lights, dt), g = G.pursuit?.gap ?? 0, ms = s - g - 1.5;
    if (st === 'caught') return caught();
    if (st === 'lost') { G.pursuit = null; monster.visible = false; say(G.lights ? 'It fell behind.' : 'It lost you. Lights back on, quick.', 3); }
    else { const x = L.roadX(ms) + 0.9; putMonster(x, -ms, faceTo(x, -ms, c.x, c.z), 9, clamp(1.4 - g / 14, 0, 1)); G.fear = Math.max(G.fear, clamp(1 - g / 34, 0.2, 1)); }
  }
  if (stop && G.power && s >= stop.s - c.speed ** 2 / 13 - 1) {
    G.power = G.lights = false; G.atStop = true; G.pursuit = null; G.show = null; monster.visible = false; A.play('crank'); G.blink = 1; say(['No. No, no, no. Not here.', 'The engine coughs and dies. Again.', 'Everything goes dark. You know the drill.', 'Of course it stops at the graveyard.'][G.next], 4);
  }
  if (!G.power && c.speed === 0) { G.mode = 'dead'; G.m = L.newMonster([34, 22, 16, 12][G.next]); objective(); }
  if (s > L.ROAD_END) { G.mode = 'end'; G.t = 0; G.pursuit = null; monster.visible = false; say('The end of the road. You made it.', 5); A.play('lullaby'); }
}

function siteStep(dt) {
  const p = G.p, stop = world.stops[G.next], hidden = G.mode !== 'foot';
  if (hidden) { p.x = G.car.x; p.z = G.car.z; }
  const vy = hidden ? G.car.yaw + G.yaw : G.yaw, dx = G.m.x - p.x, dz = G.m.z - p.z, d = Math.hypot(dx, dz) || 1;
  const facing = (-Math.sin(vy) * dx - Math.cos(vy) * dz) / d > 0.97;
  const ev = L.stepMonster(G.m, { x: p.x, z: p.z, yaw: vy, noise: p.noise, light: G.torch ? 0.3 : 0, hidden, watching: facing && G.torch }, G.next, dt, rand);
  const m = G.m, near = m.state === 'absent' ? 0 : clamp(1 - d / 26, 0, 1);
  if (ev === 'caught') return caught();
  if (ev === 'chase') { A.play('howl', { x: m.x, z: m.z }); say('RUN.', 2); }
  if (ev === 'vanish') { A.play('sting'); G.blink = opt.calm ? 0.2 : 0.6; G.fear = 1; }
  if (ev === 'hunt') A.play('twig', { x: m.x, z: m.z });
  if (m.state === 'absent') monster.visible = false;
  else {
    const sp = m.state === 'chase' ? 5 : m.state === 'hunt' ? 2.3 : 0; putMonster(m.x, m.z, faceTo(m.x, m.z, p.x, p.z), sp, m.state === 'chase' ? clamp(1.5 - d / 7, 0, 1) : 0);
    if (sp && (G.mstep -= dt * sp) < 0) { G.mstep = 1.5; A.play('step', { x: m.x, y: 0.2, z: m.z }, 2.6); }
    G.fear = Math.max(G.fear, near * (m.state === 'chase' ? 1 : 0.55)); if (G.torch && rand() < near * dt * 7) G.blink = 0.09;
  }
  if ((G.cue -= dt) < 0) {   // sounds with nothing behind them
    G.cue = 11 + rand() * 16; const a = vy + Math.PI + rand() * 2 - 1, r = 6 + rand() * 9; A.play(['twig', 'twig', 'whisper', 'step'][Math.floor(rand() * 4)], { x: p.x - Math.sin(a) * r, z: p.z - Math.cos(a) * r }, 3);
  }
  p.noise = Math.max(0, p.noise - dt * 1.5);

  // what E does right now
  let label = '', act = null, long = 0; const all = stop.items.every(i => i.taken), dc = Math.hypot(p.x - G.car.x, p.z - G.car.z);
  if (hidden) { label = G.fixed ? 'Start the engine' : 'Get out'; act = G.fixed ? startEngine : getOut; }
  else {
    const it = stop.items.find(i => !i.taken && Math.hypot(i.x - p.x, i.z - p.z) < 2);
    if (it) { label = 'Take ' + NAMES[it.type].toLowerCase(); act = () => { it.taken = true; it.mesh.visible = false; A.play('pickup'); say(STORY[G.next][stop.items.filter(i => i.taken).length - 1], 6); objective(); }; }
    else if (dc < 3.1) { if (all && !G.fixed) { label = 'Hold to fix the car (it is loud)'; long = 4; } else { label = G.fixed ? 'Get in' : 'Hide in the car'; act = getIn; } }
  }
  if (long && (key('KeyE') || input.act)) {
    const was = Math.floor(G.hold * 2.2); G.hold += dt; p.noise = 0.75; if (Math.floor(G.hold * 2.2) !== was) A.play('clank', { x: G.car.x, z: G.car.z });
    if (G.hold >= long) { G.fixed = true; G.hold = 0; objective(); say('It might start. Get in.', 3); }
  } else { G.hold = Math.max(0, G.hold - dt); if (act && input.actHit) act(); }
  prompt(label && (touch ? '' : 'E  ') + label, G.hold / 4);
}
function getOut() {
  const c = G.car, a = c.yaw; G.mode = 'foot'; G.p.x = c.x - Math.cos(a) * 1.6; G.p.z = c.z + Math.sin(a) * 1.6; G.yaw += a; G.torch = true; G.p.noise = 0.4; A.play('door');
  if (!G.taught) { G.taught = true; say(touch ? 'Follow the light to the building. SNEAK is quiet. LIGHT off hides you.' : 'Follow the light off the road. C to sneak, Shift to run, F for flashlight. Dark and quiet is safe.', 7); }
}
function getIn() { G.mode = 'dead'; G.yaw = clamp(Math.atan2(Math.sin(G.yaw - G.car.yaw), Math.cos(G.yaw - G.car.yaw)), -2.7, 2.7); G.torch = false; G.p.noise = 0.2; A.play('door'); }
function startEngine() { G.mode = 'crank'; G.t = 0; A.play('crank'); prompt(''); G.p.noise = 1; }
function foot(dt) {
  const p = G.p; let f = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0) + input.sy, r = (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0) + input.sx;
  if (G.hold > 0.05 && (key('KeyE') || input.act)) f = r = 0;
  const l = Math.hypot(f, r), moving = l > 0.15; if (l > 1) { f /= l; r /= l; }
  const wants = moving && (key('ShiftLeft', 'ShiftRight') || input.run); if (p.stamina <= 0) p.tired = true; if (p.stamina > 0.35) p.tired = false;
  const run = wants && !p.tired, sneak = input.sneak && !run, v = run ? 5.5 : sneak ? 1.5 : 3;
  p.stamina = clamp(p.stamina + dt * (run ? -0.17 : 0.13), 0, 1);
  const sn = Math.sin(G.yaw), cs = Math.cos(G.yaw); let x = p.x + (-sn * f + cs * r) * v * dt, z = p.z + (-cs * f - sn * r) * v * dt;
  [x, z] = world.collide(x, z, 0.35);
  const c = G.car, a = c.yaw, lx = Math.cos(a) * (x - c.x) - Math.sin(a) * (z - c.z), lz = Math.sin(a) * (x - c.x) + Math.cos(a) * (z - c.z);
  if (Math.abs(lx) < 1.2 && Math.abs(lz) < 2.65) { const nx = 1.2 - Math.abs(lx) < 2.65 - Math.abs(lz) ? (Math.sign(lx) || 1) * 1.2 : lx, nz = nx === lx ? (Math.sign(lz) || 1) * 2.65 : lz; x = c.x + Math.cos(a) * nx + Math.sin(a) * nz; z = c.z - Math.sin(a) * nx + Math.cos(a) * nz; }
  const st = world.stops[G.next], far = Math.hypot(x - st.x, z - st.z);          // the forest does not let you wander off
  if (far > 62) { x = st.x + (x - st.x) / far * 62; z = st.z + (z - st.z) / far * 62; if (subT <= 0) say('The trees are too thick this way.', 2); }
  p.x = x; p.z = z; p.eye += ((sneak ? 1.05 : 1.62) - p.eye) * Math.min(1, dt * 8);
  if (moving) { p.bob += dt * v * 2.1; p.noise = Math.max(p.noise, run ? 0.5 : sneak ? 0.03 : 0.16); if ((G.step -= dt * v) < 0) { G.step = 1.6; A.play('step', null, run ? 1 : sneak ? 0.2 : 0.55); } }
  $('stam').style.opacity = p.stamina < 0.99 ? 1 : 0; $('stam').firstElementChild.style.width = p.stamina * 100 + '%';
}

function update(dt) {
  G.t += dt; if (!['title', 'black', 'scare'].includes(G.mode)) G.run += dt;
  G.fear = Math.max(0, G.fear - dt * 0.8); G.shake = Math.max(0, G.shake - dt * 1.6); G.blink = Math.max(0, (G.blink || 0) - dt); G.radio = Math.max(0, (G.radio || 0) - dt);
  G.fade += (G.fadeTo - G.fade) * Math.min(1, dt * 1.6); if (subT > 0 && (subT -= dt) <= 0) $('sub').classList.remove('on');
  if (G.mode === 'drive' || G.mode === 'end') drive(dt);
  if (G.mode === 'dead' || G.mode === 'foot') siteStep(dt);
  if (G.mode === 'foot') foot(dt); else $('stam').style.opacity = 0;
  if (G.mode === 'crank') {
    if (G.t > 1.1 && !G.cranked) { G.cranked = true; A.play('crank'); say('Come on. Come on.', 2); }
    if (G.t > 2.4) { Object.assign(G, { mode: 'drive', power: true, lights: true, torch: false, fixed: false, cranked: false, atStop: false, next: G.next + 1, m: L.newMonster(99) }); monster.visible = false; objective(); say('It’s alive. GO.', 2.5); }
  }
  if (G.mode === 'scare') { G.fear = 1; if (G.t > 1.35) { G.mode = G.over ? 'done' : 'black'; G.t = 0; G.fade = G.fadeTo = 1; face.visible = false; if (G.over) finish(); } }
  else if (G.mode === 'black') { if (G.t > 2.4) wake(); }
  if (G.mode === 'end') {
    if (G.t > 6.5 && !G.saw) { G.saw = true; G.ghost = 99; A.play('whisper'); say('“thank you for the ride”', 4); }
    if (G.saw) { G.yaw += (-0.62 - G.yaw) * dt * 2; G.pitch += (0.22 - G.pitch) * dt * 2; G.fear = Math.max(G.fear, (G.t - 6.5) / 5); }
    if (G.t > 11) { G.over = true; caught(); }
  }
  if (G.ghost > 0) { G.ghost -= dt; if (G.ghost <= 0) A.play('sting'); } C.ghost.visible = G.ghost > 0;
  input.actHit = false;
}

function present(dt) {
  const c = G.car, s = -c.z, calm = opt.calm ? 0.35 : 1, j = () => (rand() - 0.5) * G.shake * 0.07 * calm;
  car.position.set(c.x, 0, c.z); car.rotation.y = c.yaw;
  if (G.mode === 'title') {
    const a = Math.sin(clock * 0.12) * 0.5; cam.position.set(L.roadX(-9) - 2.1 + a, 1.15, 10.5); cam.lookAt(L.roadX(8) + 0.3, 1.75, -9);
    putMonster(L.roadX(17) - 0.6, -17, 0.12, 0); G.torch = false;
  } else if (G.mode === 'foot' || (['scare', 'black'].includes(G.mode) && G.atStop)) {
    const p = G.p; cam.position.set(p.x + j(), world.groundY(p.x, p.z) + p.eye + Math.sin(p.bob) * 0.035 + j(), p.z); cam.rotation.set(G.pitch, G.yaw, Math.sin(p.bob / 2) * 0.006);
  } else {
    const idle = G.power ? Math.sin(clock * 47) * 0.0016 : 0; V.set(-0.38 + j(), 1.25 + idle + j() + Math.sin(s * 0.9) * 0.0035 * Math.min(1, c.speed / 8), 0.2); car.updateMatrixWorld(); car.localToWorld(V); cam.position.copy(V);
    cam.rotation.set(G.pitch - 0.03, c.yaw + G.yaw, 0);
  }
  if (face.visible) {
    const k = Math.min(1, G.t * 7), z = 1.5 - k * 1.03 - Math.min(0.14, G.t * 0.1), r = opt.calm ? 0.005 : 0.035;
    face.position.set((rand() - 0.5) * r, 0.03 + (rand() - 0.5) * r, -z); face.rotation.set(0.1, 0, Math.sin(clock * 40) * (opt.calm ? 0.02 : 0.13)); face.userData.mouth.scale.set(1.1, 0.4 + k * 1.0, 1);
  }
  faceLight.intensity = face.visible ? (opt.calm || rand() > 0.12 ? 1.5 : 0.25) : 0;

  const flick = G.blink > 0 ? (opt.calm ? 0.15 : rand() < 0.45 ? 0.6 : 0.02) : 1, heads = (G.lights && G.power) || G.mode === 'title';
  if (heads && inCar() || G.mode === 'title') { beam.intensity = 270 * flick; beam.angle = 0.72; V.set(0, 0.95, -2.4); car.updateMatrixWorld(); beam.position.copy(car.localToWorld(V)); V.set(0, 0.35, -16); beam.target.position.copy(car.localToWorld(V)); }
  else {
    beam.intensity = G.torch ? 95 * flick : 0; beam.angle = 0.44; V.set(0.2, -0.22, -0.1); beam.position.copy(cam.localToWorld(V)); cam.updateMatrixWorld(); V.set(0.05, -0.02, -9); cam.localToWorld(V); beam.target.position.lerp(V, G.lag ? Math.min(1, dt * 14) : 1);
  }
  G.lag = !heads; for (const l of C.heads) l.material.color.setScalar(heads ? 1 : 0.06);
  for (const l of C.tails) l.material.color.setRGB(heads ? 1.6 : 0.1, 0, 0); V.set(0, 0.9, 3.1); tail.position.copy(car.localToWorld(V)); tail.intensity = heads ? 0.7 : G.mode === 'drive' ? 1 : 0;
  const parked = ['dead', 'foot', 'crank', 'title'].includes(G.mode), quiet = G.mode !== 'title' && G.m.state !== 'absent';
  const on = parked && clock % 1.1 < 0.5; if (on !== G.hazard) { G.hazard = on; if (parked && !quiet && G.mode !== 'title') A.play('tick', { x: c.x, z: c.z }); }
  for (const l of C.flash) l.material.color.setRGB(on ? 2.2 : 0.12, on ? 1 : 0.05, 0); if (parked && G.mode !== 'title') { tail.color.set(0xff8a20); tail.intensity = on ? 5 : 0.2; } else tail.color.set(0xff1c0c);
  V.set(0.05, 1.12, 0.05); dashLight.position.copy(car.localToWorld(V)); dashLight.intensity = inCar() ? (G.power ? 0.34 : 0.1) + (C.ghost.visible ? 0.5 : 0) : 0;

  const near = world.stops.reduce((b, p) => Math.abs(p.s - s) < Math.abs(b.s - s) ? p : b), site = dyn.sites[near.index].userData, fl = (Math.sin(clock * 13) + Math.sin(clock * 31.7) > 1.55 ? 0.25 : 1);
  siteLight.position.copy(site.lamp); siteLight.position.y -= 0.25; siteLight.intensity = Math.abs(near.s - s) < 110 && G.mode !== 'title' ? 13 * fl : 0; site.bulb.material.color.setRGB(2.4 * fl, 1.5 * fl, 0.7 * fl);
  near.items.forEach(i => { i.mesh.userData.glint.scale.setScalar(0.6 + 1.1 * Math.max(0, Math.sin(clock * 3.4 + i.x))); });

  const vs = -cam.position.z; for (const g of land.chunks) g.visible = Math.abs(g.userData.s - vs) < 120;
  dyn.sites.forEach((g, i) => { g.visible = Math.abs(world.stops[i].s - vs) < 120; });
  for (const g of [...dyn.obstacles, ...dyn.signs]) g.visible = Math.abs(g.position.z + vs) < 110;
  dust.position.set(cam.position.x, cam.position.y, cam.position.z); dust.rotation.y = clock * 0.02;
  moonDisc.position.set(cam.position.x - 45, 52, cam.position.z - 95); moonDisc.lookAt(cam.position);

  if (inCar()) {
    const { g, w, h } = C.dialTex.userData, left = Math.max(0, (L.ROAD_END - s) / 1400);
    if (Math.floor(clock * 5) !== G.dial) { G.dial = Math.floor(clock * 5); g.fillStyle = '#020504'; g.fillRect(0, 0, w, h); g.fillStyle = G.power ? '#6fd9a8' : '#23483a'; g.font = '30px VT323, monospace'; g.textBaseline = 'middle'; g.fillText(G.power ? `${String(Math.round(Math.abs(c.speed) * 3.4)).padStart(2, '0')} mph` : 'BATTERY', 10, 34); g.textAlign = 'right'; g.fillText(G.deaths > 2 ? 'HELP ME' : `${left.toFixed(1)} mi`, w - 10, 34); g.textAlign = 'left'; C.dialTex.needsUpdate = true; }
  }
  const mon = monster.visible ? Math.hypot(monster.position.x - cam.position.x, monster.position.z - cam.position.z) : 99, dread = clamp(1 - mon / 30, 0, 1);
  A.listener(cam.position, cam.rotation.y);
  if (A.ready()) {
    const dead = ['black', 'scare', 'done'].includes(G.mode), engineOn = G.power && (G.mode === 'drive' || G.mode === 'end'); A.engine(engineOn, c.speed);
    A.level('wind', dead ? 0.03 : 0.2 + 0.06 * Math.sin(clock * 0.3), 0.5); A.level('crickets', quiet || dead || inCar() && G.mode !== 'dead' ? 0 : 0.009, 0.08);
    A.level('static', G.radio > 0 ? 0.07 : inCar() && G.mode !== 'dead' && !dead ? dread * 0.13 : 0); A.level('drone', dead ? 0 : 0.05 + 0.3 * Math.max(G.fear * 0.8, dread * 0.5), 0.4); A.level('breath', G.mode === 'black' ? 0.6 : C.ghost.visible ? 0.4 : dread > 0.65 ? dread * 0.45 : 0, 0.3);
    if (!dead && G.fear > 0.12 && (G.heart -= dt) < 0) { G.heart = 1.15 - G.fear * 0.65; A.play('thump'); }
  }
  U.t.value = clock % 1000; U.fear.value = G.fear; U.fade.value = clamp(G.fade, 0, 1); U.calm.value = opt.calm ? 1 : 0;
}

let frame = 0, slow = 0;
function render() {
  if (inCar() && frame++ % 2 === 0) {
    // The mirror pass drops the roof and brightens the road behind, so whatever is back there can be seen.
    const keep = tail.intensity; tail.intensity = G.power ? 14 : keep; car.localToWorld(V.set(0, 1.3, 4.2)); tail.position.copy(V);
    C.mirror.visible = C.roof.visible = false; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(C.rt); renderer.render(scene, C.rear);
    renderer.shadowMap.autoUpdate = true; C.mirror.visible = C.roof.visible = true; tail.intensity = keep;
  }
  renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(post, postCam);
}
function tick(now) {
  requestAnimationFrame(tick); const raw = (now - last) / 1000, dt = Math.min(raw, 0.05); last = now; if (G.paused || debug?.hold) return;
  clock += dt; update(dt); present(dt); render();
  slow = clamp(slow + (raw > 0.03 && raw < 0.5 ? 1 : -1), 0, 150); if (slow === 150 && quality > 300) { quality -= 120; slow = 0; resize(); }   // slower device: softer tape
}
function title() { if (!world || G?.mode !== 'title') newWorld(7); reset('title'); G.fade = 1; document.body.className = 'title'; prompt(''); $('goal').textContent = ''; $('sub').classList.remove('on'); }

const debug = location.hash === '#debug' ? (window.dm = {
  hold: true, input, L, get G() { return G; }, get world() { return world; }, begin, cam, monster, caught, placeCar, renderer, opt,
  run(secs, draw = true, each) { for (let t = 0; t < secs; t += 1 / 30) { clock += 1 / 30; each?.(); update(1 / 30); if (secs - t < 0.6) present(1 / 30); } if (draw) { frame = 0; render(); } },
}) : null;
title(); requestAnimationFrame(t => { last = t; tick(t); });
