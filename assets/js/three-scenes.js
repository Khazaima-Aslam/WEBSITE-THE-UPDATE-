/* The Buildstruct — three-scenes.js
   Interactive monochrome 3D for the homepage:
   1. #hero-stage  — a massing-model tower that assembles block by block.
                      Drag to rotate; it settles back into a slow turn.
   2. #mat-stage   — five construction materials on a dark turntable.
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

if (webglOK()) {
  const hero = document.getElementById("hero-stage");
  if (hero) { try { heroScene(hero); } catch (e) { console.warn("Hero 3D unavailable", e); } }
  const mat = document.getElementById("mat-stage");
  if (mat) {
    const labels = Array.from(document.querySelectorAll(".bs-mat-labels a"));
    try { materialsScene(mat, labels); } catch (e) { console.warn("Materials 3D unavailable", e); }
  }
}
