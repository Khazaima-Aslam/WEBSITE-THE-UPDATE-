// A desk globe as an architect's white card model: matte white sphere, grey land,
// thin black coastlines, one orange pin. Search places stand on it as pins and
// leads rise from it as small white blocks. Built in code with Three.js r160.
import * as THREE from "../vendor/three.module.min.js";

const PAPER = 0xf7f7f8, SECOND = 0xe4e4e8, INK = 0x111111, ACCENT = 0xff4f00, ACCENT_EDGE = 0x7a2400;
const R = 1;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function latLonToVec(lat, lon, r = R) {
  const phi = (90 - lat) * Math.PI / 180, theta = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

const edgeMat = (color = INK, opacity = 0.6) => new THREE.LineBasicMaterial({ color, transparent: true, opacity });
const paperMat = (color = PAPER, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });

function withEdges(geo, mat, color = INK, opacity = 0.6) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat(color, opacity)));
  return g;
}

// --- TopoJSON (land-110m) ---------------------------------------------------
function decodeArcs(topo) {
  const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
  return topo.arcs.map(arc => { let x = 0, y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
}
function ringsOf(topo, arcs) {
  const rings = [];
  const take = i => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
  const ring = idx => idx.flatMap((i, k) => (k ? take(i).slice(1) : take(i)));
  for (const g of topo.objects.land.geometries) {
    const polys = g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
    for (const p of polys) for (const r of p) rings.push(ring(r));
  }
  return rings;
}
function landTexture(rings) {
  const W = 2048, H = 1024, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  x.fillStyle = "#F7F7F8"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#E4E4E8";
  x.beginPath();
  for (const r of rings) {
    r.forEach(([lon, lat], i) => {
      const px = (lon + 180) / 360 * W, py = (90 - lat) / 180 * H;
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    });
    x.closePath();
  }
  x.fill("evenodd");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function coastlines(arcs) {
  const pts = [];
  for (const a of arcs) for (let i = 1; i < a.length; i++) {
    if (Math.abs(a[i][0] - a[i - 1][0]) > 90) continue; // antimeridian cut
    if (a[i][1] < -84 && a[i - 1][1] < -84) continue; // map edge of Antarctica
    pts.push(latLonToVec(a[i - 1][1], a[i - 1][0], R * 1.0015), latLonToVec(a[i][1], a[i][0], R * 1.0015));
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), edgeMat(INK, 0.55));
}
function graticule() {
  const pts = [];
  for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 3) pts.push(latLonToVec(lat, lon, R * 1.001), latLonToVec(lat, lon + 3, R * 1.001));
  for (let lon = -180; lon < 180; lon += 30) for (let lat = -84; lat < 84; lat += 3) pts.push(latLonToVec(lat, lon, R * 1.001), latLonToVec(lat + 3, lon, R * 1.001));
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), edgeMat(INK, 0.1));
}

// --- Scene ----------------------------------------------------------------------
export async function createGlobe(stage, canvas, { onReady } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) { return null; } // keep the line drawing
  renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio * 1.5, 2), 2.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const camBase = new THREE.Vector3(0, 1.55, 6.4);
  const lookAt = new THREE.Vector3(0, -0.12, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9de, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(3.5, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 });
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.11 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.62; ground.receiveShadow = true;
  scene.add(ground);

  // Stand: plinth, stem and meridian half-ring, in card-model greys.
  const stand = new THREE.Group();
  const plinth = withEdges(new THREE.CylinderGeometry(0.62, 0.7, 0.12, 64), paperMat(PAPER), INK, 0.5);
  plinth.position.y = -1.56;
  const stem = withEdges(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 24), paperMat(SECOND), INK, 0.35);
  stem.position.y = -1.29;
  // Meridian half-ring from the stem, up the right side, over the top.
  const ringGeo = new THREE.TorusGeometry(1.1, 0.016, 12, 160, Math.PI * 1.25);
  const ring = new THREE.Mesh(ringGeo, paperMat(SECOND, 0.6));
  ring.castShadow = true;
  ring.rotation.z = -Math.PI / 2;
  const ringEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.TorusGeometry(1.1, 0.016, 4, 160, Math.PI * 1.25), 40), edgeMat(INK, 0.25));
  ringEdge.rotation.copy(ring.rotation);
  const ringHolder = new THREE.Group();
  ringHolder.add(ring, ringEdge);
  ringHolder.rotation.set(0, -0.62, -0.12);
  stand.add(plinth, stem, ringHolder);
  scene.add(stand);

  const tilt = new THREE.Group();   // leans to the focused latitude
  const spin = new THREE.Group();   // turns around the axis
  tilt.add(spin);
  scene.add(tilt);

  const sphereGeo = new THREE.SphereGeometry(R, 96, 64);
  const sphereMat = paperMat(PAPER);
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  sphere.castShadow = true; sphere.receiveShadow = true;
  spin.add(sphere, graticule());

  try {
    const topo = await (await fetch("assets/data/land-110m.json")).json();
    const arcs = decodeArcs(topo);
    sphereMat.map = landTexture(ringsOf(topo, arcs));
    sphereMat.needsUpdate = true;
    spin.add(coastlines(arcs));
  } catch (e) { console.warn("Land outline unavailable", e); }

  // --- Pins and lead blocks ---------------------------------------------------
  const pins = new THREE.Group(); spin.add(pins);
  const blocks = new THREE.Group(); spin.add(blocks);
  const pinGeo = new THREE.BoxGeometry(0.034, 0.2, 0.034);
  pinGeo.translate(0, 0.1, 0);
  const capGeo = new THREE.BoxGeometry(0.07, 0.035, 0.07);
  capGeo.translate(0, 0.2175, 0);
  const pinMap = new Map();
  const up = new THREE.Vector3(0, 1, 0);
  const anim = [];

  function orientOnSurface(obj, lat, lon) {
    const n = latLonToVec(lat, lon).normalize();
    obj.position.copy(n.clone().multiplyScalar(R));
    obj.quaternion.setFromUnitVectors(up, n);
  }

  function addPin(key, lat, lon) {
    removePin(key);
    if (blocks.children.length) { blocks.clear(); pinMap.forEach(p => (p.visible = true)); }
    const g = new THREE.Group();
    g.add(withEdges(pinGeo, paperMat(PAPER), INK, 0.7), withEdges(capGeo, paperMat(PAPER), INK, 0.7));
    orientOnSurface(g, lat, lon);
    g.userData = { lat, lon };
    pins.add(g);
    pinMap.set(key, g);
    grow(g, 0);
    setAccent(key);
    focus(lat, lon);
  }
  function removePin(key) {
    const g = pinMap.get(key);
    if (g) { pins.remove(g); pinMap.delete(key); }
    const last = [...pinMap.keys()].pop();
    if (last) setAccent(last);
  }
  function setAccent(key) {
    // Exactly one orange piece: the cap of the most recent place.
    for (const [k, g] of pinMap) {
      const cap = g.children[1];
      cap.children[0].material = paperMat(k === key ? ACCENT : PAPER, k === key ? 0.52 : 0.85);
      cap.children[1].material = edgeMat(k === key ? ACCENT_EDGE : INK, k === key ? 0.5 : 0.7);
    }
  }

  // Each searched place becomes a small card-model tower: one floor per few leads.
  // The top floor of the tallest tower is the scene's one orange piece.
  const floorGeo = new THREE.BoxGeometry(0.075, 0.016, 0.075);
  floorGeo.translate(0, 0.008, 0);
  function setLeads(leads) {
    blocks.clear();
    const entries = [...pinMap.entries()];
    if (!entries.length) return;
    const counts = new Map(entries.map(([k]) => [k, 0]));
    for (const l of leads) {
      let best = entries[0][0], bestD = Infinity;
      for (const [k, g] of entries) {
        const { lat, lon } = g.userData;
        const d = Number.isFinite(l.lat) ? (l.lat - lat) ** 2 + (((l.lon - lon + 540) % 360) - 180) ** 2
          : (l.city && k.toLowerCase().startsWith(l.city.toLowerCase()) ? 0 : 1e9);
        if (d < bestD) { bestD = d; best = k; }
      }
      counts.set(best, counts.get(best) + 1);
    }
    const maxCount = Math.max(...counts.values());
    let delay = 0, accentDone = false;
    for (const [k, g] of entries) {
      const n = counts.get(k);
      g.visible = n === 0;
      if (!n) continue;
      const floors = Math.max(1, Math.min(16, Math.ceil(n / Math.max(1, maxCount / 16))));
      const tower = new THREE.Group();
      orientOnSurface(tower, g.userData.lat, g.userData.lon);
      const plinthPiece = withEdges(new THREE.CylinderGeometry(0.07, 0.075, 0.012, 32), paperMat(SECOND), INK, 0.4);
      plinthPiece.position.y = 0.006;
      tower.add(plinthPiece);
      for (let i = 0; i < floors; i++) {
        const top = i === floors - 1;
        const orange = top && n === maxCount && !accentDone;
        if (orange) accentDone = true;
        const f = withEdges(floorGeo, paperMat(orange ? ACCENT : PAPER, orange ? 0.52 : 0.85), orange ? ACCENT_EDGE : INK, orange ? 0.5 : 0.7);
        const y = 0.012 + i * 0.019;
        f.rotation.y = (i % 2) * 0.08; // a slight twist, like a stacked card model
        tower.add(f);
        drop(f, y, delay); delay += 85;
      }
      blocks.add(tower);
    }
    // Pins are gone, so no other orange pieces remain.
    const c = entries.reduce((a, [, g]) => [a[0] + g.userData.lat, a[1] + g.userData.lon], [0, 0]).map(v => v / entries.length);
    focus(c[0], c[1]);
    kick();
  }
  function drop(obj, y, delay) {
    const t0 = performance.now() + delay;
    anim.push(now => {
      const k = reduced ? 1 : Math.min(1, Math.max(0, (now - t0) / 1150));
      const e = 1 - Math.pow(1 - k, 3);
      obj.position.y = y + (1 - e) * 0.35;
      obj.scale.set(1, Math.max(0.0001, e), 1);
      return k < 1;
    });
  }

  function grow(obj, delay) {
    const t0 = performance.now() + delay;
    obj.scale.setScalar(reduced ? 1 : 0.0001);
    anim.push(now => {
      const k = Math.min(1, Math.max(0, (now - t0) / 1150));
      const e = 1 - Math.pow(1 - k, 3);
      obj.scale.set(1, Math.max(0.0001, e), 1);
      return k < 1;
    });
    kick();
  }

  // --- Motion -----------------------------------------------------------------
  let rotY = -Math.PI * 0.55, velY = 0.12, tiltX = 0.32, targetTilt = 0.32;
  let focusTarget = null, dragging = false, lastX = 0, lastMove = 0, idleAt = 0;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  function focus(lat, lon) {
    const v = latLonToVec(0, lon);
    let a = -Math.atan2(v.x, v.z);
    while (a - rotY > Math.PI) a -= Math.PI * 2;
    while (rotY - a > Math.PI) a += Math.PI * 2;
    focusTarget = a;
    targetTilt = THREE.MathUtils.clamp(lat * Math.PI / 180 * 0.85, -0.9, 0.9);
    idleAt = performance.now() + 2600;
    kick();
  }

  canvas.addEventListener("pointerdown", e => { dragging = true; lastX = e.clientX; lastMove = performance.now(); focusTarget = null; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - r.left) / r.width * 2 - 1; pointer.y = (e.clientY - r.top) / r.height * 2 - 1;
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    const now = performance.now(), dt = Math.max(1, now - lastMove) / 1000; lastMove = now;
    rotY += dx * 0.008; velY = (dx * 0.008) / dt;
    kick();
  });
  const release = () => { if (dragging) { dragging = false; idleAt = performance.now() + 1200; } };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => { pointer.x = pointer.y = 0; });

  // --- Render loop: only while on screen and the tab is visible ---------------
  let visible = true, running = false, last = performance.now(), firstFrame = true;
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick(); }, { rootMargin: "100px" });
  io.observe(stage);
  document.addEventListener("visibilitychange", kick);

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const pull = w < 520 ? 1.3 : w < 760 ? 1.12 : 1;
    camera.position.copy(camBase).multiplyScalar(pull);
    camera.updateProjectionMatrix();
    kick();
  }
  new ResizeObserver(resize).observe(stage);

  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!dragging) {
      if (focusTarget !== null) {
        rotY += (focusTarget - rotY) * Math.min(1, dt * 3.2);
        velY = 0;
        if (Math.abs(focusTarget - rotY) < 0.002 && now > idleAt) focusTarget = null;
      } else {
        const idle = now > idleAt ? 0.12 : 0;
        velY += (idle - velY) * Math.min(1, dt * (Math.abs(velY) > 0.3 ? 3 : 1.2));
        if (!reduced) rotY += velY * dt;
      }
    }
    tiltX += (targetTilt - tiltX) * Math.min(1, dt * 2.5);
    spin.rotation.y = rotY;
    tilt.rotation.x = tiltX;
    tilt.rotation.z = -0.12;

    if (matchMedia("(hover: hover)").matches) {
      pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 3);
      pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 3);
    }
    const base = camera.position.clone();
    camera.position.x += pointer.sx * 0.35; camera.position.y -= pointer.sy * 0.22;
    camera.lookAt(lookAt);
    for (let i = anim.length - 1; i >= 0; i--) if (!anim[i](now)) anim.splice(i, 1);
    renderer.render(scene, camera);
    camera.position.copy(base);
    if (firstFrame) { firstFrame = false; stage.classList.add("live"); onReady && onReady(); }
    if (reduced && !anim.length && !dragging) { running = false; return; }
    requestAnimationFrame(frame);
  }
  function kick() {
    if (running || !visible || document.hidden) return;
    running = true; last = performance.now();
    requestAnimationFrame(frame);
  }
  renderer.compile(scene, camera);
  resize();
  return { addPin, removePin, setLeads, focus };
}
