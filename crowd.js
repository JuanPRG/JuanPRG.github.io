// Hero: the Blighted Peasant crowd from Black Powder Crusade, ported from the game's Godot shader (crowd_vat.gdshader).
// One InstancedMesh = one draw call; every figure is animated on the GPU from vertex animation textures (row = frame,
// column = vertex), and its walk/run phase advances with the distance it covers, so feet don't slide (as in the game).
import * as THREE from "three";

const canvas = document.getElementById("crowd");
const hud = document.getElementById("crowd-hud");
const hero = canvas.closest(".hero");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 700;
const COUNT = small ? 60 : 130;
const RING = 3.2;            // they stop short of the light and shuffle around it
const SEPARATION = 1.25;     // metres between figures
const RUN_ABOVE = 1.3;       // m/s; slower figures play the walk clip
const WALK_SPEED = 0.9, RUN_SPEED = 2.6;

async function load() {
  const [meta, bin] = await Promise.all([
    fetch("assets/crowd/peasant.json").then(r => r.json()),
    fetch("assets/crowd/peasant.bin").then(r => r.arrayBuffer()),
  ]);
  const tex = new THREE.TextureLoader();
  const [albedo, eyes] = await Promise.all(["peasant_albedo.webp", "peasant_eyes.webp"].map(f => tex.loadAsync(`assets/crowd/${f}`)));
  albedo.colorSpace = eyes.colorSpace = THREE.SRGBColorSpace;
  albedo.flipY = eyes.flipY = false;   // glTF UV convention
  return { meta, bin, albedo, eyes };
}

function vatTextures(meta, bin) {
  const { vatWidth: W, rows: R, boundsLow: lo, boundsHigh: hi } = meta;
  const posQ = new Uint16Array(bin, meta.offsets.pos, W * R * 3);
  const nrmQ = new Int8Array(bin, meta.offsets.nrm, W * R * 3);
  const pos = new Float32Array(W * R * 4), nrm = new Float32Array(W * R * 4);
  for (let i = 0; i < W * R; i++) {
    for (let k = 0; k < 3; k++) {
      pos[i * 4 + k] = lo[k] + (posQ[i * 3 + k] / 65535) * (hi[k] - lo[k]);
      nrm[i * 4 + k] = nrmQ[i * 3 + k] / 127;
    }
  }
  const make = data => {
    const t = new THREE.DataTexture(data, W, R, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  };
  return { vatPos: make(pos), vatNrm: make(nrm) };
}

function crowdGeometry(meta, bin) {
  const n = meta.vertices;
  const g = new THREE.InstancedBufferGeometry();
  const Index = meta.index32 ? Uint32Array : Uint16Array;
  g.setIndex(new THREE.BufferAttribute(new Index(bin, meta.offsets.index, meta.indices), 1));
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));   // replaced by the VAT in the shader
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(bin, meta.offsets.uv, n * 2), 2));
  g.setAttribute("aColumn", new THREE.BufferAttribute(Float32Array.from(new Uint16Array(bin, meta.offsets.column, n)), 1));
  return g;
}

function crowdMaterial(albedo, eyes, vat) {
  const m = new THREE.MeshStandardMaterial({ map: albedo, emissiveMap: eyes, emissive: 0xffffff, emissiveIntensity: 4, roughness: 0.85 });
  m.onBeforeCompile = shader => {
    shader.uniforms.vatPos = { value: vat.vatPos };
    shader.uniforms.vatNrm = { value: vat.vatNrm };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        uniform sampler2D vatPos;
        uniform sampler2D vatNrm;
        attribute float aColumn;
        attribute vec2 aAnim;   // x: the pose's row, y: how far towards the next row`)
      .replace("#include <beginnormal_vertex>", `
        ivec2 vatA = ivec2(int(aColumn), int(aAnim.x + 0.5));
        ivec2 vatB = vatA + ivec2(0, 1);
        vec3 objectNormal = normalize(mix(texelFetch(vatNrm, vatA, 0).xyz, texelFetch(vatNrm, vatB, 0).xyz, aAnim.y));`)
      .replace("#include <begin_vertex>", `
        vec3 transformed = mix(texelFetch(vatPos, vatA, 0).xyz, texelFetch(vatPos, vatB, 0).xyz, aAnim.y);`);
  };
  return m;
}

function groundTexture() {
  // Faint flagstones: irregular dark cells, drawn once.
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#1b1815";
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const j = () => (Math.random() - 0.5) * 10;
    const l = 22 + Math.random() * 12;
    g.fillStyle = `hsl(28 10% ${l}% / 0.55)`;
    g.fillRect(x * 64 + 3 + j() * 0.2, y * 64 + 3 + j() * 0.2, 58 + j() * 0.3, 58 + j() * 0.3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 10);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function start({ meta, bin, albedo, eyes }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.25 : 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0b0a);
  scene.fog = new THREE.Fog(0x0c0b0a, 16, 34);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 70);
  camera.position.set(0, 8.5, 17);   // a low three-quarter view: faces and torches, not hood tops
  camera.lookAt(0, 0.9, 0);

  scene.add(new THREE.HemisphereLight(0x5a6478, 0x1a120c, 0.25));
  const moon = new THREE.DirectionalLight(0x9fb4e0, 1.4);   // cold back light: separates the silhouettes
  moon.position.set(-4, 6, -12);
  scene.add(moon);
  const torch = new THREE.PointLight(0xffa860, 45, 14, 1.4);
  torch.position.y = 1.6;
  scene.add(torch);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const vat = vatTextures(meta, bin);
  const geo = crowdGeometry(meta, bin);
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2);
  anim.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAnim", anim);
  const crowd = new THREE.InstancedMesh(geo, crowdMaterial(albedo, eyes, vat), COUNT);
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crowd.frustumCulled = false;   // the template mesh has no real positions to bound
  scene.add(crowd);

  // Figures start in a wide ring off screen and come for the light.
  const x = new Float32Array(COUNT), z = new Float32Array(COUNT), vx = new Float32Array(COUNT), vz = new Float32Array(COUNT);
  const heading = new Float32Array(COUNT), phase = new Float32Array(COUNT), scale = new Float32Array(COUNT);
  const pace = new Float32Array(COUNT), running = new Uint8Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const a = Math.PI * (1.05 + Math.random() * 0.9), r = (reduceMotion ? RING + 0.6 : 6) + Math.random() * (reduceMotion ? 5 : 9);   // behind the light, coming forward
    x[i] = Math.cos(a) * r; z[i] = Math.sin(a) * r;
    heading[i] = Math.atan2(-x[i], -z[i]);
    phase[i] = Math.random();
    scale[i] = 0.88 + Math.random() * 0.24;
    pace[i] = 0.8 + Math.random() * 0.4;
  }

  const target = new THREE.Vector3(2.5, 0, 3.5);
  const goal = new THREE.Vector3(2.5, 0, 3.5);
  let pointerActive = false, portrait = false;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function aim(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(floor, goal)) pointerActive = true;
  }
  hero.addEventListener("pointermove", e => aim(e.clientX, e.clientY));
  hero.addEventListener("pointerleave", () => { pointerActive = false; });

  // A shot: figures near the light are thrown back, then come again.
  let flash = 0;
  hero.addEventListener("pointerdown", e => {
    if (e.target.closest("a, button")) return;
    aim(e.clientX, e.clientY);
    flash = 1;
    for (let i = 0; i < COUNT; i++) {
      const dx = x[i] - target.x, dz = z[i] - target.z, d = Math.hypot(dx, dz) || 1;
      if (d < 6) { const push = (6 - d) * 2.2; vx[i] += (dx / d) * push; vz[i] += (dz / d) * push; }
    }
  });

  // Spatial hash for separation (cells one SEPARATION wide).
  const cells = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  function separate() {
    cells.clear();
    for (let i = 0; i < COUNT; i++) {
      const k = key(Math.floor(x[i] / SEPARATION), Math.floor(z[i] / SEPARATION));
      const list = cells.get(k);
      if (list) list.push(i); else cells.set(k, [i]);
    }
    for (let i = 0; i < COUNT; i++) {
      const cx = Math.floor(x[i] / SEPARATION), cz = Math.floor(z[i] / SEPARATION);
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
        const list = cells.get(key(cx + ox, cz + oz));
        if (!list) continue;
        for (const j of list) {
          if (j <= i) continue;
          const dx = x[j] - x[i], dz = z[j] - z[i], d2 = dx * dx + dz * dz;
          if (d2 > SEPARATION * SEPARATION || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), push = (SEPARATION - d) * 0.5 / d;
          x[i] -= dx * push; z[i] -= dz * push; x[j] += dx * push; z[j] += dz * push;
        }
      }
    }
  }

  const { run, walk } = meta.clips;
  const m = crowd.instanceMatrix.array, a = anim.array;
  function step(dt, time) {
    if (!pointerActive) goal.set(portrait ? Math.sin(time * 0.23) * 1.5 : 2.5 + Math.sin(time * 0.23) * 4, 0, 3.5 + Math.sin(time * 0.31) * 1.5);   // the light wanders in front, so they walk towards the viewer
    target.lerp(goal, 1 - Math.exp(-dt * 4));
    for (let i = 0; i < COUNT; i++) {
      const dx = target.x - x[i], dz = target.z - z[i], d = Math.hypot(dx, dz) || 1;
      let speed = d > 7 ? RUN_SPEED : d > RING ? WALK_SPEED + (d - RING) * 0.15 : 0.25;
      speed *= pace[i];
      // inside the ring they sidle around it instead of standing still
      const side = d > RING ? 0 : (i & 1 ? 1 : -1);
      const want = d > RING ? 1 : -0.3;
      const dvx = (dx / d) * want * speed + (-dz / d) * side * speed;
      const dvz = (dz / d) * want * speed + (dx / d) * side * speed;
      vx[i] += (dvx - vx[i]) * Math.min(1, dt * 3);
      vz[i] += (dvz - vz[i]) * Math.min(1, dt * 3);
      x[i] += vx[i] * dt; z[i] += vz[i] * dt;
    }
    separate();
    for (let i = 0; i < COUNT; i++) {
      const v = Math.hypot(vx[i], vz[i]);
      if (v > 0.05) {
        const want = Math.atan2(target.x - x[i], target.z - z[i]);
        const face = v > 0.6 ? Math.atan2(vx[i], vz[i]) : want;   // slow figures keep facing the light
        let turn = face - heading[i];
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        heading[i] += turn * Math.min(1, dt * 6);
      }
      // hysteresis so a figure near the threshold doesn't flicker between clips
      running[i] = running[i] ? (v > RUN_ABOVE * 0.8 ? 1 : 0) : (v > RUN_ABOVE ? 1 : 0);
      const clip = running[i] ? run : walk;
      phase[i] = (phase[i] + (v * dt) / (clip.travel * scale[i]) + dt * 0.05) % 1;   // the small constant keeps a still figure breathing
      const f = phase[i] * clip.frames, row = Math.floor(f);
      a[i * 2] = clip.start + row;
      a[i * 2 + 1] = f - row;
      const s = scale[i], c = Math.cos(heading[i]) * s, n = Math.sin(heading[i]) * s, o = i * 16;
      m[o] = c; m[o + 1] = 0; m[o + 2] = -n; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = n; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
      m[o + 12] = x[i]; m[o + 13] = 0; m[o + 14] = z[i]; m[o + 15] = 1;
    }
    crowd.instanceMatrix.needsUpdate = true;
    anim.needsUpdate = true;
    torch.position.x = target.x; torch.position.z = target.z;
    torch.intensity = 45 * (0.9 + 0.1 * Math.sin(time * 13) * Math.sin(time * 7.3)) + flash * 250;
    flash = Math.max(0, flash - dt * 6);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      portrait = camera.aspect < 1;
      // portrait: pull back and look past the crowd, so it sits in the top half above the hero text
      if (portrait) { camera.position.set(0, 7.5, 24); camera.lookAt(0, -2.2, 3.5); scene.fog.near = 22; scene.fog.far = 40; }
      else { camera.position.set(0, 8.5, 17); camera.lookAt(0, 0.9, 0); scene.fog.near = 16; scene.fog.far = 34; }
      camera.updateProjectionMatrix();
    }
  }

  // FPS readout over the last second, as the game's debug overlay does.
  let frames = 0, fpsT = 0;
  function report(dt) {
    frames++; fpsT += dt;
    if (fpsT >= 1) {
      hud.textContent = `${COUNT} peasants · 1 instanced draw · ${Math.round(frames / fpsT)} FPS`;
      frames = 0; fpsT = 0;
    }
  }

  const clock = new THREE.Clock();
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
  function frame() {
    const dt = Math.min(clock.getDelta(), 1 / 20);
    if (visible && !document.hidden) {
      resize();
      step(dt, clock.elapsedTime);
      renderer.render(scene, camera);
      report(dt);
    }
    requestAnimationFrame(frame);
  }

  canvas.classList.add("ready");
  if (reduceMotion) {
    // one still frame: the crowd already gathered around the light
    resize();
    for (let k = 0; k < 120; k++) step(1 / 30, k / 30);
    renderer.render(scene, camera);
    hud.textContent = `${COUNT} peasants · 1 instanced draw · paused (reduced motion)`;
    addEventListener("resize", () => { resize(); renderer.render(scene, camera); });
    return;
  }
  frame();
}

load().then(start).catch(err => {
  // No WebGL2 or a failed fetch: the poster image underneath stays.
  console.warn("Crowd hero disabled:", err);
  hud.textContent = "";
});
