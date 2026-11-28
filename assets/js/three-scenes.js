/* The Buildstruct — three-scenes.js
   Interactive monochrome 3D (homepage, construction, about):
   1. #hero-stage  — a massing-model tower that assembles block by block.
                      Drag to rotate; it settles back into a slow turn.
   2. #mat-stage   — five construction materials on a dark turntable.
   3. #plan-stage  — a floor plan whose walls rise into a house as you scroll.
   4. #frame-stage — an RCC frame with a load path sweeping down it.
   5. #mark-stage  — the logo mark, extruded, opening into an exploded view.
   6–9. #svc-*     — construction service tabs: site, design, online, extras.
   10. #card-*     — materials page stage cards, built from the homepage materials.
   11. #design-stage — design studio viewer, one model per design service.
   12. #supply-net, #supply-depot, #rates-stage — suppliers and daily updates.
   13. #tender-stage, #contact-stage — post a project and contact.
   White "architectural model" surfaces with black edges, one orange element.
   Renders only while on screen; static frame for reduced motion. */
import * as THREE from "../vendor/three.module.min.js";

const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ORANGE = 0xff4f00;

function webglOK() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); }
  catch (e) { return false; }
}

function makeRenderer(stage, { alpha = true, crisp = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha, powerPreference: crisp ? "high-performance" : "low-power" });
  const dpr = window.devicePixelRatio || 1;
  // crisp: render above the screen's density on 1x/1.5x displays so thin edge lines stay sharp
  renderer.setPixelRatio(crisp ? Math.min(Math.max(dpr * 1.5, 2), 2.5) : Math.min(dpr, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);
  renderer.domElement.setAttribute("aria-hidden", "true");
  return renderer;
}

/* run a scene only while visible and the tab is active */
function loop(stage, renderer, scene, camera, tick) {
  let visible = false, raf = 0, last = performance.now();
  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  let drawn = false;
  const frame = (t) => {
    const dt = Math.min((t - last) / 1000, 0.05); last = t;
    tick(dt, t / 1000);
    renderer.render(scene, camera);
    if (!drawn) { drawn = true; stage.classList.add("is-drawn"); }
    raf = visible && !document.hidden && !reduced ? requestAnimationFrame(frame) : 0;
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  new ResizeObserver(() => { resize(); if (!raf) { renderer.render(scene, camera); stage.classList.add("is-drawn"); } }).observe(stage);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) start(); }, { rootMargin: "100px" }).observe(stage);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && visible) start(); });
  resize();
  return { start, resize };
}

/* drag-to-rotate with inertia; returns a getter for the current yaw */
function dragRotate(el, onInteract) {
  const s = { yaw: 0, vel: 0, dragging: false, x: 0, idle: 0, spin: 0 };
  el.addEventListener("pointerdown", (e) => { s.dragging = true; s.x = e.clientX; s.vel = 0; el.setPointerCapture(e.pointerId); onInteract && onInteract(); });
  el.addEventListener("pointermove", (e) => {
    if (!s.dragging) return;
    const dx = e.clientX - s.x; s.x = e.clientX;
    s.vel = dx * 0.008; s.yaw += s.vel; s.idle = 0; s.spin = 0;
  });
  const up = () => { s.dragging = false; };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  s.step = (dt, auto) => {
    if (!s.dragging) {
      s.vel *= Math.pow(0.05, dt);
      s.idle += dt;
      const target = s.idle > 1.2 ? auto : 0;
      s.spin += (target - s.spin) * Math.min(1, dt * 1.5);
      s.yaw += s.vel + s.spin * dt;
    }
    return s.yaw;
  };
  return s;
}

const paper = (c = 0xf7f7f8, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });
const edgeMat = (c = 0x111111, o = 0.85) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o });

function block(geo, mat, edgeColor, edgeOpacity) {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh);
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat(edgeColor, edgeOpacity)));
  return g;
}

/* ─────────────── 1 · hero tower ─────────────── */
function heroScene(stage) {
  const renderer = makeRenderer(stage, { crisp: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(13, 9.6, 16);
  camera.lookAt(0, 3, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(6, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.12 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);

  const model = new THREE.Group();
  scene.add(model);

  // site plinth + floor plates, offset like a cantilevered modernist tower
  const white = paper(0xf6f6f7), grey = paper(0xe4e4e8), dark = paper(0x1a1a1c, 0.6), accent = paper(ORANGE, 0.55);
  const parts = [];
  const add = (w, h, d, x, y, z, mat, edge = 0x111111, eo = 0.8) => {
    const b = block(new THREE.BoxGeometry(w, h, d), mat, edge, eo);
    b.position.set(x, y + h / 2, z);
    model.add(b); parts.push({ obj: b, y: b.position.y });
    return b;
  };
  add(6.2, 0.18, 6.2, 0, 0, 0, grey, 0x111111, 0.35);          // plinth
  add(4.2, 1.1, 3.2, -0.2, 0.18, 0.1, white);                   // podium
  const floors = [
    [3.0, 0.9, 2.6, 0.35, -0.25], [3.0, 0.9, 2.6, 0.35, -0.25],
    [3.6, 0.9, 2.2, 0.75, 0.15], [3.6, 0.9, 2.2, 0.75, 0.15],
    [2.6, 0.9, 2.6, -0.25, 0.05], [2.6, 0.9, 2.6, -0.25, 0.05],
  ];
  // podium details: glazed lobby, entrance canopy, a few trees on the plinth
  const glass = paper(0x3a3a40, 0.25);
  const box = (parent, w, h, d, x, y, z, mat, edge = 0x111111, eo = 0.8) => {
    const b = block(new THREE.BoxGeometry(w, h, d), mat, edge, eo);
    b.position.set(x, y + h / 2, z); parent.add(b); return b;
  };
  const lobby = new THREE.Group(); model.add(lobby); parts.push({ obj: lobby, y: 0 });
  box(lobby, 3.0, 0.62, 0.03, -0.2, 0.34, 1.712, glass, 0x111111, 0.35);
  box(lobby, 1.7, 0.06, 0.9, 0.35, 1.0, 2.05, white, 0x111111, 0.7);
  [-0.4, 1.1].forEach((x) => box(lobby, 0.05, 0.82, 0.05, x, 0.18, 2.42, grey, 0x111111, 0.4));
  [[-2.5, 2.3, 0.85], [2.4, 2.4, 0.7], [2.5, -2.3, 0.8], [-2.6, -0.6, 0.65]].forEach(([x, z, sc]) => {
    const t = new THREE.Group(); t.position.set(x, 0.18, z); t.scale.setScalar(sc); lobby.add(t);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 8), grey); trunk.position.y = 0.25; trunk.castShadow = true; t.add(trunk);
    const crown = block(new THREE.IcosahedronGeometry(0.4, 1), white, 0x111111, 0.3); crown.position.y = 0.78; t.add(crown);
  });

  // floors: slab + volume + ribbon glazing + mullions, each dropping in as one piece
  let y = 1.28;
  floors.forEach(([w, h, d, x, z], i) => {
    const f = new THREE.Group(); model.add(f);
    const hot = i === 3;
    box(f, w + 0.16, 0.08, d + 0.16, x, 0, z, grey, 0x111111, 0.5);
    box(f, w, h - 0.08, d, x, 0.08, z, hot ? accent : white, hot ? 0x7a2400 : 0x111111, hot ? 0.5 : 0.8);
    const gh = (h - 0.08) * 0.46, gy = 0.08 + (h - 0.08) * 0.3;
    box(f, w * 0.86, gh, 0.02, x, gy, z + d / 2 + 0.011, glass, 0x111111, 0.35);
    box(f, 0.02, gh, d * 0.8, x + w / 2 + 0.011, gy, z, glass, 0x111111, 0.35);
    const m = [];
    for (let k = 1; k < 6; k++) { const mx = x - w * 0.43 + (w * 0.86 * k) / 6; m.push(new THREE.Vector3(mx, gy, z + d / 2 + 0.024), new THREE.Vector3(mx, gy + gh, z + d / 2 + 0.024)); }
    for (let k = 1; k < 4; k++) { const mz = z - d * 0.4 + (d * 0.8 * k) / 4; m.push(new THREE.Vector3(x + w / 2 + 0.024, gy, mz), new THREE.Vector3(x + w / 2 + 0.024, gy + gh, mz)); }
    f.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(m), edgeMat(0xffffff, hot ? 0.5 : 0.35)));
    f.position.y = y; parts.push({ obj: f, y });
    y += h;
  });
  // roof: parapet, plant room and a water tank
  const roofG = new THREE.Group(); model.add(roofG);
  const [rw, , rd, rx, rz] = floors[floors.length - 1];
  box(roofG, rw + 0.16, 0.12, 0.06, rx, 0.08, rz + (rd + 0.1) / 2, grey, 0x111111, 0.5);
  box(roofG, rw + 0.16, 0.12, 0.06, rx, 0.08, rz - (rd + 0.1) / 2, grey, 0x111111, 0.5);
  box(roofG, 0.06, 0.12, rd + 0.1, rx + (rw + 0.1) / 2, 0.08, rz, grey, 0x111111, 0.5);
  box(roofG, 0.06, 0.12, rd + 0.1, rx - (rw + 0.1) / 2, 0.08, rz, grey, 0x111111, 0.5);
  box(roofG, 0.9, 0.42, 0.7, rx - 0.35, 0.08, rz - 0.35, paper(0x2a2a2d, 0.6), 0x000000, 0.5);
  const tank = block(new THREE.CylinderGeometry(0.22, 0.22, 0.36, 24), white, 0x111111, 0.4); tank.position.set(rx + 0.6, 0.26, rz + 0.45); roofG.add(tank);
  roofG.position.y = y; parts.push({ obj: roofG, y });

  // tower crane: lattice mast and jib, cab, counterweight, trolley and a swinging load
  const crane = new THREE.Group(); model.add(crane);
  const H = y + 2.0;
  crane.position.set(-2.5, 0, -1.7);
  const cbase = block(new THREE.BoxGeometry(0.7, 0.18, 0.7), grey, 0x111111, 0.5); cbase.position.y = 0.27; crane.add(cbase);
  const mastT = truss(H, 0.28, 0.3, 0x111111, 0.7); mastT.rotation.z = Math.PI / 2; mastT.position.y = 0.36; crane.add(mastT);
  const slew = new THREE.Group(); slew.position.y = H + 0.36; crane.add(slew);
  const jibT = truss(5.2, 0.22, 0.34, 0x111111, 0.7); jibT.position.y = 0.3; slew.add(jibT);
  const cj = truss(1.6, 0.22, 0.32, 0x111111, 0.7); cj.rotation.z = Math.PI; cj.position.set(0, 0.3, 0); slew.add(cj);
  const cab = block(new THREE.BoxGeometry(0.38, 0.32, 0.34), white, 0x111111, 0.8); cab.position.set(0.12, 0.02, 0.3); slew.add(cab);
  const cw = block(new THREE.BoxGeometry(0.46, 0.42, 0.38), paper(0x2a2a2d, 0.6), 0x000000, 0.5); cw.position.set(-1.35, 0.12, 0); slew.add(cw);
  slew.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.41, 0), new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(3.6, 0.41, 0),
    new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(-1.5, 0.41, 0)]), edgeMat(0x111111, 0.55)));
  const trolley = block(new THREE.BoxGeometry(0.24, 0.1, 0.28), white, 0x111111, 0.8); slew.add(trolley);
  const hookGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  slew.add(new THREE.Line(hookGeo, edgeMat(0x111111, 0.7)));
  const load = block(new THREE.BoxGeometry(0.5, 0.18, 0.34), accent, 0x7a2400, 0.5); slew.add(load);
  crane.position.y = 0; parts.push({ obj: crane, y: 0 });
  const craneTick = (t) => {
    slew.rotation.y = 0.35 + Math.sin(t * 0.25) * 0.55;
    const r = 3.0 + Math.sin(t * 0.4) * 1.0, drop = 1.5 + Math.sin(t * 0.55) * 0.7;
    trolley.position.set(r, 0.17, 0);
    load.position.set(r, -drop, 0); load.rotation.y = Math.sin(t * 0.9) * 0.2;
    hookGeo.attributes.position.setXYZ(0, r, 0.12, 0); hookGeo.attributes.position.setXYZ(1, r, -drop + 0.18, 0);
    hookGeo.attributes.position.needsUpdate = true;
  };

  model.position.y = -0.2;

  // assemble: each part drops in, in order
  let t0 = -1;
  const DUR = 1.15, DROP = 1.1;
  parts.forEach((p, i) => { p.delay = i * 0.085; if (!reduced) { p.obj.position.y = p.y + DROP; p.obj.scale.y = 0.001; p.obj.visible = false; } });
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const grow = (t) => t * t * (3 - 2 * t);

  const drag = dragRotate(renderer.domElement);
  let mx = 0, my = 0;
  stage.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    mx = (e.clientX - r.left) / r.width - 0.5; my = (e.clientY - r.top) / r.height - 0.5;
  });
  stage.addEventListener("pointerleave", () => { mx = 0; my = 0; });

  let camX = 0, camY = 0;
  const base0 = camera.position.clone();
  const base = base0.clone();
  const tick = (dt, now) => {
    const k = camera.aspect < 0.9 ? 1.38 : camera.aspect < 1.2 ? 1.22 : 1.12;
    base.copy(base0).multiplyScalar(k);
    if (t0 < 0) t0 = now + 0.25; // start the build after the first frame, once shaders are warm
    const t = now - t0;
    parts.forEach((p) => {
      const k = Math.max(0, Math.min(1, (t - p.delay) / DUR));
      if (k > 0) p.obj.visible = true;
      if (p.done) return;
      const e = ease(k);
      p.obj.position.y = p.y + (1 - e) * DROP;
      p.obj.scale.y = Math.max(0.001, grow(Math.min(1, k * 1.6)));
      if (k >= 1) { p.obj.position.y = p.y; p.obj.scale.y = 1; p.done = true; }
    });
    craneTick(reduced ? 2 : now);
    model.rotation.y = -0.35 + drag.step(dt, 0.12);
    camX += (mx * 1.4 - camX) * (1 - Math.exp(-dt * 2.2));
    camY += (-my * 0.9 - camY) * (1 - Math.exp(-dt * 2.2));
    camera.position.set(base.x + camX, base.y + camY, base.z - camX * 0.5);
    camera.lookAt(0, 3.5, 0);
  };
  if (reduced) model.rotation.y = -0.35;
  renderer.compile(scene, camera);
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
  if (reduced) renderer.render(scene, camera);
}

/* ─────────────── 2 · materials turntable ─────────────── */
/* the five homepage materials: cement, steel, bricks, pipe, tiles */
function materialModels() {
  const light = paper(0xe9e9ec, 0.8);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.32, metalness: 0.75 });
  const pvc = paper(0xf2f2f4, 0.4);
  const accent = paper(ORANGE, 0.5);
  const E = 0x000000;

  const items = [];

  // 0 · cement bag: a box with bulged faces
  {
    const geo = new THREE.BoxGeometry(1.7, 0.55, 1.15, 16, 6, 12);
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const bx = 1 - Math.pow(Math.abs(v.x) / 0.85, 4), bz = 1 - Math.pow(Math.abs(v.z) / 0.575, 4);
      v.y *= 0.7 + 0.45 * Math.max(0, bx * bz);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const g = new THREE.Group();
    const bag = new THREE.Mesh(geo, light);
    g.add(bag);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 1.16), accent);
    band.position.set(0.45, 0.22, 0); band.rotation.z = -0.08;
    g.add(band);
    const g2 = g.clone(); g2.position.y = 0.52; g2.rotation.y = 0.12;
    const stack = new THREE.Group(); stack.add(g, g2);
    items.push(stack);
  }
  // 1 · steel: hex bundle of rebar
  {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.11, 0.11, 2.6, 14);
    [[0, 0], [0.24, 0], [-0.24, 0], [0.12, 0.21], [-0.12, 0.21], [0.12, -0.21], [-0.12, -0.21]].forEach(([a, b]) => {
      const m = new THREE.Mesh(geo, steel); m.rotation.z = Math.PI / 2; m.position.set(0, a, b); g.add(m);
    });
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.025, 8, 24), accent);
    tie.rotation.y = Math.PI / 2; tie.position.x = 0.7; g.add(tie);
    g.rotation.z = 0.25;
    items.push(g);
  }
  // 2 · bricks in stretcher bond
  {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.9, 0.3, 0.44);
    const pos = [[-0.47, 0, 0], [0.47, 0, 0], [0, 0.32, 0], [-0.94, 0.32, 0], [0.94, 0.32, 0], [-0.47, 0.64, 0], [0.47, 0.64, 0]];
    pos.forEach(([x, y, z], i) => {
      const b = block(geo, i === 2 ? accent : light, E, 0.6);
      b.position.set(x, y - 0.32, z); g.add(b);
    });
    items.push(g);
  }
  // 3 · pipe with elbow
  {
    const g = new THREE.Group();
    const path = new THREE.CurvePath();
    path.add(new THREE.LineCurve3(new THREE.Vector3(-1.1, -0.5, 0), new THREE.Vector3(0.3, -0.5, 0)));
    path.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.3, -0.5, 0), new THREE.Vector3(0.9, -0.5, 0), new THREE.Vector3(0.9, 0.1, 0)));
    path.add(new THREE.LineCurve3(new THREE.Vector3(0.9, 0.1, 0), new THREE.Vector3(0.9, 0.9, 0)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(path, 80, 0.19, 24, false), pvc));
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.22, 24), accent);
    ring.position.set(0.9, 0.82, 0); g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.22, 24), pvc);
    ring2.rotation.z = Math.PI / 2; ring2.position.set(-1.05, -0.5, 0); g.add(ring2);
    items.push(g);
  }
  // 4 · tiles: a fanned stack
  {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(1.4, 0.06, 1.4);
    for (let i = 0; i < 5; i++) {
      const t = block(geo, i === 4 ? paper(0xfafafa, 0.25) : light, E, 0.55);
      t.position.y = -0.3 + i * 0.075; t.rotation.y = i * 0.09; g.add(t);
    }
    const joint = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.035, -0.7), new THREE.Vector3(0, 0.035, 0.7),
      new THREE.Vector3(-0.7, 0.035, 0), new THREE.Vector3(0.7, 0.035, 0)]), edgeMat(E, 0.35));
    joint.position.y = -0.3 + 4 * 0.075; joint.rotation.y = 4 * 0.09; g.add(joint);
    items.push(g);
  }

  return items;
}

function materialsScene(stage, labels) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  camera.position.set(0, 3.2, 17);
  camera.lookAt(0, 0.2, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x202024, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-5, 8, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 1.2);
  rim.position.set(6, 3, -6); scene.add(rim);

  const items = materialModels();
  const spread = 3.3;
  const slot = (i) => (i - 2) * spread;

  const holders = items.map((it, i) => {
    const h = new THREE.Group(); h.add(it); h.position.x = slot(i); scene.add(h);
    h.userData = { base: 0, hot: 0, spin: i * 0.7 };
    return h;
  });

  // pointer → which item is hot (also syncs with the labels below)
  let hot = -1;
  const setHot = (i) => {
    hot = i;
    labels.forEach((a, j) => a.classList.toggle("is-hot", j === i));
  };
  stage.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    setHot(Math.max(0, Math.min(4, Math.floor(((e.clientX - r.left) / r.width) * 5))));
  });
  stage.addEventListener("pointerleave", () => setHot(-1));
  labels.forEach((a, i) => { a.addEventListener("mouseenter", () => setHot(i)); a.addEventListener("mouseleave", () => setHot(-1)); });
  stage.addEventListener("click", () => { if (hot >= 0 && labels[hot]) window.location.href = labels[hot].href; });
  stage.style.cursor = "pointer";

  const fit = () => {
    const a = camera.aspect || 2;
    const twoRows = a < 1.5;
    holders.forEach((h, i) => {
      h.userData.x = twoRows ? (i < 3 ? (i - 1) * 3.4 : (i - 3.5) * 3.4) : slot(i);
      h.userData.y0 = twoRows ? (i < 3 ? 1.35 : -1.35) : 0;
      h.position.x = h.userData.x;
    });
    // keep the models filling the frame: one row of five, or 3 + 2 on narrow screens
    const span = twoRows ? 12 : 18;
    camera.position.z = Math.min(30, Math.max(9.5, span / (0.46 * a)));
    camera.position.y = camera.position.z * 0.18;
    camera.lookAt(0, 0.2, 0);
  };
  const tick = (dt, now) => {
    fit();
    holders.forEach((h, i) => {
      const u = h.userData;
      u.hot += ((hot === i ? 1 : 0) - u.hot) * Math.min(1, dt * 6);
      u.spin += dt * (0.35 + u.hot * 1.2);
      h.rotation.y = u.spin;
      h.rotation.x = Math.sin(now * 0.6 + i) * 0.06;
      h.position.y = (u.y0 || 0) + Math.sin(now * 0.9 + i * 1.3) * 0.08 + u.hot * 0.25;
      const s = 1.25 + u.hot * 0.15; h.scale.setScalar(s);
    });
  };
  const l = loop(stage, renderer, scene, camera, tick);
  fit(); l.start();
  if (reduced) renderer.render(scene, camera);
}

/* ─────────────── 3 · plan → building (scroll driven) ─────────────── */
function planScene(stage) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xdcdce2, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(-8, 14, 9); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  sun.shadow.radius = 5; sun.shadow.bias = -0.0008;
  scene.add(sun);

  // drawing sheet with a faint grid
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.1 }));
  sheet.rotation.x = -Math.PI / 2; sheet.receiveShadow = true; scene.add(sheet);
  const grid = new THREE.GridHelper(14, 28, 0xcfcfd6, 0xe2e2e7);
  grid.position.y = 0.002; grid.scale.z = 10 / 14; scene.add(grid);

  // a simple two-bedroom plan, 10 × 7 m: [x1, z1, x2, z2]
  const W = [
    [-5, -3.5, 5, -3.5], [5, -3.5, 5, 3.5], [5, 3.5, 0.6, 3.5], [-0.6, 3.5, -5, 3.5], [-5, 3.5, -5, -3.5], // shell, door gap on the front
    [-1, -3.5, -1, 0.2], [-1, 1.2, -1, 3.5],          // living | bedrooms
    [-5, 0, -2.2, 0],                                  // bed 1 | bed 2
    [2.2, -3.5, 2.2, -1.2], [2.2, -0.2, 2.2, 0.6],     // kitchen / bath
    [2.2, 0.6, 5, 0.6],
  ];
  const H = 2.6, T = 0.18;
  const planLines = [];
  const wallMat = paper(0xf4f4f6), edge = 0x111111;
  const walls = W.map(([x1, z1, x2, z2], i) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const g = block(new THREE.BoxGeometry(len + T, H, T), wallMat, edge, 0.75);
    g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    g.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    g.userData.delay = i * 0.035;
    scene.add(g);
    planLines.push(new THREE.Vector3(x1, 0.01, z1), new THREE.Vector3(x2, 0.01, z2));
    return g;
  });
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(planLines), edgeMat(0x111111, 0.9)));
  // front door — the one orange element
  const door = block(new THREE.BoxGeometry(1.1, 2.1, 0.08), paper(ORANGE, 0.5), 0x7a2400, 0.5);
  door.position.set(0, 0, 3.5); scene.add(door);
  // roof slab with a cantilever
  const roof = block(new THREE.BoxGeometry(11.2, 0.22, 8.2), paper(0xe6e6ea), edge, 0.6);
  roof.position.set(0.3, H + 0.11, 0.2); scene.add(roof);

  let progress = reduced ? 1 : 0, target = progress;
  const measure = () => {
    if (reduced) return;
    const r = stage.getBoundingClientRect(), vh = window.innerHeight || 800;
    target = Math.max(0, Math.min(1, (vh - r.top) / (vh * 0.75) - 0.15));
  };
  window.addEventListener("scroll", measure, { passive: true });
  measure();

  const drag = dragRotate(renderer.domElement);
  const ease = (t) => t * t * (3 - 2 * t);
  const tick = (dt) => {
    progress += (target - progress) * Math.min(1, dt * 4);
    walls.forEach((g) => {
      const k = ease(Math.max(0, Math.min(1, (progress - g.userData.delay) / 0.55)));
      g.scale.y = Math.max(0.001, k);
      g.position.y = (H * k) / 2;
    });
    const dk = ease(Math.max(0, Math.min(1, (progress - 0.45) / 0.3)));
    door.scale.y = Math.max(0.001, dk); door.position.y = 1.05 * dk;
    const rk = ease(Math.max(0, Math.min(1, (progress - 0.72) / 0.28)));
    roof.visible = rk > 0.01;
    roof.position.y = H + 0.11 + (1 - rk) * 3;
    roof.children.forEach((c) => { c.material.transparent = true; c.material.opacity = (c.isLineSegments ? 0.6 : 1) * rk; });
    // camera: top-down plan view tilting to a 3/4 view as the building rises
    const tilt = 0.2 + progress * 0.75;
    const yaw = 0.6 + drag.step(dt, 0.06);
    const dist = camera.aspect < 1 ? 30 : 24;
    camera.position.set(Math.sin(yaw) * dist * Math.sin(tilt), dist * Math.cos(tilt) + 2, Math.cos(yaw) * dist * Math.sin(tilt));
    camera.lookAt(0, 0.8 * progress, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
}

/* ─────────────── 4 · RCC frame with a load path sweep ─────────────── */
function frameScene(stage) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(6, 12, 8); scene.add(sun);

  const model = new THREE.Group(); scene.add(model);
  const white = new THREE.Color(0xf2f2f4), hot = new THREE.Color(ORANGE);
  const members = [];
  const add = (geo, x, y, z) => {
    const mat = paper(0xf2f2f4, 0.7);
    const g = block(geo, mat, 0x111111, 0.7);
    g.position.set(x, y, z); model.add(g);
    members.push({ mat, y });
  };
  const bays = 3, span = 1.6, storey = 1.05, floors = 4;
  const o = (bays * span) / 2;
  const colGeo = new THREE.BoxGeometry(0.14, storey, 0.14);
  const beamX = new THREE.BoxGeometry(span, 0.12, 0.1), beamZ = new THREE.BoxGeometry(0.1, 0.12, span);
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i <= bays; i++) for (let j = 0; j <= bays - 1; j++) {
      add(colGeo, i * span - o, f * storey + storey / 2, j * span - (span * (bays - 1)) / 2);
    }
    const y = (f + 1) * storey;
    for (let i = 0; i < bays; i++) for (let j = 0; j <= bays - 1; j++) add(beamX, i * span - o + span / 2, y, j * span - (span * (bays - 1)) / 2);
    for (let i = 0; i <= bays; i++) for (let j = 0; j < bays - 1; j++) add(beamZ, i * span - o, y, j * span - (span * (bays - 1)) / 2 + span / 2);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(bays * span + 0.3, 0.04, (bays - 1) * span + 0.3),
      new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 1 }));
    slab.position.set(0, y + 0.08, 0); model.add(slab);
  }
  const footing = block(new THREE.BoxGeometry(bays * span + 0.8, 0.12, (bays - 1) * span + 0.8), paper(0xe4e4e8), 0x111111, 0.4);
  footing.position.y = -0.06; model.add(footing);
  model.position.y = -(floors * storey) / 2;

  const drag = dragRotate(renderer.domElement);
  const top = floors * storey;
  const tick = (dt, now) => {
    // a band of load travelling from roof to footing, then pausing
    const cycle = (now % 5) / 3.2;
    const front = top * (1 - cycle);
    members.forEach((m) => {
      const d = Math.abs(m.y - front);
      const k = cycle <= 1 ? Math.max(0, 1 - d / 0.9) : 0;
      m.mat.color.copy(white).lerp(hot, k * 0.9);
    });
    model.rotation.y = 0.6 + drag.step(dt, 0.15);
    const dist = camera.aspect < 1 ? 19 : 15.5;
    camera.position.set(dist * 0.62, dist * 0.42, dist * 0.78);
    camera.lookAt(0, 0, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
}

/* ─────────────── 5 · the mark, extruded ─────────────── */
function markScene(stage) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.6, 12);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xbfbfc6, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 2.0); rim.position.set(6, 2, -6); scene.add(rim);

  // same geometry as assets/brand/mark.svg (64-unit grid), y flipped
  const piece = (x0, yTop, w, h, r) => {
    const s = new THREE.Shape(), top = -yTop, bot = -(yTop + h);
    s.moveTo(x0, top);
    if (r) {
      s.lineTo(x0 + w - r, top); s.absarc(x0 + w - r, top - r, r, Math.PI / 2, 0, true);
      s.lineTo(x0 + w, bot + r); s.absarc(x0 + w - r, bot + r, r, 0, -Math.PI / 2, true);
    } else { s.lineTo(x0 + w, top); s.lineTo(x0 + w, bot); }
    s.lineTo(x0, bot); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 9, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 3, curveSegments: 24 });
    geo.translate(-31, 32, -4.5); geo.scale(0.1, 0.1, 0.1);
    return geo;
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.32, metalness: 0.1 });
  const parts = [piece(16, 13, 8, 38, 0), piece(26, 13, 15, 17, 6), piece(26, 32, 20, 19, 7)].map((geo, i) => {
    const m = new THREE.Mesh(geo, mat);
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edgeMat(0x55555a, 0.5)));
    scene.add(m);
    m.userData.dir = [new THREE.Vector3(-0.9, 0, 0.6), new THREE.Vector3(0.5, 0.9, -0.4), new THREE.Vector3(0.7, -0.8, 0.5)][i];
    return m;
  });
  const group = new THREE.Group(); parts.forEach((p) => group.add(p)); scene.add(group);

  let hover = 0, hoverT = 0;
  stage.addEventListener("pointerenter", () => { hoverT = 1; });
  stage.addEventListener("pointerleave", () => { hoverT = 0; });
  const drag = dragRotate(renderer.domElement);
  const tick = (dt, now) => {
    hover += (hoverT - hover) * Math.min(1, dt * 4);
    const pulse = Math.pow(Math.max(0, Math.sin(now * 0.7)), 8);  // brief "exploded view" every few seconds
    const k = Math.max(hover, pulse) * 0.9;
    parts.forEach((p) => p.position.copy(p.userData.dir).multiplyScalar(k));
    group.rotation.y = -0.5 + drag.step(dt, 0.35);
    group.rotation.x = Math.sin(now * 0.5) * 0.08;
    camera.position.z = camera.aspect < 1 ? 17 : 15;
    camera.lookAt(0, 0, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
}

/* ─────────────── 6–9 · construction service models ───────────────
   One small model per service tab, in the same paper-and-ink style as
   the RCC frame. Each lives in a hidden tab until selected; the loop's
   observers pick it up when the tab becomes visible. */
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => t * t * (3 - 2 * t);
const seg = (u, a, b) => smooth(clamp01((u - a) / (b - a)));

/* a rectangular lattice along +x, as line segments */
function truss(len, w, step, color = 0x111111, o = 0.75) {
  const p = [], h = w / 2, n = Math.max(1, Math.round(len / step)), s = len / n;
  const C = [[-h, -h], [h, -h], [h, h], [-h, h]];
  const v = (x, c) => new THREE.Vector3(x, c[0], c[1]);
  for (let k = 0; k < 4; k++) p.push(v(0, C[k]), v(len, C[k]));
  for (let i = 0; i <= n; i++) for (let k = 0; k < 4; k++) p.push(v(i * s, C[k]), v(i * s, C[(k + 1) % 4]));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const a = C[k], b = C[(k + 1) % 4];
    i % 2 ? p.push(v(i * s, a), v((i + 1) * s, b)) : p.push(v(i * s, b), v((i + 1) * s, a));
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(p), edgeMat(color, o));
}

function serviceStage(stage, build) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(5, 11, 7); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  sun.shadow.radius = 5; sun.shadow.bias = -0.0008;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const model = new THREE.Group(); scene.add(model);

  const cfg = build(model, scene);
  const { tick, dist = 13, look = [0, 1.2, 0], yaw = 0.6, still = 0 } = cfg;
  const drag = dragRotate(renderer.domElement);
  const l = loop(stage, renderer, scene, camera, (dt, now) => {
    tick(reduced ? still : now, dt);
    model.rotation.y = yaw + drag.step(dt, 0.12);
    const d = camera.aspect < 1 ? dist * 1.3 : camera.aspect < 1.2 ? dist * 1.12 : dist;
    camera.position.set(look[0] + d * 0.62, look[1] + d * 0.42, look[2] + d * 0.66);
    camera.lookAt(look[0], look[1], look[2]);
  });
  stage.classList.add("is-live");
  l.start();
}

/* site services — a frame going up, a tower crane lifting the next load */
function siteScene(stage) {
  serviceStage(stage, (model) => {
    const white = paper(0xf3f3f5, 0.8), grey = paper(0xe2e2e6), ink = 0x111111;
    const span = 1.25, storey = 0.95, bx = 3, bz = 2;
    const ox = (bx * span) / 2, oz = (bz * span) / 2;
    const colGeo = new THREE.BoxGeometry(0.13, storey, 0.13);
    const top = [];
    const footing = block(new THREE.BoxGeometry(bx * span + 0.7, 0.12, bz * span + 0.7), grey, ink, 0.35);
    footing.position.y = 0.06; model.add(footing);
    for (let f = 0; f < 3; f++) {
      const y0 = 0.12 + f * storey;
      for (let i = 0; i <= bx; i++) for (let j = 0; j <= bz; j++) {
        const c = block(colGeo, white, ink, 0.7);
        c.position.set(i * span - ox, y0 + storey / 2, j * span - oz);
        model.add(c);
        if (f === 2) top.push({ g: c, y0, d: (i + j) * 0.03 });
      }
      const slab = block(new THREE.BoxGeometry(bx * span + 0.25, 0.09, bz * span + 0.25), f === 2 ? white : grey, ink, 0.55);
      slab.position.set(0, y0 + storey + 0.045, 0); model.add(slab);
      if (f === 2) top.push({ g: slab, slab: true, y: slab.position.y });
    }
    // scaffold on the front face
    const sp = [], sx = ox + 0.35, sz = oz + 0.4;
    for (let x = -sx; x <= sx + 0.01; x += (2 * sx) / 6) sp.push(new THREE.Vector3(x, 0.12, sz), new THREE.Vector3(x, 3.2, sz));
    for (let y = 0.6; y <= 3.21; y += 0.65) sp.push(new THREE.Vector3(-sx, y, sz), new THREE.Vector3(sx, y, sz));
    for (let k = 0; k < 6; k += 2) {
      const x0 = -sx + (2 * sx / 6) * k, x1 = x0 + (2 * sx / 6);
      sp.push(new THREE.Vector3(x0, 0.6, sz), new THREE.Vector3(x1, 1.9, sz));
    }
    model.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sp), edgeMat(0x8e8e93, 0.6)));
    // pallet of blocks on the ground
    for (let i = 0; i < 6; i++) {
      const b = block(new THREE.BoxGeometry(0.34, 0.2, 0.22), grey, ink, 0.5);
      b.position.set(ox + 1.0 + (i % 3) * 0.36, 0.1 + Math.floor(i / 3) * 0.21, oz - 0.2);
      model.add(b);
    }
    // tower crane
    const crane = new THREE.Group(); crane.position.set(-ox - 1.1, 0, -oz - 0.6); model.add(crane);
    const H = 5.4;
    const base = block(new THREE.BoxGeometry(0.8, 0.2, 0.8), grey, ink, 0.5); base.position.y = 0.1; crane.add(base);
    const mast = truss(H, 0.3, 0.32); mast.rotation.z = Math.PI / 2; mast.position.y = 0.2; crane.add(mast);
    const slew = new THREE.Group(); slew.position.y = H + 0.2; crane.add(slew);
    const cab = block(new THREE.BoxGeometry(0.42, 0.34, 0.36), white, ink, 0.8); cab.position.set(0.1, 0.05, 0.3); slew.add(cab);
    const jib = truss(5.4, 0.24, 0.36); jib.position.set(0, 0.32, 0); slew.add(jib);
    const cjib = truss(1.7, 0.24, 0.34); cjib.rotation.z = Math.PI; cjib.position.set(0, 0.32, 0); slew.add(cjib);
    const weight = block(new THREE.BoxGeometry(0.5, 0.45, 0.4), paper(0x2a2a2d, 0.6), ink, 0.6); weight.position.set(-1.45, 0.12, 0); slew.add(weight);
    const apex = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.44, 0), new THREE.Vector3(0, 1.3, 0),
      new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(3.8, 0.44, 0),
      new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(-1.6, 0.44, 0)]), edgeMat(ink, 0.6));
    slew.add(apex);
    const trolley = block(new THREE.BoxGeometry(0.26, 0.12, 0.3), white, ink, 0.8); slew.add(trolley);
    const cableGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const cable = new THREE.Line(cableGeo, edgeMat(ink, 0.7)); slew.add(cable);
    const load = block(new THREE.BoxGeometry(0.62, 0.22, 0.4), paper(ORANGE, 0.5), 0x7a2400, 0.5); slew.add(load);

    // the crane swings from the stack to the top floor and back
    const target = new THREE.Vector3(0.2, 0, 0.1); // top floor, in model space
    const toSlew = (v) => new THREE.Vector3(v.x - crane.position.x, 0, v.z - crane.position.z);
    const a1 = toSlew(new THREE.Vector3(ox + 1.36, 0, oz - 0.2)), a2 = toSlew(target);
    const ang = (v) => -Math.atan2(v.z, v.x), r1 = Math.hypot(a1.x, a1.z), r2 = Math.hypot(a2.x, a2.z);
    const T = 9;
    return {
      dist: 20, look: [-0.7, 2.5, 0], yaw: 0.35, still: 5.2,
      tick(now) {
        const u = (now % T) / T;
        // 0–.15 hook at stack · .15–.45 lift + swing · .45–.6 lower · .6–.9 back · rest
        const go = seg(u, 0.12, 0.45), back = seg(u, 0.62, 0.92);
        const s = go * (1 - back);
        slew.rotation.y = ang(a1) + (ang(a2) - ang(a1)) * s;
        const r = r1 + (r2 - r1) * s;
        trolley.position.set(r, 0.18, 0);
        const lift = seg(u, 0.1, 0.22) * (1 - seg(u, 0.45, 0.58)) + seg(u, 0.6, 0.7) * (1 - seg(u, 0.88, 1));
        const low = s > 0.5 ? 3.25 : 0.42;               // top slab vs. ground stack, in world y
        const yWorld = low + lift * (s > 0.5 ? 1.0 : 2.6);
        const yLocal = yWorld - (H + 0.2);
        load.position.set(r, yLocal, 0);
        load.visible = u < 0.58 || u > 0.98;
        cableGeo.attributes.position.setXYZ(0, r, 0.12, 0);
        cableGeo.attributes.position.setXYZ(1, r, yLocal + 0.11, 0);
        cableGeo.attributes.position.needsUpdate = true;
        // top floor columns rise once the load lands
        top.forEach((p) => {
          const k = Math.max(0.001, seg(u, 0.55 + p.d * 0.3, 0.75 + p.d * 0.3) * (1 - seg(u, 0.95, 1)) + (u < 0.1 ? 1 - seg(u, 0, 0.001) : 0));
          if (p.slab) { p.g.visible = k > 0.95; return; }
          p.g.scale.y = k; p.g.position.y = p.y0 + (storey * k) / 2;
        });
      },
    };
  });
}

/* design services — a house model separating into its drawn layers */
function designScene(stage) {
  serviceStage(stage, (model) => {
    const white = paper(0xf4f4f6, 0.85), grey = paper(0xe3e3e7), glass = paper(0x2c2c30, 0.35), ink = 0x111111;
    const layers = [];
    const L = (i) => { const g = new THREE.Group(); model.add(g); layers[i] = g; return g; };
    // 0 · plinth with the plan drawn on it
    const l0 = L(0);
    const plinth = block(new THREE.BoxGeometry(5.6, 0.14, 4.4), grey, ink, 0.35); plinth.position.y = 0.07; l0.add(plinth);
    const W = [[-2.3, -1.7, 2.3, -1.7], [2.3, -1.7, 2.3, 1.7], [2.3, 1.7, 0.9, 1.7], [-0.6, 1.7, -2.3, 1.7], [-2.3, 1.7, -2.3, -1.7],
      [-0.4, -1.7, -0.4, 0.3], [-2.3, 0, -1.1, 0], [0.9, 1.7, 0.9, 0.7]];
    const pl = [];
    W.forEach(([a, b, c, d]) => pl.push(new THREE.Vector3(a, 0.145, b), new THREE.Vector3(c, 0.145, d)));
    l0.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pl), edgeMat(ink, 0.6)));
    // 1 · ground floor walls, glazing and the orange front door
    const l1 = L(1), h1 = 1.15;
    W.forEach(([x1, z1, x2, z2]) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const w = block(new THREE.BoxGeometry(len + 0.12, h1, 0.12), white, ink, 0.75);
      w.position.set((x1 + x2) / 2, 0.14 + h1 / 2, (z1 + z2) / 2);
      w.rotation.y = -Math.atan2(z2 - z1, x2 - x1); l1.add(w);
    });
    const gl = block(new THREE.BoxGeometry(0.85, 0.9, 0.04), glass, ink, 0.6); gl.position.set(-0.15, 0.14 + 0.5, 1.7); l1.add(gl);
    const door = block(new THREE.BoxGeometry(0.55, 0.95, 0.06), paper(ORANGE, 0.5), 0x7a2400, 0.5);
    door.position.set(0.6, 0.14 + 0.475, 1.7); l1.add(door);
    // 2 · first floor slab, cantilevered
    const l2 = L(2);
    const s1 = block(new THREE.BoxGeometry(5.2, 0.12, 3.9), white, ink, 0.6); s1.position.set(0.35, 0.14 + h1 + 0.06, 0); l2.add(s1);
    // 3 · upper volume with a ribbon window
    const l3 = L(3), y3 = 0.14 + h1 + 0.12;
    const up = block(new THREE.BoxGeometry(3.4, 1.05, 3.5), white, ink, 0.75); up.position.set(1.05, y3 + 0.525, -0.05); l3.add(up);
    const rib = block(new THREE.BoxGeometry(2.8, 0.36, 0.04), glass, ink, 0.6); rib.position.set(1.05, y3 + 0.55, 1.72); l3.add(rib);
    const rib2 = block(new THREE.BoxGeometry(0.04, 0.36, 2.4), glass, ink, 0.6); rib2.position.set(2.77, y3 + 0.55, 0); l3.add(rib2);
    // 4 · roof
    const l4 = L(4);
    const roof = block(new THREE.BoxGeometry(3.8, 0.1, 3.9), grey, ink, 0.6); roof.position.set(1.05, y3 + 1.1, -0.05); l4.add(roof);
    const T = 7;
    return {
      dist: 17.5, look: [0.2, 2.1, 0], yaw: 0.5, still: 3.6,
      tick(now) {
        const u = (now % T) / T;
        const k = seg(u, 0.22, 0.42) * (1 - seg(u, 0.72, 0.92));
        layers.forEach((g, i) => { g.position.y = i * 0.62 * k; });
      },
    };
  });
}

/* online services — drawings and quotations travelling laptop → phone */
function onlineScene(stage) {
  const tex = (w, h, draw) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.draw = (...a) => { draw(c.getContext("2d"), w, h, ...a); t.needsUpdate = true; };
    return t;
  };
  serviceStage(stage, (model) => {
    const light = paper(0xe9e9ec, 0.6), ink = 0x111111;
    // screen: a plan on the left, a BOQ filling in on the right
    const screen = tex(640, 400, (g, w, h, rows) => {
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#ececf0"; g.lineWidth = 1;
      for (let x = 0; x < 300; x += 20) { g.beginPath(); g.moveTo(x + 20, 30); g.lineTo(x + 20, h - 30); g.stroke(); }
      for (let y = 30; y < h - 20; y += 20) { g.beginPath(); g.moveTo(20, y); g.lineTo(320, y); g.stroke(); }
      g.strokeStyle = "#111"; g.lineWidth = 5;
      g.strokeRect(50, 70, 240, 260);
      g.beginPath(); g.moveTo(150, 70); g.lineTo(150, 220); g.moveTo(50, 200); g.lineTo(120, 200); g.moveTo(150, 260); g.lineTo(150, 330);
      g.moveTo(200, 330); g.lineTo(200, 250); g.lineTo(290, 250); g.stroke();
      g.fillStyle = "#111"; g.font = "600 22px sans-serif"; g.fillText("BOQ", 360, 66);
      for (let i = 0; i < 8; i++) {
        const y = 96 + i * 30, on = i < rows;
        g.fillStyle = on ? "#d2d2d7" : "#f2f2f5"; g.fillRect(360, y, 150, 12);
        g.fillStyle = on ? "#111" : "#f2f2f5"; g.fillRect(540, y, 60, 12);
      }
      g.fillStyle = rows >= 8 ? "#ff4f00" : "#f2f2f5"; g.fillRect(360, 352, 240, 16);
    });
    const phoneTex = tex(200, 400, (g, w, h, n) => {
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
      const bub = (y, right, wd, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(right ? w - 16 - wd : 16, y, wd, 34, 14); g.fill(); };
      bub(40, false, 120, "#e9e9ec"); bub(86, true, 100, "#111");
      if (n > 0) bub(132, false, 96, "#e9e9ec");
      if (n > 1) bub(178, false, 130, "#e9e9ec");
      if (n > 2) { bub(224, false, 110, "#ff4f00"); g.fillStyle = "#fff"; g.font = "600 15px sans-serif"; g.fillText("Quote.pdf", 30, 246); }
    });
    // laptop
    const lap = new THREE.Group(); lap.position.set(-0.9, 0, 0); model.add(lap);
    const base = block(new THREE.BoxGeometry(3.2, 0.1, 2.1), light, ink, 0.7); base.position.y = 0.05; lap.add(base);
    const keys = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.95), new THREE.MeshStandardMaterial({ color: 0xd8d8dc, roughness: 0.9 }));
    keys.rotation.x = -Math.PI / 2; keys.position.set(0, 0.102, -0.35); lap.add(keys);
    const pad = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.0, 0.55)), edgeMat(0x8e8e93, 0.8));
    pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.103, 0.55); lap.add(pad);
    const hinge = new THREE.Group(); hinge.position.set(0, 0.1, -1.05); hinge.rotation.x = -0.22; lap.add(hinge);
    const lid = block(new THREE.BoxGeometry(3.2, 2.05, 0.07), light, ink, 0.7); lid.position.set(0, 1.025, 0); hinge.add(lid);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.85), new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }));
    face.position.set(0, 1.03, 0.037); hinge.add(face);
    // phone, leaning on a small stand
    const ph = new THREE.Group(); ph.position.set(2.0, 0, 0.6); ph.rotation.y = 0.35; model.add(ph);
    const stand = block(new THREE.BoxGeometry(0.7, 0.1, 0.5), paper(0xe2e2e6), ink, 0.5); stand.position.y = 0.05; ph.add(stand);
    const tilt = new THREE.Group(); tilt.position.set(0, 0.1, 0); tilt.rotation.x = -0.3; ph.add(tilt);
    const body = block(new THREE.BoxGeometry(0.72, 1.44, 0.07), paper(0x1a1a1c, 0.5), ink, 0.6); body.position.y = 0.72; tilt.add(body);
    const pface = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.3), new THREE.MeshBasicMaterial({ map: phoneTex, toneMapped: false }));
    pface.position.set(0, 0.72, 0.037); tilt.add(pface);
    // three sheets in flight
    const sheets = [0, 1, 2].map((i) => {
      const geo = new THREE.BoxGeometry(0.42, 0.56, 0.01);
      const s = block(geo, paper(i === 2 ? ORANGE : 0xffffff, 0.6), i === 2 ? 0x7a2400 : ink, 0.7);
      s.children.forEach((c) => { c.material = c.material.clone(); c.material.transparent = true; });
      model.add(s); return s;
    });
    const A = new THREE.Vector3(-0.9, 1.4, -0.7), B = new THREE.Vector3(1.85, 1.0, 0.75), M = new THREE.Vector3(0.4, 3.0, 0);
    const curve = new THREE.QuadraticBezierCurve3(A, M, B);
    const T = 6;
    let lastRows = -1, lastN = -1;
    return {
      dist: 11, look: [0.3, 0.9, 0], yaw: 0.25, still: 5.4,
      tick(now) {
        const u = (now % T) / T;
        const rows = Math.min(8, Math.floor(u * 16));
        if (rows !== lastRows) { screen.draw(rows); lastRows = rows; }
        let n = 0;
        sheets.forEach((s, i) => {
          const t = clamp01((u - 0.5 - i * 0.12) / 0.22);
          s.visible = t > 0 && t < 1;
          if (t >= 1) n = i + 1;
          s.position.copy(curve.getPoint(smooth(t)));
          s.rotation.set(-0.3, -0.5 + t * 0.6, Math.sin(t * Math.PI) * 0.5);
          const o = Math.min(1, Math.sin(t * Math.PI) * 3);
          s.children.forEach((c) => { c.material.opacity = (c.isLineSegments ? 0.7 : 1) * o; });
        });
        if (u < 0.5) n = 0;
        if (n !== lastN) { phoneTex.draw(n); lastN = n; }
      },
    };
  });
}

/* additional services — a cube under test, and the keys at handover */
function extrasScene(stage) {
  serviceStage(stage, (model) => {
    const white = paper(0xf3f3f5, 0.8), grey = paper(0xe2e2e6), metal = paper(0x9a9aa0, 0.45), ink = 0x111111;
    const press = new THREE.Group(); press.position.set(-0.9, 0, 0); model.add(press);
    const base = block(new THREE.BoxGeometry(2.0, 0.42, 1.4), white, ink, 0.75); base.position.y = 0.21; press.add(base);
    [-0.72, 0.72].forEach((x) => {
      const c = block(new THREE.CylinderGeometry(0.075, 0.075, 2.7, 20), metal, ink, 0.25); c.position.set(x, 0.42 + 1.35, 0); press.add(c);
    });
    const head = block(new THREE.BoxGeometry(2.0, 0.36, 0.6), white, ink, 0.75); head.position.y = 0.42 + 2.7; press.add(head);
    const lower = block(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 32), metal, ink, 0.4); lower.position.y = 0.46; press.add(lower);
    const ram = new THREE.Group(); press.add(ram);
    const rod = block(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 28), metal, ink, 0.3); rod.position.y = 0.6; ram.add(rod);
    const platen = block(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 32), metal, ink, 0.4); platen.position.y = 0; ram.add(platen);
    const cubeMat = paper(0xd9d9dd, 0.95);
    const cube = block(new THREE.BoxGeometry(0.56, 0.56, 0.56), cubeMat, ink, 0.6); cube.position.y = 0.5 + 0.28; press.add(cube);
    const grey3 = new THREE.Color(0xd9d9dd), hot = new THREE.Color(ORANGE);
    // gauge dial on the base
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    dial.position.set(0.55, 0.24, 0.701); press.add(dial);
    const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CircleGeometry(0.16, 32)), edgeMat(ink, 0.8)); ring.position.copy(dial.position); press.add(ring);
    const needle = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.13), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    needle.geometry.translate(0, 0.055, 0); needle.position.set(0.55, 0.24, 0.703); press.add(needle);

    // handover: a document set with the keys on top
    const docs = new THREE.Group(); docs.position.set(1.45, 0, 0.35); docs.rotation.y = 0.35; model.add(docs);
    for (let i = 0; i < 4; i++) {
      const d = block(new THREE.BoxGeometry(1.15, 0.05, 1.55), i === 3 ? white : grey, ink, 0.6);
      d.position.set(i * 0.02, 0.025 + i * 0.052, -i * 0.015); d.rotation.y = (i % 2 ? -1 : 1) * 0.04; docs.add(d);
    }
    const lines = [];
    for (let i = 0; i < 6; i++) { const z = -0.55 + i * 0.16, w = i === 0 ? 0.5 : 0.85; lines.push(new THREE.Vector3(-0.45, 0.235, z), new THREE.Vector3(-0.45 + w, 0.235, z)); }
    docs.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), edgeMat(0x8e8e93, 0.8)));
    const key = new THREE.Group(); docs.add(key);
    const keyMat = paper(0x1a1a1c, 0.4);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.055, 14, 36), keyMat); bow.castShadow = true; key.add(bow);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.075, 0.05), keyMat); shaft.position.x = 0.5; shaft.castShadow = true; key.add(shaft);
    [0.62, 0.74].forEach((x, i) => { const t = new THREE.Mesh(new THREE.BoxGeometry(0.07, i ? 0.1 : 0.14, 0.05), keyMat); t.position.set(x, -0.08 - (i ? 0 : 0.02), 0); key.add(t); });
    key.rotation.x = -Math.PI / 2;
    const T = 5;
    return {
      dist: 11.5, look: [0.1, 1.15, 0], yaw: 0.3, still: 2.4,
      tick(now) {
        const u = (now % T) / T;
        const down = seg(u, 0.05, 0.35) * (1 - seg(u, 0.7, 0.92));
        const load = seg(u, 0.35, 0.6) * (1 - seg(u, 0.68, 0.78));
        cube.scale.set(1 + load * 0.015, 1 - load * 0.025, 1 + load * 0.015);
        cube.position.y = 0.5 + 0.28 * cube.scale.y;
        ram.position.y = 0.5 + 0.56 * cube.scale.y + 0.04 + (1 - down) * 0.9;
        const Lr = 2.94 - ram.position.y - 0.04;
        rod.scale.y = Math.max(0.05, Lr / 1.2); rod.position.y = 0.04 + Lr / 2;
        cubeMat.color.copy(grey3).lerp(hot, load * 0.9);
        needle.rotation.z = 1.9 - load * 3.2;
        key.position.set(-0.15, 0.32 + Math.sin(now * 1.2) * 0.04, 0.1);
        key.rotation.z = 0.5 + Math.sin(now * 0.8) * 0.08;
      },
    };
  });
}

/* ─────────────── 10 · materials page "Shop by stage" cards ───────────────
   The homepage materials, regrouped per stage on a dark card. */
function stageCardScene(stage, kind) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1.6, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x202024, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-5, 8, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 1.2); rim.position.set(6, 3, -6); scene.add(rim);

  const light = paper(0xe9e9ec, 0.8), pvc = paper(0xf2f2f4, 0.4), accent = paper(ORANGE, 0.5);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.32, metalness: 0.75 });
  const [cement, rebar, bricks, elbow, tiles] = materialModels();
  const parts = [];
  const put = (obj, x, y, z, s = 1, ry = 0) => {
    const h = new THREE.Group(); h.add(obj); h.position.set(x, y, z); h.scale.setScalar(s); h.rotation.y = ry;
    h.userData = { y, phase: parts.length * 1.3 }; parts.push(h); return h;
  };
  const model = new THREE.Group(); scene.add(model);

  if (kind === "grey") {
    model.add(put(cement, -1.75, 0.05, -0.2, 1, 0.5));
    model.add(put(bricks, 1.55, 0.1, -0.3, 0.95, -0.35));
    model.add(put(rebar, 0, -0.45, 1.0, 0.85, 0.15));
  } else if (kind === "finish") {
    model.add(put(tiles, -1.7, 0, 0, 1.15, 0.3));
    // wash basin with a steel tap
    const basin = new THREE.Group();
    const prof = [[0, -0.36], [0.42, -0.36], [0.7, -0.14], [0.86, 0.16], [0.86, 0.22], [0.78, 0.22], [0.66, -0.06], [0.4, -0.27], [0, -0.27]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    basin.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), paper(0xfafafa, 0.25)));
    const tapPath = new THREE.CurvePath();
    tapPath.add(new THREE.LineCurve3(new THREE.Vector3(0, 0.2, -0.8), new THREE.Vector3(0, 0.55, -0.8)));
    tapPath.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.55, -0.8), new THREE.Vector3(0, 0.72, -0.8), new THREE.Vector3(0, 0.72, -0.55)));
    tapPath.add(new THREE.LineCurve3(new THREE.Vector3(0, 0.72, -0.55), new THREE.Vector3(0, 0.66, -0.4)));
    basin.add(new THREE.Mesh(new THREE.TubeGeometry(tapPath, 40, 0.06, 14, false), steel));
    model.add(put(basin, 1.45, 0.05, -0.1, 1, 0));
    // paint tin with an orange lid
    const tin = new THREE.Group();
    tin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.66, 40), light));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.06, 40), accent); lid.position.y = 0.36; tin.add(lid);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 8, 40, Math.PI), steel); handle.position.y = 0.36; handle.rotation.set(-1.25, 0.3, 0); tin.add(handle);
    model.add(put(tin, -0.05, -0.35, 1.25, 0.9, 0));
  } else {
    // a bundle of pipes, the elbow, and a tee with an orange socket
    const bundle = new THREE.Group();
    const pg = new THREE.CylinderGeometry(0.2, 0.2, 3.0, 28, 1, true), bore = new THREE.CylinderGeometry(0.15, 0.15, 3.0, 28, 1, true);
    const inner = paper(0xbdbdc2, 0.6); inner.side = THREE.BackSide;
    const capG = new THREE.RingGeometry(0.15, 0.2, 28);
    [[0, 0], [0.41, 0], [-0.41, 0], [0.205, 0.355], [-0.205, 0.355], [0, 0.71]].forEach(([zz, yy]) => {
      const p = new THREE.Group();
      p.add(new THREE.Mesh(pg, pvc)); p.add(new THREE.Mesh(bore, inner));
      [1.5, -1.5].forEach((y) => { const c = new THREE.Mesh(capG, pvc); c.position.y = y; c.rotation.x = y > 0 ? -Math.PI / 2 : Math.PI / 2; p.add(c); });
      p.rotation.z = Math.PI / 2; p.position.set(0, yy, zz); bundle.add(p);
    });
    bundle.position.y = -0.3;
    model.add(put(bundle, 0, 0, -0.8, 0.95, 0.25));
    model.add(put(elbow, 1.65, 0.05, 0.9, 0.8, -0.4));
    const tee = new THREE.Group();
    const run = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 28), pvc); run.rotation.z = Math.PI / 2; tee.add(run);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.62, 28), pvc); br.position.y = 0.31; tee.add(br);
    [[-0.62, 0, accent], [0.62, 0, pvc]].forEach(([x, , m]) => { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.24, 28), m); s.rotation.z = Math.PI / 2; s.position.x = x; tee.add(s); });
    const s3 = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.24, 28), pvc); s3.position.y = 0.6; tee.add(s3);
    model.add(put(tee, -1.75, -0.45, 1.25, 0.85, 0.5));
  }

  let hover = 0, hoverT = 0;
  const card = stage.closest(".cat-card") || stage;
  card.addEventListener("pointerenter", () => { hoverT = 1; });
  card.addEventListener("pointerleave", () => { hoverT = 0; });
  const drag = dragRotate(renderer.domElement);
  const tick = (dt, now) => {
    hover += (hoverT - hover) * Math.min(1, dt * 4);
    parts.forEach((h, i) => {
      h.position.y = h.userData.y + Math.sin(now * 1.1 + h.userData.phase) * 0.06 + hover * 0.12;
      h.children[0].rotation.y = now * (0.18 + hover * 0.5) * (i % 2 ? -1 : 1);
    });
    model.rotation.y = drag.step(dt, 0);
    const a = camera.aspect || 1.6;
    const d = Math.min(18, Math.max(9, 7.6 / (0.4617 * a)));
    camera.position.set(0, d * 0.36, d);
    camera.lookAt(0, 0.3, 0.2);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
}


/* ─────────────── 11 · design studio (design.html) ───────────────
   One viewer, twelve small models: the page tells it which service is
   open. Models share the paper-and-ink look, one orange element each. */
export function designModel(id) {
  const ink = 0x111111;
  const white = paper(0xf4f4f6, 0.85), grey = paper(0xe2e2e6), mid = paper(0xcfcfd4, 0.9);
  const glass = paper(0x2c2c30, 0.35), accent = paper(ORANGE, 0.5);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.35, metalness: 0.7 });
  const g = new THREE.Group();
  let tick = () => {};
  let dist = 12, lookY = 1.0;
  const B = (w, h, d, x, y, z, mat = white, eo = 0.75, parent = g) => {
    const b = block(new THREE.BoxGeometry(w, h, d), mat, mat === accent ? 0x7a2400 : ink, mat === accent ? 0.5 : eo);
    b.position.set(x, y + h / 2, z); parent.add(b); return b;
  };
  const L = (pts, color = ink, o = 0.7, parent = g) => {
    const v = []; for (let i = 0; i < pts.length; i += 3) v.push(new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]));
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(v), edgeMat(color, o)); parent.add(l); return l;
  };
  const sheet = (w, d, y = 0, parent = g) => {
    const s = block(new THREE.BoxGeometry(w, 0.04, d), paper(0xfbfbfc, 0.95), ink, 0.35);
    s.position.y = y + 0.02; parent.add(s); return s;
  };
  // a plan as wall segments [x1,z1,x2,z2] drawn on a sheet
  const planLines = (W, y, parent = g, o = 0.75) => {
    const p = []; W.forEach(([a, b, c, d]) => p.push(a, y, b, c, y, d)); return L(p, ink, o, parent);
  };
  const tree = (x, z, s = 1, parent = g) => {
    const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s); parent.add(t);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.6, 8), mid); trunk.position.y = 0.3; trunk.castShadow = true; t.add(trunk);
    const crown = block(new THREE.IcosahedronGeometry(0.42, 1), white, ink, 0.35); crown.position.y = 0.9; t.add(crown);
    return t;
  };
  const house = (parent = g) => {
    const h = new THREE.Group(); parent.add(h);
    B(3.2, 1.0, 2.4, 0, 0, 0, white, 0.75, h);
    B(3.6, 0.1, 2.8, 0.2, 1.0, 0, grey, 0.6, h);
    B(2.0, 0.9, 2.2, 0.6, 1.1, -0.1, white, 0.75, h);
    B(2.3, 0.08, 2.5, 0.6, 2.0, -0.1, grey, 0.6, h);
    B(1.4, 0.32, 0.04, 0.6, 1.4, 1.0, glass, 0.6, h);
    B(1.0, 0.6, 0.04, -0.8, 0.2, 1.2, glass, 0.6, h);
    return h;
  };
  const W1 = [[-1.6, -1.2, 1.6, -1.2], [1.6, -1.2, 1.6, 1.2], [1.6, 1.2, 0.3, 1.2], [-0.4, 1.2, -1.6, 1.2], [-1.6, 1.2, -1.6, -1.2],
    [-0.3, -1.2, -0.3, 0.2], [-1.6, 0, -0.9, 0], [0.6, 1.2, 0.6, 0.4], [0.6, -0.2, 1.6, -0.2]];

  switch (id) {
    case "arch": { // house on its drawing sheet, the plan visible around it
      sheet(5.4, 4.0);
      planLines(W1.map(([a, b, c, d]) => [a - 0.9, b, c - 0.9, d]), 0.045, g, 0.35);
      const h = house(); h.scale.setScalar(0.8); h.position.set(0.6, 0.04, 0.1);
      B(0.4, 0.62, 0.04, -0.15, 0.04, 1.08, accent);
      L([-2.5, 0.05, 1.8, -1.6, 0.05, 1.8, -2.5, 0.05, 1.7, -2.5, 0.05, 1.9, -1.6, 0.05, 1.7, -1.6, 0.05, 1.9], ink, 0.5);
      tick = (t) => { h.position.y = 0.04 + Math.max(0, Math.sin(t * 0.9)) * 0.25; };
      break;
    }
    case "structural": { // a frame with its rebar showing through the concrete
      const conc = new THREE.MeshStandardMaterial({ color: 0xf2f2f4, roughness: 0.85, transparent: true, opacity: 0.9 });
      const cols = [[-1.3, -0.8], [0, -0.8], [1.3, -0.8], [-1.3, 0.8], [0, 0.8], [1.3, 0.8]];
      B(3.4, 0.12, 2.3, 0, 0, 0, grey, 0.4);
      const shells = [];
      for (let f = 0; f < 2; f++) {
        cols.forEach(([x, z]) => shells.push(B(0.22, 1.1, 0.22, x, 0.12 + f * 1.2, z, conc, 0.5)));
        shells.push(B(2.84, 0.18, 0.18, 0, 1.22 + f * 1.2, -0.8, conc, 0.5), B(2.84, 0.18, 0.18, 0, 1.22 + f * 1.2, 0.8, conc, 0.5));
        [-1.3, 0, 1.3].forEach((x) => shells.push(B(0.18, 0.18, 1.78, x, 1.22 + f * 1.2, 0, conc, 0.5)));
      }
      // rebar cages: four bars per column, orange stirrups on the front-left column
      const bars = [];
      cols.forEach(([x, z]) => { [[-0.06, -0.06], [0.06, -0.06], [0.06, 0.06], [-0.06, 0.06]].forEach(([a, b]) => bars.push(x + a, 0.12, z + b, x + a, 2.5, z + b)); });
      L(bars, 0x55555a, 0.9);
      const st = [];
      for (let y = 0.25; y < 2.45; y += 0.18) { const x = -1.3, z = 0.8, r = 0.075; st.push(x - r, y, z - r, x + r, y, z - r, x + r, y, z - r, x + r, y, z + r, x + r, y, z + r, x - r, y, z + r, x - r, y, z + r, x - r, y, z - r); }
      L(st, ORANGE, 1);
      tick = (t) => { conc.opacity = 0.35 + 0.55 * (0.5 + 0.5 * Math.cos(t * 0.9)); };
      dist = 11.5; lookY = 1.1;
      break;
    }
    case "interior": { // a room cut open: sofa, table, rug and an orange lamp
      B(4.0, 0.1, 3.2, 0, 0, 0, grey, 0.5);
      B(4.0, 2.0, 0.1, 0, 0.1, -1.55, white, 0.6);
      B(0.1, 2.0, 3.2, -1.95, 0.1, 0, white, 0.6);
      B(1.6, 0.9, 0.02, 0.6, 0.7, -1.49, glass, 0.6);
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5), paper(0xd9d9de, 1)); rug.rotation.x = -Math.PI / 2; rug.position.set(0.1, 0.105, 0.1); rug.receiveShadow = true; g.add(rug);
      B(2.0, 0.35, 0.8, -0.2, 0.1, -0.9, white); B(2.0, 0.4, 0.18, -0.2, 0.45, -1.22, white); B(0.18, 0.3, 0.8, -1.12, 0.45, -0.9, white); B(0.18, 0.3, 0.8, 0.72, 0.45, -0.9, white);
      const table = B(0.9, 0.06, 0.55, 0.1, 0.42, 0.3, white);
      [[-0.38, -0.22], [0.38, -0.22], [-0.38, 0.22], [0.38, 0.22]].forEach(([x, z]) => B(0.04, 0.32, 0.04, 0.1 + x, 0.1, 0.3 + z, mid, 0.4));
      B(0.03, 1.2, 0.03, 1.35, 0.1, -1.1, mid, 0.4);
      const shade = block(new THREE.CylinderGeometry(0.16, 0.26, 0.28, 24, 1, true), accent, 0x7a2400, 0.5); shade.position.set(1.35, 1.36, -1.1); g.add(shade);
      B(0.6, 0.02, 0.4, 0.15, 0.48, 0.3, glass, 0.4);
      tick = (t) => { shade.rotation.y = t * 0.3; table.position.y = 0.45 + Math.sin(t) * 0; };
      dist = 12.5; lookY = 0.8;
      break;
    }
    case "exterior": { // a facade with vertical fins, canopy and an orange entrance
      B(4.4, 0.1, 2.6, 0, 0, 0, grey, 0.4);
      B(3.4, 2.2, 1.8, 0, 0.1, -0.2, white);
      B(2.0, 1.2, 0.04, 0.5, 0.95, 0.71, glass, 0.6);
      for (let i = 0; i < 9; i++) B(0.06, 1.3, 0.22, -0.45 + i * 0.25, 0.9, 0.82, white, 0.6);
      B(1.6, 0.08, 0.9, -1.0, 0.95, 0.95, white, 0.7);
      B(0.5, 0.85, 0.04, -1.2, 0.1, 0.71, accent);
      B(1.2, 0.04, 0.04, -1.0, 2.3, 0.71, mid, 0.4);
      const trees = [tree(1.9, 0.9, 0.9), tree(-2.0, -0.6, 1.1)];
      tick = (t) => trees.forEach((tr, i) => { tr.rotation.z = Math.sin(t * 1.3 + i) * 0.03; });
      dist = 12; lookY = 1.1;
      break;
    }
    case "2d": { // a sheet whose plan draws itself, dimensions and a north arrow
      const s = new THREE.Group(); s.rotation.x = -0.05; g.add(s);
      sheet(5.0, 3.6, 0, s);
      const pl = planLines(W1, 0.05, s, 0.9);
      const dims = L([-1.6, 0.05, 1.6, 1.6, 0.05, 1.6, -1.6, 0.05, 1.5, -1.6, 0.05, 1.7, 1.6, 0.05, 1.5, 1.6, 0.05, 1.7, 2.0, 0.05, -1.2, 2.0, 0.05, 1.2, 1.9, 0.05, -1.2, 2.1, 0.05, -1.2, 1.9, 0.05, 1.2, 2.1, 0.05, 1.2], ink, 0.4, s);
      L([1.75, 0.05, -1.65, 2.35, 0.05, -1.65, 2.35, 0.05, -1.65, 2.35, 0.05, -1.25, 1.75, 0.05, -1.25, 2.35, 0.05, -1.25], ink, 0.5, s);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 3), accent); arrow.rotation.x = -Math.PI / 2; arrow.position.set(-2.1, 0.08, -1.3); s.add(arrow);
      const n = W1.length;
      tick = (t) => {
        const u = (t % 6) / 6, k = Math.min(1, u / 0.5);
        pl.geometry.setDrawRange(0, Math.ceil(k * n) * 2);
        dims.material.opacity = u > 0.5 ? 0.4 : 0;
      };
      dist = 12; lookY = 0;
      break;
    }
    case "3dmodel": { // the same house as wireframe and solid, crossfading
      const h = house(); h.position.y = 0.05;
      B(4.2, 0.05, 3.2, 0, 0, 0, grey, 0.3);
      const door = B(0.4, 0.62, 0.04, -0.6, 0.05, 1.22, accent);
      const meshes = []; h.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; meshes.push(o); } });
      tick = (t) => { const k = 0.5 + 0.5 * Math.cos(t * 0.8); meshes.forEach((m) => { m.material.opacity = 0.08 + 0.92 * k; m.castShadow = k > 0.5; }); };
      dist = 11; lookY = 0.9;
      break;
    }
    case "3dviz": { // a camera orbiting the house, its view cone in orange
      const h = house(); h.scale.setScalar(0.85);
      B(4.2, 0.05, 3.2, 0, 0, 0, grey, 0.3);
      const rig = new THREE.Group(); g.add(rig);
      const cam = new THREE.Group(); rig.add(cam); cam.position.set(2.6, 1.5, 0);
      B(0.36, 0.26, 0.24, 0, -0.13, 0, paper(0x1a1a1c, 0.5), 0.6, cam);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 20), paper(0x1a1a1c, 0.4)); lens.rotation.z = Math.PI / 2; lens.position.x = -0.24; cam.add(lens);
      const fr = []; const tip = [-0.3, 0, 0];
      [[-2.1, 0.8, 0.9], [-2.1, 0.8, -0.9], [-2.1, -1.1, -0.9], [-2.1, -1.1, 0.9]].forEach((c) => fr.push(...tip, ...c));
      fr.push(-2.1, 0.8, 0.9, -2.1, 0.8, -0.9, -2.1, 0.8, -0.9, -2.1, -1.1, -0.9, -2.1, -1.1, -0.9, -2.1, -1.1, 0.9, -2.1, -1.1, 0.9, -2.1, 0.8, 0.9);
      L(fr, ORANGE, 0.85, cam);
      tick = (t) => { rig.rotation.y = t * 0.35; };
      dist = 12.5; lookY = 1.0;
      break;
    }
    case "working": { // a fanned A1 set, the top sheet showing a wall section
      const sheets = [];
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Group(); g.add(s); sheets.push(s);
        sheet(3.8, 2.7, 0, s);
        L([1.1, 0.045, 0.85, 1.85, 0.045, 0.85, 1.1, 0.045, 0.85, 1.1, 0.045, 1.3], ink, 0.5, s);
        s.position.y = i * 0.045;
      }
      const top = sheets[4];
      L([-1.2, 0.05, -0.9, -1.2, 0.05, 0.9, -0.8, 0.05, -0.9, -0.8, 0.05, 0.9, -1.2, 0.05, -0.2, 0.6, 0.05, -0.2, -0.8, 0.05, 0.2, 0.6, 0.05, 0.2,
        0.6, 0.05, -0.2, 0.6, 0.05, 0.2, -1.0, 0.05, -0.9, -1.0, 0.05, 0.9], ink, 0.8, top);
      const hatch = []; for (let x = -1.15; x < -0.8; x += 0.08) hatch.push(x, 0.05, -0.9, x + 0.05, 0.05, -0.75);
      L(hatch, ink, 0.35, top);
      const stamp = block(new THREE.BoxGeometry(0.6, 0.02, 0.32), accent, 0x7a2400, 0.5); stamp.position.set(1.2, 0.06, -0.9); top.add(stamp);
      tick = (t) => sheets.forEach((s, i) => { s.rotation.y = (i - 2) * 0.07 * (0.6 + 0.4 * Math.sin(t * 0.8)); });
      dist = 11; lookY = 0.1;
      break;
    }
    case "construction-dwg": { // the drawing set out on the ground: grid, pegs and the frame
      B(5.2, 0.05, 3.8, 0, 0, 0, grey, 0.3);
      const grid = []; [-1.8, -0.6, 0.6, 1.8].forEach((x) => grid.push(x, 0.06, -1.7, x, 0.06, 1.7)); [-1.2, 0, 1.2].forEach((z) => grid.push(-2.4, 0.06, z, 2.4, 0.06, z));
      L(grid, ink, 0.35);
      const pegs = [];
      [-1.8, -0.6, 0.6, 1.8].forEach((x) => [-1.2, 0, 1.2].forEach((z) => {
        const p = block(new THREE.BoxGeometry(0.08, 0.26, 0.08), accent, 0x7a2400, 0.5); p.position.set(x, 0.18, z); g.add(p); pegs.push(p);
      }));
      const cols = [];
      [-1.8, -0.6, 0.6].forEach((x) => [-1.2, 0].forEach((z) => cols.push(B(0.16, 1.2, 0.16, x, 0.05, z, white, 0.7))));
      const slab = B(2.7, 0.1, 1.5, -0.6, 1.25, -0.6, white, 0.6);
      tick = (t) => {
        const u = (t % 6) / 6, k = smooth(clamp01((u - 0.15) / 0.4));
        cols.forEach((c) => { c.scale.y = Math.max(0.001, k); c.position.y = 0.05 + 0.6 * k; });
        slab.visible = u > 0.6 && u < 0.97; pegs.forEach((p) => { p.visible = k < 0.99 || u > 0.97; });
      };
      dist = 11; lookY = 0.5;
      break;
    }
    case "renovation": { // an existing house, a new wing sliding into place
      B(4.6, 0.05, 3.0, 0, 0, 0, grey, 0.3);
      B(2.2, 1.3, 2.0, -0.9, 0.05, 0, mid, 0.6);
      const roof = new THREE.Shape(); roof.moveTo(-1.15, 0); roof.lineTo(1.15, 0); roof.lineTo(0, 0.7); roof.closePath();
      const rg = new THREE.ExtrudeGeometry(roof, { depth: 2.1, bevelEnabled: false }); rg.translate(0, 0, -1.05);
      const r = block(rg, mid, ink, 0.6); r.position.set(-0.9, 1.35, 0); g.add(r);
      B(0.8, 0.5, 0.04, -0.9, 0.5, 1.0, glass, 0.6);
      const wing = new THREE.Group(); g.add(wing);
      B(1.7, 1.0, 1.6, 0, 0.05, 0, white, 0.8, wing);
      B(1.9, 0.08, 1.8, 0, 1.05, 0, white, 0.6, wing);
      B(0.5, 0.8, 0.04, -0.3, 0.05, 0.81, accent, 0.5, wing);
      B(0.6, 0.4, 0.04, 0.35, 0.45, 0.81, glass, 0.6, wing);
      tick = (t) => { const u = (t % 6) / 6, k = smooth(clamp01((u - 0.1) / 0.35)) * (1 - smooth(clamp01((u - 0.85) / 0.15))); wing.position.set(1.15, (1 - k) * 1.6, 0.2); };
      dist = 11.5; lookY = 0.9;
      break;
    }
    case "landscape": { // plot with path, pool, lawn and trees
      B(5.2, 0.12, 3.8, 0, 0, 0, grey, 0.35);
      B(2.0, 0.9, 1.5, -1.4, 0.12, -0.9, white);
      B(2.3, 0.08, 1.8, -1.4, 1.02, -0.9, grey, 0.6);
      const pool = B(1.6, 0.04, 0.8, 1.2, 0.12, -1.1, glass, 0.5);
      for (let i = 0; i < 5; i++) B(0.5, 0.03, 0.32, -0.4 + i * 0.18, 0.12, 0.3 + i * 0.32, white, 0.5);
      const lawn = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.5), paper(0xdedee3, 1)); lawn.rotation.x = -Math.PI / 2; lawn.position.set(1.4, 0.125, 0.8); lawn.receiveShadow = true; g.add(lawn);
      B(0.8, 0.22, 0.28, 1.4, 0.12, 0.2, accent);
      const trees = [tree(2.2, 1.4, 0.8), tree(0.7, 1.4, 0.65), tree(-2.2, 1.2, 0.9), tree(2.3, -0.2, 0.6)];
      tick = (t) => { trees.forEach((tr, i) => { tr.rotation.z = Math.sin(t * 1.2 + i) * 0.04; }); pool.children[0].material.color.setHSL(0, 0, 0.17 + Math.sin(t * 1.5) * 0.02); };
      dist = 11.5; lookY = 0.4;
      break;
    }
    default: { // anything else: a gate, a dome and a signboard
      B(5.0, 0.05, 3.0, 0, 0, 0, grey, 0.3);
      B(1.6, 0.8, 0.2, -1.5, 0.05, 0.6, white); B(1.6, 0.8, 0.2, 1.0, 0.05, 0.6, white);
      B(0.3, 1.1, 0.3, -0.55, 0.05, 0.6, white); B(0.3, 1.1, 0.3, 0.05, 0.05, 0.6, white);
      B(1.3, 1.1, 1.3, 0.2, 0.05, -0.8, white);
      const dome = block(new THREE.SphereGeometry(0.6, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), white, ink, 0.3); dome.position.set(0.2, 1.15, -0.8); g.add(dome);
      const sign = new THREE.Group(); sign.position.set(-1.6, 0.05, -0.7); g.add(sign);
      B(0.06, 1.3, 0.06, -0.4, 0, 0, mid, 0.4, sign); B(0.06, 1.3, 0.06, 0.4, 0, 0, mid, 0.4, sign);
      B(1.1, 0.5, 0.06, 0, 0.95, 0, accent, 0.5, sign);
      tick = (t) => { sign.rotation.y = Math.sin(t * 0.7) * 0.25; };
      dist = 11.5; lookY = 0.7;
    }
  }
  return { group: g, tick, dist, lookY };
}

export function designStudioScene(stage, getId) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(5, 11, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.radius = 5; sun.shadow.bias = -0.0008; scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const holder = new THREE.Group(); scene.add(holder);
  const cache = {};
  let cur = null, curId = null, swap = 1, dist = 12, lookY = 1;
  const show = (id) => {
    if (id === curId) return;
    curId = id;
    if (cur) holder.remove(cur.group);
    cur = cache[id] || (cache[id] = designModel(id));
    holder.add(cur.group); swap = 0;
    stage.setAttribute("aria-label", "3D model: " + (stage.dataset["label_" + id] || id));
  };
  show(getId() || "arch");
  document.addEventListener("design:select", (e) => { show(e.detail); l.start(); });
  const drag = dragRotate(renderer.domElement);
  const tick = (dt, now) => {
    const t = reduced ? 3 : now;
    cur.tick(t);
    swap = Math.min(1, swap + dt * 2.5);
    const e = 1 - Math.pow(1 - swap, 3);
    holder.scale.setScalar(0.9 + 0.1 * e);
    holder.position.y = (1 - e) * -0.3;
    holder.rotation.y = 0.55 + drag.step(dt, 0.12) + (1 - e) * 0.4;
    dist += (cur.dist - dist) * Math.min(1, dt * 6); lookY += (cur.lookY - lookY) * Math.min(1, dt * 6);
    const d = camera.aspect < 1 ? dist * 1.35 : camera.aspect < 1.25 ? dist * 1.12 : dist;
    camera.position.set(d * 0.62, lookY + d * 0.45, d * 0.66);
    camera.lookAt(0, lookY, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
}


/* ─────────────── 12 · suppliers + daily updates ─────────────── */
const _ink = 0x111111;
function _B(parent, w, h, d, x, y, z, mat, eo = 0.75) {
  const isAcc = mat.color && mat.color.getHex() === ORANGE;
  const b = block(new THREE.BoxGeometry(w, h, d), mat, isAcc ? 0x7a2400 : _ink, isAcc ? 0.5 : eo);
  b.position.set(x, y + h / 2, z); parent.add(b); return b;
}
export function basinModel() {
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.32, metalness: 0.75 });
  const basin = new THREE.Group();
  const prof = [[0, -0.36], [0.42, -0.36], [0.7, -0.14], [0.86, 0.16], [0.86, 0.22], [0.78, 0.22], [0.66, -0.06], [0.4, -0.27], [0, -0.27]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  basin.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), paper(0xfafafa, 0.25)));
  const tapPath = new THREE.CurvePath();
  tapPath.add(new THREE.LineCurve3(new THREE.Vector3(0, 0.2, -0.8), new THREE.Vector3(0, 0.55, -0.8)));
  tapPath.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.55, -0.8), new THREE.Vector3(0, 0.72, -0.8), new THREE.Vector3(0, 0.72, -0.55)));
  tapPath.add(new THREE.LineCurve3(new THREE.Vector3(0, 0.72, -0.55), new THREE.Vector3(0, 0.66, -0.4)));
  basin.add(new THREE.Mesh(new THREE.TubeGeometry(tapPath, 40, 0.06, 14, false), steel));
  return basin;
}
export function tinModel() {
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.32, metalness: 0.75 });
  const tin = new THREE.Group();
  tin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.66, 40), paper(0xe9e9ec, 0.8)));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.06, 40), paper(ORANGE, 0.5)); lid.position.y = 0.36; tin.add(lid);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 8, 40, Math.PI), steel); handle.position.y = 0.36; handle.rotation.set(-1.25, 0.3, 0); tin.add(handle);
  tin.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return tin;
}
/* a depot shed with a roller door and pallets */
export function warehouseModel(accentDoor = false) {
  const g = new THREE.Group(), white = paper(0xf4f4f6, 0.85), grey = paper(0xe2e2e6);
  _B(g, 2.6, 1.1, 1.8, 0, 0, 0, white);
  const roof = new THREE.Shape(); roof.moveTo(-1.4, 0); roof.lineTo(1.4, 0); roof.lineTo(0, 0.45); roof.closePath();
  const rg = new THREE.ExtrudeGeometry(roof, { depth: 1.95, bevelEnabled: false }); rg.translate(0, 0, -0.975);
  const r = block(rg, grey, _ink, 0.6); r.position.y = 1.1; g.add(r);
  _B(g, 1.0, 0.8, 0.04, 0.4, 0, 0.91, accentDoor ? paper(ORANGE, 0.5) : paper(0x2c2c30, 0.4), 0.6);
  const lines = []; for (let y = 0.1; y < 0.8; y += 0.1) lines.push(new THREE.Vector3(-0.1, y, 0.935), new THREE.Vector3(0.9, y, 0.935));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), edgeMat(_ink, accentDoor ? 0.2 : 0.4)));
  _B(g, 0.45, 0.3, 0.45, -0.8, 0, 1.25, grey, 0.5); _B(g, 0.45, 0.3, 0.45, -0.8, 0.3, 1.25, grey, 0.5);
  return g;
}
/* a flatbed truck facing +x */
export function truckModel(cabAccent = true) {
  const g = new THREE.Group(), white = paper(0xf4f4f6, 0.85), dark = paper(0x1a1a1c, 0.5);
  _B(g, 1.9, 0.12, 0.8, -0.25, 0.22, 0, white, 0.6);
  _B(g, 0.6, 0.6, 0.78, 0.95, 0.22, 0, cabAccent ? paper(ORANGE, 0.5) : white);
  _B(g, 0.04, 0.24, 0.6, 1.26, 0.5, 0, paper(0x2c2c30, 0.35), 0.5);
  _B(g, 1.2, 0.36, 0.7, -0.45, 0.34, 0, paper(0xe2e2e6), 0.6);
  [[-0.85, 0.42], [-0.85, -0.42], [0.95, 0.42], [0.95, -0.42], [-0.35, 0.42], [-0.35, -0.42]].forEach(([x, z]) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24), dark); w.rotation.x = Math.PI / 2; w.position.set(x, 0.17, z); w.castShadow = true; g.add(w);
  });
  return g;
}
/* a slab being cured under ponded water */
function curingModel() {
  const g = new THREE.Group();
  _B(g, 3.0, 0.22, 2.2, 0, 0, 0, paper(0xd9d9dd, 0.95), 0.6);
  _B(g, 3.0, 0.08, 0.06, 0, 0.22, -1.07, paper(0xe2e2e6), 0.5); _B(g, 3.0, 0.08, 0.06, 0, 0.22, 1.07, paper(0xe2e2e6), 0.5);
  _B(g, 0.06, 0.08, 2.2, -1.47, 0.22, 0, paper(0xe2e2e6), 0.5); _B(g, 0.06, 0.08, 2.2, 1.47, 0.22, 0, paper(0xe2e2e6), 0.5);
  const water = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.04, 2.08), new THREE.MeshStandardMaterial({ color: 0x8e8e93, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 }));
  water.position.y = 0.25; g.add(water);
  const hose = new THREE.CurvePath();
  hose.add(new THREE.CubicBezierCurve3(new THREE.Vector3(2.2, 0.06, 1.2), new THREE.Vector3(1.9, 0.06, 0.2), new THREE.Vector3(2.0, 0.5, -0.4), new THREE.Vector3(1.3, 0.5, -0.5)));
  const hm = new THREE.Mesh(new THREE.TubeGeometry(hose, 40, 0.05, 10, false), paper(0x1a1a1c, 0.5)); hm.castShadow = true; g.add(hm);
  const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.22, 16), paper(ORANGE, 0.5)); noz.rotation.z = Math.PI / 2; noz.position.set(1.2, 0.5, -0.5); g.add(noz);
  return g;
}

/* static models for card images (rendered once to PNG) */
export function thumbModel(key) {
  const [cement, rebar, bricks, elbow, tiles] = materialModels();
  const g = new THREE.Group();
  const put = (o, x, y, z, s = 1, ry = 0) => { o.position.set(x, y, z); o.scale.setScalar(s); o.rotation.y = ry; g.add(o); return o; };
  let dist = 7.5, lookY = 0.2;
  switch (key) {
    case "cement-steel": put(cement, -0.9, 0.3, -0.2, 1, 0.5); put(rebar, 0.9, 0.35, 0.4, 0.7, -0.6); dist = 8; break;
    case "bricks": put(bricks, 0, 0.35, 0, 1.2, -0.3); dist = 6.5; break;
    case "finish": put(tiles, -1.1, 0.3, 0, 1, 0.3); put(basinModel(), 0.9, 0.37, -0.1, 0.9); dist = 8; break;
    case "steel": put(rebar, 0, 0.45, 0, 1, -0.5); dist = 6.5; break;
    case "plumb": put(elbow, 0, 0.75, 0, 1.1, -0.4); dist = 6.5; lookY = 0.5; break;
    case "paint": put(tinModel(), -0.4, 0.33, 0, 1.15); { const t2 = tinModel(); put(t2, 0.65, 0.3, 0.35, 0.9, 1); } dist = 6; lookY = 0.3; break;
    case "price": put(cement, 0, 0.3, 0, 1.2, 0.4); dist = 6.5; break;
    case "market": put(rebar, 0, 0.45, 0, 1, -0.5); dist = 6.5; break;
    case "supplier": put(warehouseModel(), -0.5, 0, -0.3, 0.9); put(truckModel(), 1.1, 0, 0.9, 0.7, 0.4); dist = 8; lookY = 0.4; break;
    case "material": put(elbow, 0, 0.75, 0, 1.1, -0.4); dist = 6.5; lookY = 0.5; break;
    case "tip": put(curingModel(), 0, 0, 0, 1, 0.2); dist = 8; lookY = 0; break;
    case "design": { const m = designModel("exterior"); put(m.group, 0, 0, 0, 0.8); dist = 9; lookY = 0.7; break; }
    case "project": { const m = designModel("structural"); put(m.group, 0, 0, 0, 0.85); dist = 9; lookY = 0.9; break; }
    case "announcement": put(truckModel(), 0, 0, 0, 1.3, 0.2); dist = 7; lookY = 0.4; break;
    case "post": { const m = designModel("working"); m.tick(0); put(m.group, 0, 0, 0, 0.75); dist = 7.5; lookY = 0; break; }
    case "review": { const m = designModel("structural"); m.tick(0); put(m.group, 0, 0, 0, 0.8); dist = 9.5; lookY = 0.9; break; }
    case "bids": put(bidsModel(), 0, 0, -0.2, 1, -0.35); dist = 8; lookY = 0.4; break;
    case "deliver": put(warehouseModel(), -0.6, 0, -0.4, 0.8); put(truckModel(), 0.9, 0, 0.8, 0.75, 0.3); dist = 8; lookY = 0.4; break;
  }
  return { group: g, dist, lookY };
}

function lightStage(stage, fov = 28) {
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(5, 11, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.radius = 5; sun.shadow.bias = -0.0008; scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  return { renderer, scene, camera };
}

/* suppliers hero: depots around a site, trucks running the routes */
function networkScene(stage) {
  const { renderer, scene, camera } = lightStage(stage);
  const model = new THREE.Group(); scene.add(model);
  const site = new THREE.Group(); model.add(site);
  const fr = designModel("construction-dwg"); fr.group.scale.setScalar(0.5); site.add(fr.group);
  const depots = [[-4.2, -1.6], [-3.4, 2.2], [0.4, -3.4], [3.8, -1.8], [3.6, 2.4]];
  const trucks = [];
  const routes = [];
  depots.forEach(([x, z], i) => {
    const w = warehouseModel(false); w.scale.setScalar(0.55); w.position.set(x, 0, z); w.rotation.y = Math.atan2(-x, -z) ; model.add(w);
    const a = new THREE.Vector3(x * 0.82, 0.02, z * 0.82), b = new THREE.Vector3(x * 0.25, 0.02, z * 0.25);
    const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(-z * 0.12, 0, x * 0.12));
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    routes.push(curve);
    const pts = curve.getPoints(40); const seg = [];
    for (let k = 0; k < pts.length - 1; k += 2) seg.push(pts[k], pts[k + 1]);
    model.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), edgeMat(_ink, 0.35)));
    const t = truckModel(i === 0); t.scale.setScalar(0.32); model.add(t); trucks.push(t);
  });
  const drag = dragRotate(renderer.domElement);
  const tick = (dt, now) => {
    const t = reduced ? 2 : now;
    fr.tick(t);
    trucks.forEach((tr, i) => {
      const u = ((t * 0.12 + i * 0.21) % 1), k = u < 0.5 ? u * 2 : 2 - u * 2;   // there and back
      const c = routes[i], p = c.getPoint(smooth(k)), q = c.getPoint(Math.min(1, smooth(k) + 0.01));
      tr.position.copy(p);
      const dir = u < 0.5 ? q.clone().sub(p) : p.clone().sub(q);
      tr.rotation.y = Math.atan2(-dir.z, dir.x);
    });
    model.rotation.y = 0.3 + drag.step(dt, 0.06);
    const d = camera.aspect < 1 ? 24 : camera.aspect < 1.3 ? 19.5 : 16.5;
    camera.position.set(d * 0.5, d * 0.62, d * 0.62);
    camera.lookAt(0, 0, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live"); l.start();
}

/* "for suppliers": a truck leaving the depot, loaded */
function depotScene(stage) {
  const { renderer, scene, camera } = lightStage(stage);
  const model = new THREE.Group(); scene.add(model);
  const w = warehouseModel(false); w.scale.setScalar(1.15); w.position.set(-1.3, 0, -0.7); model.add(w);
  const truck = truckModel(true); model.add(truck);
  const pal = _B(model, 0.5, 0.3, 0.5, 0, 0, 0, paper(0xe2e2e6), 0.5);
  const badge = new THREE.Group(); model.add(badge);
  const shield = new THREE.Shape();
  shield.moveTo(0, 0.5); shield.quadraticCurveTo(0.25, 0.42, 0.42, 0.42); shield.lineTo(0.42, 0.05); shield.quadraticCurveTo(0.42, -0.35, 0, -0.55);
  shield.quadraticCurveTo(-0.42, -0.35, -0.42, 0.05); shield.lineTo(-0.42, 0.42); shield.quadraticCurveTo(-0.25, 0.42, 0, 0.5);
  const sg = new THREE.ExtrudeGeometry(shield, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  const sh = new THREE.Mesh(sg, paper(0x1a1a1c, 0.4)); sh.castShadow = true; badge.add(sh);
  const tick = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.2, 0, 0.17), new THREE.Vector3(-0.05, -0.15, 0.17), new THREE.Vector3(0.22, 0.17, 0.17)]), 20, 0.045, 8, false), paper(ORANGE, 0.5));
  badge.add(tick);
  badge.position.set(-1.3, 3.0, -0.4);
  const drag = dragRotate(renderer.domElement);
  const T = 7;
  const tk = (dt, now) => {
    const t = reduced ? 2.5 : now, u = (t % T) / T;
    // pallet rides out of the door onto the truck; the truck leaves, then a fresh one pulls in
    const load = seg(u, 0.05, 0.3), go = seg(u, 0.4, 0.75), shrink = seg(u, 0.66, 0.76), appear = seg(u, 0.84, 1);
    const out = u >= 0.8;
    const sc = out ? Math.max(0.001, appear) : Math.max(0.001, 1 - shrink);
    truck.position.set(out ? 1.1 : 1.1 + go * 2.6, 0, 0.9); truck.scale.setScalar(sc);
    pal.visible = !out;
    pal.position.set(-0.85 + load * 1.6 + go * 2.6, load * 0.34, 0.9); pal.scale.setScalar(u > 0.6 ? sc : 1);
    badge.rotation.y = t * 0.8; badge.position.y = 3.0 + Math.sin(t * 1.4) * 0.08;
    model.rotation.y = 0.35 + drag.step(dt, 0.08);
    const d = camera.aspect < 1 ? 17 : 14;
    camera.position.set(1.0 + d * 0.55, 1.4 + d * 0.36, d * 0.78);
    camera.lookAt(1.0, 1.3, 0);
  };
  const l = loop(stage, renderer, scene, camera, tk);
  stage.classList.add("is-live"); l.start();
}

/* updates hero: today's rates as bars, each topped by its material */
function ratesScene(stage) {
  const { renderer, scene, camera } = lightStage(stage, 26);
  const model = new THREE.Group(); scene.add(model);
  const [cement, rebar, bricks, elbow, tiles] = materialModels();
  const tops = [cement, rebar, bricks, elbow, tiles];
  const base = _B(model, 8.2, 0.12, 2.2, 0, 0, 0, paper(0xe2e2e6), 0.4);
  const grid = [];
  for (let y = 1; y <= 4; y++) grid.push(new THREE.Vector3(-4.1, y, -1.1), new THREE.Vector3(4.1, y, -1.1));
  model.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grid), edgeMat(_ink, 0.12)));
  const bars = tops.map((top, i) => {
    const x = -3.2 + i * 1.6;
    const mat = paper(i === 0 ? ORANGE : 0xf4f4f6, i === 0 ? 0.5 : 0.85);
    const bar = block(new THREE.BoxGeometry(0.9, 1, 0.9), mat, i === 0 ? 0x7a2400 : _ink, i === 0 ? 0.5 : 0.7);
    bar.position.set(x, 0.12, 0); model.add(bar);
    top.scale.setScalar(0.42); model.add(top);
    return { bar, top, x, h: 1.5 + i * 0.4, target: 2, phase: i * 0.9 };
  });
  const drag = dragRotate(renderer.domElement);
  let next = 0;
  const tick = (dt, now) => {
    const t = reduced ? 1 : now;
    if (t > next) { bars.forEach((b) => { b.target = 1.2 + Math.random() * 2.6; }); next = t + 2.6; }
    bars.forEach((b, i) => {
      b.h += (b.target - b.h) * Math.min(1, dt * 2.2);
      if (reduced) b.h = [3.2, 2.6, 1.8, 2.2, 1.5][i];
      b.bar.scale.y = b.h; b.bar.position.y = 0.12 + b.h / 2;
      b.top.position.set(b.x, 0.12 + b.h + 0.35, 0);
      b.top.rotation.y = t * 0.5 + b.phase;
    });
    model.rotation.y = -0.35 + drag.step(dt, 0) ;
    const a = camera.aspect || 1.5;
    const d = Math.min(26, Math.max(11, 9.2 / (0.4617 * a)));
    camera.position.set(0, 2.4 + d * 0.28, d);
    camera.lookAt(0, 1.9, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live"); l.start();
}


/* ─────────────── 13 · post a project + contact ─────────────── */
function bidTag(accent = false) {
  const g = new THREE.Group();
  const card = block(new THREE.BoxGeometry(0.62, 0.82, 0.05), paper(accent ? ORANGE : 0xffffff, 0.6), accent ? 0x7a2400 : _ink, accent ? 0.5 : 0.7);
  card.position.y = 0.41; g.add(card);
  const lines = []; [0.62, 0.5, 0.38].forEach((y, i) => lines.push(new THREE.Vector3(-0.22, y, 0.03), new THREE.Vector3(i ? 0.1 : 0.22, y, 0.03)));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), edgeMat(accent ? 0xffffff : _ink, accent ? 0.9 : 0.5)));
  return g;
}
function bidsModel() {
  const g = new THREE.Group();
  const sheet = designModel("working"); sheet.group.scale.setScalar(0.55); sheet.tick(0); g.add(sheet.group);
  [-1.2, -0.4, 0.4, 1.2].forEach((x, i) => { const t = bidTag(i === 1); t.position.set(x, 0, 1.2); t.rotation.y = -0.1; if (i === 1) t.position.y = 0.25; g.add(t); });
  return g;
}

/* post a project: one brief in the middle, supplier bids arriving, the best lifting out */
function tenderScene(stage) {
  const { renderer, scene, camera } = lightStage(stage);
  const model = new THREE.Group(); scene.add(model);
  const brief = designModel("working"); brief.group.scale.setScalar(0.62); model.add(brief.group);
  const N = 5, rates = [1412, 1398, 1425, 1405, 1418];
  const order = rates.map((r, i) => [r, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const best = order[0];
  const src = [], tags = [];
  for (let i = 0; i < N; i++) {
    const a = Math.PI * (0.15 + 0.7 * (i / (N - 1)));
    const p = new THREE.Vector3(-Math.cos(a) * 4.2, 0, -Math.sin(a) * 3.0 - 0.6);
    const w = warehouseModel(false); w.scale.setScalar(0.42); w.position.copy(p); w.rotation.y = Math.atan2(-p.x, -p.z); model.add(w);
    src.push(p);
    const plain = bidTag(false), hot = bidTag(true); hot.visible = false;
    const t = new THREE.Group(); t.add(plain, hot); model.add(t); tags.push({ t, plain, hot });
  }
  const slot = (rank) => new THREE.Vector3(-1.8 + rank * 0.9, 0, 2.0);
  const drag = dragRotate(renderer.domElement);
  const T = 8;
  const tick = (dt, now) => {
    const t = reduced ? 6.5 : now, u = (t % T) / T;
    brief.tick(t);
    tags.forEach((tg, i) => {
      const k = seg(u, 0.08 + i * 0.08, 0.3 + i * 0.08);
      const rank = order.indexOf(i);
      const end = slot(rank), start = src[i].clone().add(new THREE.Vector3(0, 0.6, 0));
      const p = start.clone().lerp(end, k); p.y += Math.sin(k * Math.PI) * 1.2;
      const win = i === best ? seg(u, 0.7, 0.78) * (1 - seg(u, 0.94, 1)) : 0;
      p.y += win * 0.45;
      tg.t.position.copy(p);
      tg.t.rotation.y = (1 - k) * 1.2 - 0.15;
      tg.t.visible = k > 0.001 && u < 0.97;
      tg.t.scale.setScalar(Math.max(0.001, Math.min(1, k * 4)) * (1 - seg(u, 0.94, 0.97)) || 0.001);
      tg.hot.visible = win > 0.5; tg.plain.visible = !tg.hot.visible;
    });
    model.rotation.y = 0.25 + drag.step(dt, 0.05);
    const d = camera.aspect < 1 ? 16.5 : camera.aspect < 1.3 ? 15 : 13.5;
    camera.position.set(d * 0.45, 1 + d * 0.5, d * 0.78);
    camera.lookAt(0, 0.7, 0.4);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live"); l.start();
}

/* contact: the head office on a street grid, an orange pin over it */
function contactScene(stage) {
  const { renderer, scene, camera } = lightStage(stage);
  const model = new THREE.Group(); scene.add(model);
  const white = paper(0xf4f4f6, 0.85), grey = paper(0xe2e2e6);
  _B(model, 7, 0.08, 5, 0, 0, 0, grey, 0.3);
  const st = []; [-2.2, 0, 2.2].forEach((x) => st.push(new THREE.Vector3(x, 0.085, -2.5), new THREE.Vector3(x, 0.085, 2.5)));
  [-1.2, 1.2].forEach((z) => st.push(new THREE.Vector3(-3.5, 0.085, z), new THREE.Vector3(3.5, 0.085, z)));
  model.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(st), edgeMat(_ink, 0.25)));
  const blocks = [[-3, -2, 0.9, 0.6], [-1.1, -2, 1.0, 1.1], [1.1, -2, 0.8, 0.7], [3, -2, 0.7, 0.5], [-3, 0, 0.8, 0.8], [-1.1, 0, 0.9, 0.5],
    [3, 0, 0.9, 1.0], [-3, 2, 0.7, 0.6], [-1.1, 2, 1.0, 0.7], [1.1, 2, 0.8, 0.9], [3, 2, 0.9, 0.5]];
  blocks.forEach(([x, z, w, h]) => _B(model, w * 1.3, h, w, x, 0.08, z, white, 0.6));
  const office = _B(model, 1.3, 1.5, 1.0, 1.1, 0.08, 0, white, 0.8);
  _B(model, 1.0, 0.25, 0.04, 1.1, 0.9, 0.51, paper(0x2c2c30, 0.35), 0.5);
  const pin = new THREE.Group(); model.add(pin);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 16), paper(ORANGE, 0.45)); head.position.y = 0.55; head.castShadow = true; pin.add(head);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 32), paper(ORANGE, 0.45)); tip.rotation.x = Math.PI; tip.position.y = 0.2; tip.castShadow = true; pin.add(tip);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 10), paper(0xffffff, 0.4)); dot.position.set(0, 0.6, 0.25); pin.add(dot);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 40), new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(1.1, 1.62, 0); model.add(ring);
  const drag = dragRotate(renderer.domElement);
  const tick = (dt, now) => {
    const t = reduced ? 0 : now;
    pin.position.set(1.1, 1.75 + Math.abs(Math.sin(t * 2)) * 0.25, 0);
    pin.rotation.y = t * 0.8;
    const r = (t % 1.6) / 1.6; ring.scale.setScalar(1 + r * 2.2); ring.material.opacity = 0.6 * (1 - r);
    model.rotation.y = 0.4 + drag.step(dt, 0.06);
    const d = camera.aspect < 1 ? 19 : 15;
    camera.position.set(d * 0.5, d * 0.62, d * 0.62);
    camera.lookAt(0.3, 0.3, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live"); l.start();
}


/* ─────────────── 14 · admin ─────────────── */
/* operations overview: one small building per work queue. Each open item
   is a floor; items that need action now are orange. Floors drop in or
   lift away when the live counts change ("ops:queues" event). */
function queueSkylineScene(stage) {
  const { renderer, scene, camera } = lightStage(stage, 26);
  const model = new THREE.Group(); scene.add(model);
  const white = paper(0xf6f6f7), grey = paper(0xe4e4e8), hotMat = paper(ORANGE, 0.55);
  const N = 4, GAP = 2.05, W = 1.2, D = 1.2, FH = 0.42, MAXF = 12;
  _B(model, N * GAP + 0.6, 0.12, D + 1.3, 0, 0, 0, grey, 0.3);
  const lots = [];
  for (let i = 0; i < N; i++) {
    const x = (i - (N - 1) / 2) * GAP;
    const lot = new THREE.Group(); lot.position.set(x, 0.12, 0); model.add(lot);
    // footprint outline, visible when a queue is empty
    const r = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]];
    const pts = []; r.forEach((p, k) => { const q = r[(k + 1) % 4]; pts.push(new THREE.Vector3(p[0], 0.01, p[1]), new THREE.Vector3(q[0], 0.01, q[1])); });
    lot.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), edgeMat(_ink, 0.35)));
    lots.push({ lot, floors: [] });
  }
  const floorGeo = new THREE.BoxGeometry(W, FH - 0.04, D);
  const makeFloor = (hot) => {
    const f = block(floorGeo, hot ? hotMat : white, hot ? 0x7a2400 : _ink, hot ? 0.5 : 0.75);
    const band = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, (FH - 0.04) * 0.42, 0.02), paper(0x2a2a2e, 0.3));
    band.position.set(0, 0, D / 2 + 0.011); f.add(band);
    const band2 = band.clone(); band2.rotation.y = Math.PI / 2; band2.position.set(W / 2 + 0.011, 0, 0); f.add(band2);
    return f;
  };
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  let clock = 0;
  const apply = (queues) => {
    (queues || []).slice(0, N).forEach((q, i) => {
      const L = lots[i]; if (!L) return;
      const total = Math.min(MAXF, Math.max(0, Number(q.total) || 0));
      const hot = Math.min(total, Math.max(0, Number(q.hot) || 0));
      L.floors.forEach((f) => {
        if (f.leaving != null) return;
        if (f.k > total) { f.leaving = clock; return; }
        const wantHot = f.k > total - hot;
        if (f.hot !== wantHot) {
          f.hot = wantHot;
          f.obj.children[0].material = wantHot ? hotMat : white;
          f.obj.children[1].material = edgeMat(wantHot ? 0x7a2400 : _ink, wantHot ? 0.5 : 0.75);
        }
      });
      let n = 0;
      for (let k = 1; k <= total; k++) {
        if (L.floors.some((f) => f.k === k && f.leaving == null)) continue;
        const wantHot = k > total - hot;
        const obj = makeFloor(wantHot); obj.visible = false; L.lot.add(obj);
        L.floors.push({ k, hot: wantHot, obj, born: clock + 0.15 + n++ * 0.07 + i * 0.06, leaving: null });
      }
    });
  };
  const read = () => { try { return JSON.parse(stage.dataset.queues || "[]"); } catch (_) { return []; } };
  apply(read());
  window.addEventListener("ops:queues", (e) => apply(e.detail));
  const drag = dragRotate(renderer.domElement);
  const tick = (dt) => {
    clock += reduced ? 10 : dt;
    lots.forEach((L) => {
      L.floors = L.floors.filter((f) => {
        const y = (f.k - 1) * FH + FH / 2;
        if (f.leaving != null) {
          const k = Math.min(1, (clock - f.leaving) / 0.5);
          f.obj.position.y = y + ease(k) * 0.8; f.obj.scale.setScalar(Math.max(0.001, 1 - ease(k)));
          if (k >= 1) { L.lot.remove(f.obj); return false; }
          return true;
        }
        const k = Math.max(0, Math.min(1, (clock - f.born) / 0.9));
        f.obj.visible = k > 0;
        f.obj.position.y = y + (1 - ease(k)) * 1.4;
        f.obj.scale.y = Math.max(0.001, Math.min(1, k * 2));
        return true;
      });
    });
    model.rotation.y = -0.18 + Math.sin(clock * 0.2) * 0.06 + drag.step(dt, 0);
    const d = 11.6 * Math.max(1, 1.65 / (camera.aspect || 1.65));
    camera.position.set(d * 0.32, d * 0.42, d * 0.86);
    camera.lookAt(0, 1.15, 0);
  };
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live"); l.start();
}

if (webglOK() && !window.__noAutoScenes) {
  const run = (id, fn, ...args) => {
    const el = document.getElementById(id);
    if (!el) return;
    try { fn(el, ...args); } catch (e) { console.warn("3D unavailable: " + id, e); }
  };
  run("hero-stage", heroScene);
  run("mat-stage", materialsScene, Array.from(document.querySelectorAll(".bs-mat-labels a")));
  run("plan-stage", planScene);
  run("frame-stage", frameScene);
  run("mark-stage", markScene);
  run("svc-site", siteScene);
  run("svc-design", designScene);
  run("svc-online", onlineScene);
  run("svc-extras", extrasScene);
  run("card-grey", stageCardScene, "grey");
  run("card-finish", stageCardScene, "finish");
  run("card-plumb", stageCardScene, "plumb");
  run("supply-net", networkScene);
  run("supply-depot", depotScene);
  run("rates-stage", ratesScene);
  run("tender-stage", tenderScene);
  run("ops-stage", queueSkylineScene);
  run("cat-stage", materialsScene, []);
  run("contact-stage", contactScene);
  run("design-stage", designStudioScene, () => (document.getElementById("design-grid") || {}).dataset?.active);
}
