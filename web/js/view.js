// The 3D view: owns the canvases, the camera and the clock, and decides when to
// draw. It knows nothing about panels or search; ui.js talks to it.
import { TAU, rgb, seeded } from './math.js';
import { KINDS, PEOPLE, across, hopsFrom, other } from './graph.js';
import { rank, forceLayout } from './layout.js';
import { boxFor, buildScene, buildSky, tint } from './builder.js';
import { Camera } from './camera.js';
import { Renderer } from './renderer.js';
import { Overlay } from './overlay.js';

const IDLE_AFTER = 15; // seconds without input before the scene comes to rest
const HOPS_PER_SECOND = 2.6;

/** Where a node is at time t. Must match the vertex shader, or discs drift off their halos. */
function place(n, t) {
  const s = n.slot;
  let [x, y, z] = s.p, c, d, v;
  if (s.pu > 0) { const k = 1 + s.pu * Math.sin(t * s.pf + s.ph * TAU); x *= k; y *= k; z *= k; }
  if (s.w) { c = Math.cos(s.w * t); d = Math.sin(s.w * t); v = x * c + z * d; z = -x * d + z * c; x = v; }
  if (s.tx) { c = Math.cos(s.tx); d = Math.sin(s.tx); v = y * c - z * d; z = y * d + z * c; y = v; }
  if (s.tz) { c = Math.cos(s.tz); d = Math.sin(s.tz); v = x * c - y * d; y = x * d + y * c; x = v; }
  n.world[0] = x + s.c[0]; n.world[1] = y + s.c[1]; n.world[2] = z + s.c[2];
}

/** Half the width and height of a person's scene on screen, whichever way it is turned. */
function reachOf(nodes, { pit, near = 1 }) {
  let w = 80, h = 80;
  const cp = Math.cos(pit), sp = Math.sin(pit);
  for (const { tier, world: [x, y, z] } of nodes) {
    if (tier > 2) continue; // notes not written yet sit far out: a few may leave the picture
    const r = Math.hypot(x, z);
    w = Math.max(w, r);
    h = Math.max(h, Math.abs(y * cp) + r * Math.abs(sp));
  }
  return [w * near, h * near];
}

export class View extends EventTarget {
  camera = new Camera();
  time = 0; motion = 0; paused = false; running = false; frames = 0;
  reserved = []; // screen areas taken by the interface, where no label should go
  selected = null; hovered = null; bridge = null; hoveredBridge = null; pulse = null;
  highlight = null; // nodes found by the search
  lens = null; // nodes of the list that is open, lit when nothing else is chosen

  constructor(stage, pair, { capture = false } = {}) {
    super();
    this.stage = stage;
    this.capture = capture; // never rest, never lower the resolution: used to record the docs
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.touch = matchMedia('(pointer: coarse)');
    this.small = Math.min(screen.width, screen.height) < 700;
    this.maxRatio = 2;
    this.keys = new Set();
    this.pointers = new Map();
    const [gl, overlay] = stage.querySelectorAll('canvas');
    this.renderer = new Renderer(gl, () => this.wake());
    this.overlay = new Overlay(overlay);
    this.renderer.setSky(buildSky({ random: seeded(12345), density: this.density }));
    this.setPair(pair);
    this.listen(overlay);
    this.resize();
  }

  /** Replaces the notes on show, keeping the scene. */
  setPair(pair) {
    this.pair = pair;
    this.selected = this.hovered = this.bridge = this.hoveredBridge = this.highlight = this.lens = this.pulse = null;
    for (const graph of pair.graphs) { rank(graph); forceLayout(graph); }
    this.overlay.forget();
    if (this.scene) this.setScene(this.scene);
  }

  /** Share of the particles to draw: two people have to cost about as much as one. */
  get density() { return this.small ? 0.35 : 0.7; }
  get portrait() { return this.camera.width < this.camera.height; }
  get webgl() { return !!this.renderer.gl; }

  setScene(scene) {
    this.scene = scene;
    this.hovered = this.hoveredBridge = null;
    this.built = this.portrait;
    this.renderer.setScenes(this.pair.graphs.map((graph, i) => tint(buildScene(scene, graph, { random: seeded(12345 + i), density: this.density, portrait: this.portrait }), rgb(PEOPLE[i]))));
    for (const { nodes } of this.pair.graphs) {
      // Sizes were drawn for about 90 nodes; past that they shrink, or discs would hide the scene.
      const fit = Math.max(0.35, Math.min(1, Math.sqrt(90 / nodes.length)));
      nodes.forEach((n) => {
        n.radius = n.slot.r || Math.min(n.slot.max || Infinity, (n.tier === 0 ? 1 : fit) * (KINDS[n.kind].size + Math.min(n.degree, 10) * 0.2) * scene.cam.ns * (scene.cam.flat ? 1 : 1.35));
        place(n, this.time);
      });
    }
    const reach = scene.cam.flat ? boxFor(this.portrait).map((v) => v / 2) : this.pair.graphs.map((g) => reachOf(g.nodes, scene.cam)).reduce((a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
    this.framing = { reach, stacked: this.portrait };
    this.camera.frame(scene, { ...this.framing, arrive: true, instant: this.reduced.matches });
    this.wake();
  }

  select(node, { fly = false } = {}) {
    this.selected = node;
    this.bridge = null;
    this.pulse = node && !this.reduced.matches ? { hops: hopsFrom(node), from: performance.now() / 1000 } : null;
    if (this.pulse) this.pulse.last = Math.max(...this.pulse.hops.values());
    if (node && fly) this.camera.flyTo(node);
    this.wake();
  }
  /** Shows one bridge, with both its ends. */
  selectBridge(bridge) {
    this.select(null);
    this.bridge = bridge;
    this.center();
  }

  center() { this.camera.frame(this.scene, this.framing); this.wake(); }
  zoom(k) { this.camera.zoom(k); this.wake(); }
  setPaused(paused) { this.paused = paused; this.wake(); }
  setHighlight(nodes) { this.highlight = nodes; this.wake(); }
  setLens(nodes) { this.lens = nodes; this.wake(); }
  /** Pixels covered by panels, so the subject stays in the free area. */
  setInsets({ right = 0, bottom = 0 }) { this.camera.cover(right, bottom); this.wake(); }

  /** Restarts the loop after any input. */
  wake() {
    const now = performance.now() / 1000;
    this.idleAt = now + IDLE_AFTER;
    this.drawUntil = now + 0.3;
    if (this.running || !this.scene) return;
    this.running = true;
    this.last = now;
    requestAnimationFrame(this.frame);
    this.dispatchEvent(new Event('awake'));
  }

  frame = () => {
    const now = performance.now() / 1000, elapsed = now - this.last, dt = Math.min(0.05, elapsed);
    this.last = now;
    this.frames++;
    this.adapt(elapsed);
    const still = this.reduced.matches;
    const target = !this.paused && !still && (this.capture || now < this.idleAt) ? 1 : 0;
    this.motion += (target - this.motion) * Math.min(1, dt * 3);
    if (!target && this.motion < 0.01) this.motion = 0;
    this.time += dt * this.motion;

    const { nodes } = this.pair, cam = this.camera;
    if (this.keys.size) {
      const k = (a, b) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
      cam.fly([k('d', 'arrowright') - k('a', 'arrowleft'), k('e') - k('q'), k('w', 'arrowup') - k('s', 'arrowdown')], dt);
      this.drawUntil = now + 0.3;
    }
    for (const n of nodes) place(n, this.time);
    const moving = cam.update(dt, { drift: this.pointers.size ? 0 : dt * this.motion, instant: still });
    this.pulseAt = this.pulse ? (now - this.pulse.from) * HOPS_PER_SECOND : 0;
    if (this.pulse && this.pulseAt > this.pulse.last) this.pulse = null;
    this.paint();

    if (this.motion || moving || this.pulse || now < this.drawUntil) requestAnimationFrame(this.frame);
    else { this.running = false; this.dispatchEvent(new Event('rest')); }
  };

  /** Draws the current moment on both canvases. */
  paint({ titles = true, reserved = this.reserved } = {}) {
    const { nodes, edges, bridges, graphs } = this.pair;
    const { selected, bridge } = this;
    let active = this.highlight;
    if (!active && selected) active = new Set([selected, ...selected.edges.map((e) => other(e, selected)), ...selected.bridges.filter((b) => b.visible).map((b) => across(b, selected))]);
    if (!active && bridge) active = new Set([bridge.a, bridge.b]);
    if (!active) active = this.lens;
    const common = { time: this.time, camera: this.camera, ratio: this.ratio, scene: this.scene, active };
    this.renderer.draw({ ...common, people: graphs });
    this.overlay.draw({ ...common, nodes, edges, bridges, titles, reserved, selected, bridge, hovered: this.hovered, hoveredBridge: this.hoveredBridge, pulse: this.pulse && this.pulse.hops, pulseAt: this.pulseAt, sparks: !this.reduced.matches, background: !this.renderer.ready });
  }

  /** The current moment as one canvas: sharp, centred and without the interface. */
  snapshot({ titles }) {
    const { ratio, camera, hovered, hoveredBridge } = this, { shift, width, height } = camera, canvas = document.createElement('canvas');
    this.setRatio(Math.max(2, ratio));
    camera.shift = [0, 0];
    this.hovered = this.hoveredBridge = null;
    this.paint({ titles, reserved: [[width - 130, height - 32, width, height]] });
    canvas.width = this.renderer.canvas.width;
    canvas.height = this.renderer.canvas.height;
    const c = canvas.getContext('2d');
    // Copied at once: a browser may clear a WebGL canvas as soon as this task ends.
    if (this.renderer.ready) c.drawImage(this.renderer.canvas, 0, 0);
    c.drawImage(this.overlay.canvas, 0, 0);
    c.scale(this.ratio, this.ratio);
    this.overlay.text(c, 'Shared Brain 3D', width - 14, height - 14, { align: 'right', color: '#a9a7a1' });
    Object.assign(this, { hovered, hoveredBridge });
    camera.shift = shift;
    this.setRatio(ratio);
    this.paint();
    return canvas;
  }

  setRatio(ratio) {
    this.ratio = ratio;
    const { width, height } = this.camera;
    for (const c of [this.renderer.canvas, this.overlay.canvas]) { c.width = Math.round(width * ratio); c.height = Math.round(height * ratio); }
  }

  /** Steps the resolution down once if the machine cannot keep up. */
  adapt(elapsed) {
    if (this.capture || this.ratio <= 1 || elapsed > 0.5) return;
    this.slow = elapsed > 0.034 ? (this.slow || 0) + 1 : Math.max(0, (this.slow || 0) - 1);
    if (this.slow > 45) { this.slow = 0; this.maxRatio = this.ratio > 1.5 ? 1.5 : 1; this.resize(); }
  }

  resize() {
    const box = this.stage.getBoundingClientRect(), w = Math.max(1, box.width), h = Math.max(1, box.height);
    this.camera.width = w;
    this.camera.height = h;
    this.setRatio(Math.min(this.maxRatio, devicePixelRatio || 1));
    if (this.scene && this.built !== this.portrait) this.setScene(this.scene); // the phone was turned
    else if (this.scene) { // keep the whole in the picture, unless the reader has gone somewhere
      const { home, goalDistance, following } = this.camera;
      if (!following && Math.abs(goalDistance - home) < 1) this.center(); else this.camera.fit();
    }
    this.dispatchEvent(new Event('resize'));
    this.wake();
  }

  listen(canvas) {
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.reduced.addEventListener('change', () => this.wake());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });

    const local = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const pick = (e) => this.overlay.pick(this.pair.nodes, ...local(e), e.pointerType === 'touch' ? 24 : 12);
    const pickBridge = (e) => this.overlay.pickBridge(this.pair.bridges, ...local(e), e.pointerType === 'touch' ? 16 : 7);
    const pair = () => { const [a, b] = [...this.pointers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    let travelled = 0, panning = false, pinch = null;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // A tap can open a panel under the finger; without this its click would land on the panel.
    canvas.addEventListener('touchend', (e) => { e.preventDefault(); document.activeElement.blur(); });
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (!this.pointers.size) travelled = 0;
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      panning = e.button === 2 || e.shiftKey;
      if (this.pointers.size === 2) pinch = pair();
      this.wake();
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) {
        this.hovered = e.pointerType === 'touch' ? null : pick(e);
        this.hoveredBridge = this.hovered || e.pointerType === 'touch' ? null : pickBridge(e);
        canvas.style.cursor = this.hovered || this.hoveredBridge ? 'pointer' : 'grab';
        return this.wake();
      }
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pointers.size === 2) {
        const now = pair();
        this.camera.zoom(now.d / (pinch.d || 1));
        this.camera.slide(now.x - pinch.x, now.y - pinch.y);
        pinch = now;
        travelled = 99;
      } else {
        travelled += Math.abs(dx) + Math.abs(dy);
        if (panning) this.camera.slide(dx, dy); else this.camera.rotate(dx, dy);
      }
      this.wake();
    });
    const release = (e) => {
      if (!this.pointers.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && travelled < 7) { const node = pick(e); this.dispatchEvent(new CustomEvent('pick', { detail: { node, bridge: node ? null : pickBridge(e), fly: false } })); }
      this.wake();
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { this.hovered = this.hoveredBridge = null; this.wake(); });
    canvas.addEventListener('dblclick', (e) => { const node = pick(e); if (node) this.dispatchEvent(new CustomEvent('pick', { detail: { node, fly: true } })); });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.0013)); }, { passive: false });

    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, dialog, [role=listbox]')) return;
      const k = e.key.toLowerCase();
      if (!/^([wasdqe]|arrow(up|down|left|right))$/.test(k)) return;
      if (k.startsWith('arrow')) { if (e.target !== document.body) return; e.preventDefault(); }
      this.keys.add(k);
      this.wake();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
  }
}
