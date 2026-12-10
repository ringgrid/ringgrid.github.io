// Deep Cuts 3D ring (Three.js r160, vendored in /vendor and loaded only when this game opens).
// Two simple wrestlers walk in (~1.9s), lock up arm-to-arm with a spark burst, and idle. The big "+points" text is a normal
// page overlay that the game animates, so it stays crisp. Returns null (the 2D CSS ring stays) when WebGL is missing or motion is reduced.
// Light by design: devicePixelRatio <= 2, no shadows, pauses when the tab/ring is hidden, disposes everything when removed.
export const LOCK_MS = 1900;

const prefersReduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function webglOk() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

export async function createGrappleStage(host) {
  if (prefersReduced() || !webglOk()) return null;
  let THREE;
  try { THREE = await import('../../vendor/three.module.min.js'); } catch { return null; }
  if (!host.isConnected) return null;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement; canvas.className = 'dc-canvas'; canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 2, 0.1, 50);
  camera.position.set(0, 1.5, 7.2); camera.lookAt(0, 1.15, 0);
  scene.add(new THREE.HemisphereLight(0xdbe7ff, 0x1a2036, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 5, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xfacc15, 0.9); rim.position.set(-3, 2, -4); scene.add(rim);

  const mat = (c, rough = 0.6) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.05 });
  // ring: canvas floor + ropes + corner posts
  const floor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 4.2), mat(0x2a3350, 0.9)); floor.position.y = -0.15; scene.add(floor);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.18, 4.6), mat(0x111726, 0.9)); apron.position.y = -0.38; scene.add(apron);
  [[0xf43f5e, 0.9], [0xf1f5f9, 1.5], [0x38bdf8, 2.1]].forEach(([c, y]) => {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 11, 8), mat(c, 0.4)); rope.rotation.z = Math.PI / 2; rope.position.set(0, y, -2); scene.add(rope);
  });
  [-5.4, 5.4].forEach((x) => { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 10), mat(0x94a3b8, 0.5)); post.position.set(x, 1.1, -2); scene.add(post); });

  function wrestler(trunks, dir) { // athletic build: wide shoulders, small waist, long limbs, knees bent, leaning into a grapple
    const g = new THREE.Group(); const skin = mat(0xe0ac7c, 0.7); const boot = mat(trunks, 0.5);
    const hips = new THREE.Group(); hips.position.y = 1.0; g.add(hips);
    const legs = [-1, 1].map((s2) => { // pivot at the hip; a wide, bent-knee stance
      const piv = new THREE.Group(); piv.position.set(s2 * 0.17, 0, 0); piv.rotation.z = s2 * 0.16;
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.42, 4, 8), skin); thigh.position.y = -0.3; piv.add(thigh);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.4, 4, 8), skin); shin.position.set(0, -0.72, 0.08); shin.rotation.x = -0.18; piv.add(shin);
      const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.2, 10), boot); bt.position.set(0, -0.96, 0.1); piv.add(bt);
      g.add(piv); piv.position.y = 1.0; return piv;
    });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.3, 12), mat(trunks, 0.5)); trunk.position.y = -0.02; hips.add(trunk);
    const body = new THREE.Group(); body.rotation.x = 0.28; hips.add(body); // lean forward
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.34, 12), skin); waist.position.y = 0.26; body.add(waist);
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.24, 0.52, 14), skin); chest.position.y = 0.68; chest.scale.z = 0.62; body.add(chest); // V-taper
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 8), skin); neck.position.y = 1.0; body.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), skin); head.position.set(0, 1.2, 0.04); body.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(0x2b1b12, 0.9)); hair.position.set(0, 1.23, 0.0); hair.rotation.x = -0.5; body.add(hair);
    [-0.07, 0.07].forEach((x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(0x111111, 0.3)); e.position.set(x, 1.22, 0.22); body.add(e); });
    const arms = [-1, 1].map((s2) => { // shoulder -> elbow -> hand, so the arms can come up in a guard and then reach to tie up
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skin); sh.position.set(s2 * 0.45, 0.86, 0); body.add(sh);
      const up = new THREE.Group(); up.position.set(s2 * 0.46, 0.86, 0); body.add(up);
      const bi = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.32, 4, 8), skin); bi.position.y = -0.24; up.add(bi);
      const fore = new THREE.Group(); fore.position.y = -0.46; up.add(fore);
      const fa = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.32, 4, 8), skin); fa.position.y = -0.2; fore.add(fa);
      return { up, fore, s: s2 };
    });
    g.userData = { legs, arms, head, body, dir };
    g.rotation.y = dir > 0 ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35; // face the middle, turned a little toward the camera
    scene.add(g); return g;
  }
  const L = wrestler(0xf43f5e, 1); const R = wrestler(0x38bdf8, -1);

  // spark burst
  const N = 36; const sp = new THREE.BufferGeometry(); const pos = new Float32Array(N * 3); const vel = new Float32Array(N * 3);
  sp.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const spMat = new THREE.PointsMaterial({ color: 0xfde047, size: 0.14, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Points(sp, spMat));

  const START = 2.7; const MEET = 0.62;
  let t0 = null; let sparked = false; let raf = 0; let visible = true; let disposed = false; let last = 0;
  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

  function pose(ms, idleT) {
    const walking = ms !== null; const k = walking ? Math.min(1, ms / LOCK_MS) : 0; const e = ease(k);
    const x = START + (MEET - START) * e;
    L.position.set(-x, 0, 0); R.position.set(x, 0, 0);
    const swing = walking && k < 1 ? Math.sin(ms / 110) * 0.45 : 0;
    [L, R].forEach((w, i) => {
      const { legs, arms, head, body } = w.userData; const s = i ? -1 : 1;
      legs[0].rotation.x = swing * s; legs[1].rotation.x = -swing * s;
      const lock = walking ? Math.max(0, Math.min(1, (ms - LOCK_MS + 500) / 500)) : 0; // guard up while walking, then reach in for the collar-and-elbow tie-up
      const breathe = Math.sin(idleT * 2.2 + i) * 0.03;
      arms.forEach((a) => {
        a.up.rotation.x = -(1.0 + lock * 0.5) + breathe; a.up.rotation.z = a.s * (0.25 - lock * 0.2);
        a.fore.rotation.x = -(1.25 - lock * 0.85);
      });
      body.rotation.x = 0.28 + lock * 0.12 + breathe * 0.5;
      head.position.y = 1.2 + breathe * 0.2;
    });
    if (walking && ms > LOCK_MS) { const s = Math.max(0, 1 - (ms - LOCK_MS) / 450); const j = Math.sin(ms / 30) * 0.05 * s; L.position.x += j; R.position.x -= j; }
  }
  function burst() {
    for (let i = 0; i < N; i++) { pos[i * 3] = 0; pos[i * 3 + 1] = 2.0; pos[i * 3 + 2] = 0.1; const a = Math.random() * Math.PI * 2; const sp2 = 1.5 + Math.random() * 2.5; vel[i * 3] = Math.cos(a) * sp2; vel[i * 3 + 1] = Math.sin(a) * sp2 + 1; vel[i * 3 + 2] = (Math.random() - 0.3) * 1.5; }
    sp.attributes.position.needsUpdate = true; spMat.opacity = 1;
  }
  function frame(now) {
    raf = 0; if (disposed) return;
    if (!host.isConnected) { dispose(); return; }
    if (!visible || document.hidden) return; // resumed by the observer / visibilitychange
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const ms = t0 === null ? null : now - t0;
    pose(ms, now / 1000);
    if (ms !== null && ms >= LOCK_MS && !sparked) { sparked = true; burst(); }
    if (spMat.opacity > 0) { for (let i = 0; i < N; i++) { pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; vel[i * 3 + 1] -= 4 * dt; } sp.attributes.position.needsUpdate = true; spMat.opacity = Math.max(0, spMat.opacity - dt * 1.8); }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && !disposed) { last = 0; raf = requestAnimationFrame(frame); } };

  function resize() { const w = host.clientWidth || 300; const hgt = host.clientHeight || 160; renderer.setSize(w, hgt, false); camera.aspect = w / hgt; camera.fov = w / hgt < 1.6 ? 46 : 38; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); }); io.observe(host);
  const onVis = () => { if (!document.hidden) kick(); }; document.addEventListener('visibilitychange', onVis);

  function dispose() {
    if (disposed) return; disposed = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
    renderer.dispose(); try { renderer.forceContextLoss(); } catch { /* ignore */ } canvas.remove();
  }
  kick();
  return {
    play() { t0 = performance.now(); sparked = false; spMat.opacity = 0; kick(); },
    reset() { t0 = null; sparked = false; spMat.opacity = 0; kick(); },
    dispose,
  };
}
