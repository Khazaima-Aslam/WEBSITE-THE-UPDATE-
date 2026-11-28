/* The Buildstruct — three-scenes.js
   Interactive monochrome 3D (homepage, construction, about):
   1. #hero-stage  — a massing-model tower that assembles block by block.
                      Drag to rotate; it settles back into a slow turn.
   2. #mat-stage   — five construction materials on a dark turntable.
   3. #plan-stage  — a floor plan whose walls rise into a house as you scroll.
   4. #frame-stage — an RCC frame with a load path sweeping down it.
   5. #mark-stage  — the logo mark, extruded, opening into an exploded view.
   White "architectural model" surfaces with black edges, one orange element.
   Renders only while on screen; static frame for reduced motion. */
import * as THREE from "../vendor/three.module.min.js";

const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ORANGE = 0xff4f00;

function webglOK() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); }
  catch (e) { return false; }
}

function makeRenderer(stage, { alpha = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
  const frame = (t) => {
    const dt = Math.min((t - last) / 1000, 0.05); last = t;
    tick(dt, t / 1000);
    renderer.render(scene, camera);
    raf = visible && !document.hidden && !reduced ? requestAnimationFrame(frame) : 0;
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  new ResizeObserver(() => { resize(); if (!raf) renderer.render(scene, camera); }).observe(stage);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) start(); }, { rootMargin: "100px" }).observe(stage);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && visible) start(); });
  resize();
  return { start, resize };
}

/* drag-to-rotate with inertia; returns a getter for the current yaw */
function dragRotate(el, onInteract) {
  const s = { yaw: 0, vel: 0, dragging: false, x: 0, idle: 0 };
  el.addEventListener("pointerdown", (e) => { s.dragging = true; s.x = e.clientX; s.vel = 0; el.setPointerCapture(e.pointerId); onInteract && onInteract(); });
  el.addEventListener("pointermove", (e) => {
    if (!s.dragging) return;
    const dx = e.clientX - s.x; s.x = e.clientX;
    s.vel = dx * 0.008; s.yaw += s.vel; s.idle = 0;
  });
  const up = () => { s.dragging = false; };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  s.step = (dt, auto) => {
    if (!s.dragging) {
      s.vel *= Math.pow(0.05, dt);
      s.idle += dt;
      const target = s.idle > 1.2 ? auto : 0;
      s.yaw += s.vel + target * dt;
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
  const renderer = makeRenderer(stage);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(13, 9.6, 16);
  camera.lookAt(0, 3, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(6, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  sun.shadow.radius = 6;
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
  let y = 1.28;
  floors.forEach(([w, h, d, x, z], i) => {
    add(w + 0.16, 0.08, d + 0.16, x, y, z, grey, 0x111111, 0.5);      // slab
    add(w, h - 0.08, d, x, y + 0.08, z, i === 3 ? accent : white,
        i === 3 ? 0x7a2400 : 0x111111, i === 3 ? 0.5 : 0.8);
    y += h;
  });
  add(1.0, 0.7, 1.0, 0.1, y, -0.1, dark, 0x000000, 0.4);       // roof plant
  // crane mast + jib: a quiet nod to "still being built"
  const mast = new THREE.Group();
  const lineM = edgeMat(0x111111, 0.9);
  const mastGeo = new THREE.BoxGeometry(0.16, y + 2.2, 0.16);
  mast.add(new THREE.LineSegments(new THREE.EdgesGeometry(mastGeo), lineM));
  mast.position.set(-2.4, (y + 2.2) / 2, -1.6);
  const jib = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(4.2, 0.12, 0.12)), lineM);
  jib.position.set(1.2, (y + 2.2) / 2 - 0.06, 0);
  mast.add(jib);
  const cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(2.9, (y + 2.2) / 2 - 0.1, 0), new THREE.Vector3(2.9, (y + 2.2) / 2 - 1.4, 0)]), lineM);
  mast.add(cable);
  model.add(mast);
  parts.push({ obj: mast, y: mast.position.y });

  model.position.y = -0.2;

  // assemble: each part drops in, in order
  const t0 = performance.now() / 1000 + 0.2;
  parts.forEach((p, i) => { p.delay = i * 0.11; if (!reduced) { p.obj.position.y = p.y + 6; p.obj.visible = false; } });
  const ease = (t) => 1 - Math.pow(1 - t, 4);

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
    const k = camera.aspect < 0.9 ? 1.25 : camera.aspect < 1.2 ? 1.1 : 1;
    base.copy(base0).multiplyScalar(k);
    const t = now - t0;
    parts.forEach((p) => {
      const k = Math.max(0, Math.min(1, (t - p.delay) / 0.7));
      if (k > 0) p.obj.visible = true;
      p.obj.position.y = p.y + (1 - ease(k)) * 6;
    });
    model.rotation.y = -0.35 + drag.step(dt, 0.12);
    camX += (mx * 1.6 - camX) * Math.min(1, dt * 3);
    camY += (-my * 1.0 - camY) * Math.min(1, dt * 3);
    camera.position.set(base.x + camX, base.y + camY, base.z - camX * 0.5);
    camera.lookAt(0, 3, 0);
  };
  if (reduced) model.rotation.y = -0.35;
  const l = loop(stage, renderer, scene, camera, tick);
  stage.classList.add("is-live");
  l.start();
  if (reduced) renderer.render(scene, camera);
}

/* ─────────────── 2 · materials turntable ─────────────── */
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

  const light = paper(0xe9e9ec, 0.8);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.32, metalness: 0.75 });
  const pvc = paper(0xf2f2f4, 0.4);
  const accent = paper(ORANGE, 0.5);
  const E = 0x000000;

  const items = [];
  const spread = 3.3;
  const slot = (i) => (i - 2) * spread;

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

if (webglOK()) {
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
}
