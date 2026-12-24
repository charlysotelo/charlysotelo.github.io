// Page behaviour: theme toggle, nav state, scroll reveals, card spotlight,
// and the interactive point-cloud hero (the original site's wave field,
// now animated in a vertex shader so it stays smooth on any device).

/* ---------------- Theme ---------------- */
const root = document.documentElement;
const themeBtn = document.getElementById('themeBtn');
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : darkQuery.matches;

function syncThemeButton() {
  themeBtn.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme');
}
themeBtn.addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  root.dataset.theme = next;
  try { localStorage.setItem('theme', next); } catch (e) { /* storage may be unavailable */ }
  syncThemeButton();
  window.dispatchEvent(new Event('themechange'));
});
darkQuery.addEventListener('change', () => { syncThemeButton(); window.dispatchEvent(new Event('themechange')); });
syncThemeButton();

/* ---------------- Nav, year, reveals, spotlight ---------------- */
const nav = document.getElementById('nav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 24);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

document.getElementById('year').textContent = new Date().getFullYear();

const revealer = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealer.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
document.querySelectorAll('.reveal').forEach((el) => revealer.observe(el));

const sectionLinks = [...document.querySelectorAll('.nav-links a')];
const spy = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    sectionLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
  }
}, { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main section[id]').forEach((s) => spy.observe(s));

document.querySelectorAll('.card').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--x', `${e.clientX - r.left}px`);
    card.style.setProperty('--y', `${e.clientY - r.top}px`);
  });
});

/* ---------------- Wave field ---------------- */
const WAVES = [
  { name: 'double sine', eq: 'sin(x + t) + sin(z + t)' },
  { name: 'interference', eq: 'sin(x/2 + t) · cos(z/2 + t)' },
  { name: 'radial', eq: 'sin(√(x² + z²) + t)' },
  { name: 'saddle twist', eq: '(x² − z²)/20 + 0.4·sin(x + z + t)' },
];

const canvas = document.getElementById('field');
const waveBtn = document.getElementById('waveBtn');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

initField().catch((err) => {
  // No WebGL or the library failed to load: the page still works without the field.
  console.warn('Point cloud disabled:', err);
  waveBtn.hidden = true;
  document.getElementById('waveHint').hidden = true;
});

async function initField() {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 200);
  camera.position.set(0, 4, 4);
  camera.lookAt(0, 0, 0);

  // 120 x 120 grid over a 70 x 70 plane, as in the original.
  const GRID = 120, SPAN = 70;
  const pos = new Float32Array(GRID * GRID * 3);
  for (let i = 0, k = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++, k += 3) {
      pos[k] = (i / (GRID - 1) - 0.5) * SPAN;
      pos[k + 1] = 0;
      pos[k + 2] = (j / (GRID - 1) - 0.5) * SPAN;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), SPAN); // heights move in the shader

  const uniforms = {
    uTime: { value: 0 },
    uFrom: { value: 1 },
    uTo: { value: 1 },
    uBlend: { value: 1 },
    uMouse: { value: new THREE.Vector2(999, 999) },
    uPress: { value: 0 },
    uSize: { value: 0.1 },
    uScale: { value: 400 },
    uColor: { value: new THREE.Color() },
    uPeak: { value: new THREE.Color() },
    uAlpha: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime, uBlend, uPress, uSize, uScale;
      uniform int uFrom, uTo;
      uniform vec2 uMouse;
      varying float vH;
      varying float vFade;

      float wave(int f, float x, float z, float t) {
        if (f == 0) return sin(x + t) + sin(z + t);
        if (f == 1) return sin(x * 0.5 + t) * cos(z * 0.5 + t);
        if (f == 2) return sin(sqrt(x * x + z * z) + t);
        return (x * x - z * z) * 0.05 + sin(x + z + t) * 0.4;
      }

      void main() {
        vec3 p = position;
        float b = smoothstep(0.0, 1.0, uBlend);
        float y = mix(wave(uFrom, p.x, p.z, uTime), wave(uTo, p.x, p.z, uTime), b);
        float d = distance(p.xz, uMouse);
        y -= 2.0 * uPress * (1.0 - smoothstep(0.0, 10.0, d));   // the cursor presses a dent into the field
        p.y = y;
        vH = clamp(y * 0.5 + 0.5, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFade = 1.0 - smoothstep(18.0, 38.0, -mv.z);              // fade into the distance
        gl_PointSize = max(1.0, uSize * uScale / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uPeak;
      uniform float uAlpha;
      varying float vH;
      varying float vFade;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float edge = 1.0 - smoothstep(0.32, 0.5, r);
        vec3 c = mix(uColor, uPeak, smoothstep(0.55, 1.0, vH) * 0.75);
        gl_FragColor = vec4(c, edge * vFade * uAlpha);
      }`,
  });

  const points = new THREE.Points(geometry, material);
  scene.add(points);

  function applyTheme() {
    const css = getComputedStyle(root);
    uniforms.uColor.value.set(css.getPropertyValue('--points').trim() || '#3dff8f');
    uniforms.uPeak.value.set(css.getPropertyValue('--points-peak').trim() || '#5eead4');
    const dark = isDark();
    material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    uniforms.uAlpha.value = dark ? 0.95 : 0.8;
    material.needsUpdate = true;
    requestFrame();
  }
  window.addEventListener('themechange', applyTheme);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    uniforms.uScale.value = h * renderer.getPixelRatio() * 0.5;   // matches three's PointsMaterial size attenuation
    requestFrame();
  }
  const sizer = new ResizeObserver(resize);
  sizer.observe(canvas);

  // Pointer: intersect the ray with the y = 0 plane, then move into the field's rotating frame.
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  let pointerInside = false;
  let pressTarget = 0;

  function onPointer(e) {
    const r = canvas.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) { pointerInside = false; return; }
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (raycaster.ray.intersectPlane(plane, hit)) {
      points.worldToLocal(hit);
      uniforms.uMouse.value.set(hit.x, hit.z);
      pointerInside = true;
    } else {
      pointerInside = false;
    }
    requestFrame();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });
  const release = (e) => { if (e.pointerType !== 'mouse') pointerInside = false; };
  window.addEventListener('pointerup', release, { passive: true });
  window.addEventListener('pointercancel', release, { passive: true });
  document.addEventListener('pointerleave', () => { pointerInside = false; });
  window.addEventListener('blur', () => { pointerInside = false; });

  // Wave switching with a smooth cross-fade.
  let current = 1;
  const nameEl = document.getElementById('waveName');
  const eqEl = document.getElementById('waveEq');
  waveBtn.addEventListener('click', () => {
    const next = (current + 1) % WAVES.length;
    uniforms.uFrom.value = current;
    uniforms.uTo.value = next;
    uniforms.uBlend.value = reduceMotion.matches ? 1 : 0;
    current = next;
    nameEl.textContent = WAVES[next].name;
    eqEl.textContent = WAVES[next].eq;
    requestFrame();
  });

  // Render loop: runs only while the hero is on screen and the tab is visible.
  let visible = true, running = false, last = 0, needsFrame = true;
  function requestFrame() { needsFrame = true; start(); }
  function start() { if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(tick); } }

  function tick(now) {
    if (!visible || document.hidden) { running = false; return; }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const still = reduceMotion.matches;

    if (!still) {
      uniforms.uTime.value += dt * 1.2;
      points.rotation.y += dt * 0.06;
    }
    pressTarget = pointerInside ? 1 : 0;
    uniforms.uPress.value += (pressTarget - uniforms.uPress.value) * Math.min(1, dt * 6);
    if (uniforms.uBlend.value < 1) uniforms.uBlend.value = Math.min(1, uniforms.uBlend.value + dt / 1.4);

    renderer.render(scene, camera);
    needsFrame = false;

    const settling = Math.abs(pressTarget - uniforms.uPress.value) > 0.002 || uniforms.uBlend.value < 1;
    if (!still || settling || needsFrame) requestAnimationFrame(tick);
    else running = false;
  }

  const onScreen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; start(); });
  onScreen.observe(canvas);
  document.addEventListener('visibilitychange', start);
  reduceMotion.addEventListener('change', requestFrame);

  applyTheme();
  resize();
  start();
}
