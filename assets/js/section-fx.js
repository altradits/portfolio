/* ============================================================================
 * section-fx.js — one small three.js mark per portfolio section.
 *
 * Decorative only: every canvas is aria-hidden and pointer-events:none.
 * Each scene lazy-inits when scrolled near, pauses when offscreen, and
 * renders a single static frame under prefers-reduced-motion. Any failure
 * (no WebGL, CDN blocked) leaves the page untouched.
 * ========================================================================== */

// ---- Config ----------------------------------------------------------------

const THREE_URL = 'three'; // resolved by the page importmap (pinned three@0.160.0)
const LOAD_TIMEOUT_MS = 6000;
const MAX_PIXEL_RATIO = 2;

const BLUE = '#4A6FC3';
const CORAL = '#E55252';
const ZINC = '#8b8fa3';
const GOLD = '#c9a227';
const GOLD_DARK = '#8a6d1c';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Helpers ---------------------------------------------------------------

const loadThree = (() => {
    let pending = null;
    return () => {
        if (!pending) {
            pending = (async () => {
                try {
                    const timeout = new Promise((_, reject) => {
                        setTimeout(() => reject(new Error('three timeout')), LOAD_TIMEOUT_MS);
                    });
                    return await Promise.race([import(THREE_URL), timeout]);
                } catch {
                    return null;
                }
            })();
        }
        return pending;
    };
})();

function makeRenderer(THREE, canvas) {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    return renderer;
}

function studioLights(THREE, scene) {
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa3b2, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 6, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdde6ff, 0.7);
    fill.position.set(-5, -2, 3);
    scene.add(fill);
}

// Tiny procedural studio for metal reflections (coin only). No addons needed.
function makeEnvMap(THREE, renderer) {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x101014);
    const panel = (color, w, h, x, y, z) => {
        const m = new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
        );
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        env.add(m);
    };
    panel(0xffffff, 6, 3, 0, 4, 1); // overhead softbox
    panel(0x4a6fc3, 3, 4, -5, 0, 0); // cool side
    panel(0xe55252, 3, 4, 5, 0, -1); // warm side
    panel(0xffffff, 8, 8, 0, -2, 6); // frontal bounce
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envMap = pmrem.fromScene(env, 0.04).texture;
    pmrem.dispose();
    return envMap;
}

function sizeToCanvas(renderer, camera) {
    const canvas = renderer.domElement;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
}

// ---- Builders ----------------------------------------------------------------
// Each builder fills the scene and returns update(t, dt) or null for static.

// solutions — "Build for more markets": three tilted orbital tracks, one glowing
// satellite each (payments, Go systems, integrations).
function buildOrbits(THREE, scene) {
    const group = new THREE.Group();
    scene.add(group);
    const sats = [];
    const tracks = [
        { r: 1.45, color: BLUE, speed: 0.55, tilt: [0.5, 0.0, 0.25] },
        { r: 1.05, color: CORAL, speed: 0.8, tilt: [-0.35, 0.4, -0.2] },
        { r: 0.68, color: ZINC, speed: 1.1, tilt: [0.3, -0.5, 0.45] },
    ];
    tracks.forEach((track, i) => {
        const ringPivot = new THREE.Group();
        ringPivot.rotation.set(track.tilt[0], track.tilt[1], track.tilt[2]);
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(track.r, 0.028, 12, 72),
            new THREE.MeshStandardMaterial({ color: track.color, roughness: 0.35, metalness: 0.25 })
        );
        ringPivot.add(ring);
        const sat = new THREE.Mesh(
            new THREE.SphereGeometry(0.09, 24, 24),
            new THREE.MeshStandardMaterial({
                color: track.color,
                emissive: track.color,
                emissiveIntensity: 1.6,
                roughness: 0.4,
                metalness: 0,
            })
        );
        ringPivot.add(sat);
        group.add(ringPivot);
        sats.push({ pivot: ringPivot, sat, r: track.r, speed: track.speed, a: (i * Math.PI * 2) / 3 });
    });
    return (t, dt, s, px, py, e) => {
        group.rotation.y = Math.sin(t * 0.15) * 0.3 + s * 0.9;
        group.rotation.x = py * 0.35;
        sats.forEach((st) => {
            st.a += dt * st.speed * (1 + e * 2);
            st.sat.position.set(Math.cos(st.a) * st.r, Math.sin(st.a) * st.r, 0);
        });
    };
}

// deployments — "Built. Shipped. Live.": six blocks ascending like steps with a
// pulse of light travelling upward.
function buildBlocks(THREE, scene) {
    const group = new THREE.Group();
    scene.add(group);
    const mats = [];
    const geo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    for (let i = 0; i < 6; i++) {
        const mat = new THREE.MeshStandardMaterial({
            color: i === 5 ? CORAL : BLUE,
            roughness: 0.42,
            metalness: 0.1,
            emissive: CORAL,
            emissiveIntensity: 0,
        });
        const block = new THREE.Mesh(geo, mat);
        block.position.set((i - 2.5) * 0.62, i * 0.28 - 0.72, 0);
        group.add(block);
        mats.push(mat);
    }
    group.rotation.y = -0.35;
    return (t, dt, s, px, py, e) => {
        group.rotation.y = -0.35 + Math.sin(t * 0.2) * 0.12 + s * 0.5;
        group.rotation.x = py * 0.2;
        group.position.y = Math.sin(t * 0.8) * (0.05 + e * 0.1);
        mats.forEach((mat, i) => {
            mat.emissiveIntensity = Math.max(0, Math.sin(t * (2 + e * 3) - i * 0.7)) * (0.9 + e * 0.6);
        });
    };
}

// Drawn "B" with two strokes so the coin never depends on a font having U+20BF.
function bitcoinFaceTexture(THREE) {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#f3d27a');
    g.addColorStop(0.7, '#d9a93f');
    g.addColorStop(1, '#a87f24');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#8a6d1c';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2 - 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#7a5f17';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 150px Georgia, "Times New Roman", serif';
    ctx.fillText('B', S / 2, S / 2 + 8);
    ctx.fillRect(S / 2 - 34, 38, 12, 180);
    ctx.fillRect(S / 2 + 22, 38, 12, 180);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

// protocols — open Bitcoin/Lightning work: a slowly spinning gold coin.
function buildCoin(THREE, scene, renderer) {
    scene.environment = makeEnvMap(THREE, renderer);
    const group = new THREE.Group();
    group.rotation.x = 0.28;
    scene.add(group);
    const face = new THREE.MeshStandardMaterial({
        map: bitcoinFaceTexture(THREE),
        metalness: 0.85,
        roughness: 0.32,
    });
    const edge = new THREE.MeshStandardMaterial({
        color: GOLD_DARK,
        metalness: 0.9,
        roughness: 0.38,
    });
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.16, 56), edge);
    coin.rotation.x = Math.PI / 2;
    group.add(coin);
    // Faces are separate upright discs: cylinder-cap UVs rotate the artwork.
    const discGeo = new THREE.CircleGeometry(1.04, 56);
    const front = new THREE.Mesh(discGeo, face);
    front.position.z = 0.085;
    group.add(front);
    const backTex = face.map.clone();
    backTex.wrapS = THREE.RepeatWrapping;
    backTex.repeat.x = -1; // un-mirror the far face
    backTex.needsUpdate = true;
    const back = new THREE.Mesh(
        discGeo,
        new THREE.MeshStandardMaterial({ map: backTex, metalness: 0.85, roughness: 0.32 })
    );
    back.rotation.y = Math.PI;
    back.position.z = -0.085;
    group.add(back);
    return (t, dt, s, px, py, e) => {
        group.rotation.y += dt * (0.8 + e * 3);
        group.rotation.x = 0.28 + s * 0.35 + py * 0.3;
        group.position.y = Math.sin(t * 0.9) * 0.08;
    };
}

// contact — "Send your brief": a beacon orb with slow expanding pings.
function buildBeacon(THREE, scene) {
    const group = new THREE.Group();
    scene.add(group);
    const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 32, 32),
        new THREE.MeshStandardMaterial({
            color: CORAL,
            emissive: CORAL,
            emissiveIntensity: 2.0,
            roughness: 0.35,
            metalness: 0,
        })
    );
    group.add(orb);
    const rings = [];
    for (let i = 0; i < 3; i++) {
        const mat = new THREE.MeshBasicMaterial({
            color: CORAL,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 64), mat);
        group.add(ring);
        rings.push({ mesh: ring, mat, phase: i / 3 });
    }
    const PERIOD = 2.5; // seconds per ping: slow, comfort-safe
    let pingPhase = 0;
    return (t, dt, s, px, py, e) => {
        pingPhase += dt * (1 + e * 1.5);
        orb.material.emissiveIntensity = 1.8 + Math.sin(t * 2.2) * 0.3 + e * 0.8;
        const orbScale = 1 + e * 0.3;
        orb.scale.set(orbScale, orbScale, orbScale);
        rings.forEach((r) => {
            const k = ((pingPhase / PERIOD) + r.phase + s * 0.15) % 1;
            const size = 0.3 + k * 1.6;
            r.mesh.scale.set(size, size, size);
            r.mat.opacity = (1 - k) * 0.75;
        });
    };
}

// ---- Engine ------------------------------------------------------------------

const BUILDERS = {
    orbits: buildOrbits,
    blocks: buildBlocks,
    coin: buildCoin,
    beacon: buildBeacon,
};

const live = [];

function initScene(THREE, canvas) {
    const build = BUILDERS[canvas.dataset.fx];
    if (!build) return;
    let renderer;
    try {
        renderer = makeRenderer(THREE, canvas);
    } catch {
        return; // no WebGL: leave the canvas transparent
    }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
    camera.position.set(0, 0, 5.4);
    camera.lookAt(0, 0, 0);
    studioLights(THREE, scene);
    let update = null;
    try {
        update = build(THREE, scene, renderer) || null;
    } catch {
        return;
    }
    sizeToCanvas(renderer, camera);
    const state = {
        renderer, scene, camera, update, canvas,
        visible: true, rafId: null, t: 0, last: 0, scrollP: 0,
        px: 0, py: 0, tx: 0, ty: 0, excite: 0, intro: 0,
        group: scene.children.find((o) => o.isGroup) || null,
    };
    live.push(state);
    measureScroll();
    const trackPointer = (ev) => {
        const r = canvas.getBoundingClientRect();
        state.tx = ((ev.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        state.ty = -(((ev.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    };
    canvas.addEventListener('pointermove', trackPointer);
    canvas.addEventListener('pointerdown', (ev) => {
        trackPointer(ev);
        state.excite = 1;
    });
    canvas.addEventListener('pointerleave', () => {
        state.tx = 0;
        state.ty = 0;
    });
    if (reduceMotion || !update) {
        if (update) update(0.6, 0, 0, 0, 0, 0); // settle one composed frame, then stop
        renderer.render(scene, camera);
        return;
    }
    const frame = (now) => {
        state.rafId = null;
        if (!state.visible || document.hidden) return;
        const dt = Math.min(0.05, state.last ? (now - state.last) / 1000 : 0.016);
        state.last = now;
        state.t += dt;
        state.excite *= Math.exp(-2.5 * dt);
        if (state.excite < 0.01) state.excite = 0;
        state.px += (state.tx - state.px) * Math.min(1, dt * 6);
        state.py += (state.ty - state.py) * Math.min(1, dt * 6);
        if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / 0.9);
        const ie = 1 - Math.pow(1 - state.intro, 3);
        if (state.group) state.group.scale.setScalar(0.55 + 0.45 * ie);
        camera.position.z = 5.4 + (1 - ie) * 1.8 - Math.abs(state.scrollP || 0) * 0.4;
        update(state.t, dt, state.scrollP || 0, state.px, state.py, state.excite);
        renderer.render(scene, camera);
        state.rafId = requestAnimationFrame(frame);
    };
    state.kick = () => {
        if (state.rafId === null && state.visible && !document.hidden) {
            state.last = 0;
            state.rafId = requestAnimationFrame(frame);
        }
    };
    document.addEventListener('visibilitychange', state.kick);
    state.kick();
}

async function boot() {
    const canvases = Array.from(document.querySelectorAll('canvas.fx3d[data-fx]'));
    if (!canvases.length) return;
    const start = async (canvas) => {
        if (canvas.dataset.fxInit) return;
        canvas.dataset.fxInit = '1';
        const THREE = await loadThree();
        if (THREE) initScene(THREE, canvas);
    };
    if (!('IntersectionObserver' in window)) {
        canvases.forEach(start);
        return;
    }
    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                const canvas = entry.target;
                const state = live.find((s) => s.canvas === canvas);
                if (entry.isIntersecting) {
                    if (state) {
                        state.visible = true;
                        if (state.kick) state.kick();
                    } else {
                        start(canvas);
                    }
                } else if (state) {
                    state.visible = false;
                }
            });
        },
        { threshold: 0.1, rootMargin: '120px' }
    );
    canvases.forEach((canvas) => observer.observe(canvas));
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            live.forEach((state) => sizeToCanvas(state.renderer, state.camera));
            measureScroll();
        }, 150);
    });
}

// Scroll progress per canvas (-1..1 across the viewport center). Builders add
// it to their motion so scenes turn, tilt, and phase as you scroll past.
// Reduced-motion renders one static frame, so this never animates there.
let scrollTick = false;
function measureScroll() {
    const vh = window.innerHeight || 1;
    live.forEach((state) => {
        const r = state.canvas.getBoundingClientRect();
        const c = r.top + r.height / 2 - vh / 2;
        state.scrollP = Math.max(-1, Math.min(1, -(c / (vh / 2))));
    });
}
window.addEventListener('scroll', () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => {
        scrollTick = false;
        measureScroll();
    });
}, { passive: true });

boot();
