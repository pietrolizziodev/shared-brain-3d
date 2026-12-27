// The 2D canvas above the particles: links, bridges, node discs and labels, plus the
// screen position of every node, which picking relies on.
import { TAU } from './math.js';
import { COMMON, LINKS, SHADES, colorOf } from './graph.js';

const MAX_LABELS = 70;

export class Overlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.font = getComputedStyle(canvas).fontFamily;
    this.forget();
  }

  /** Drops what was remembered about the nodes, for when others take their place. */
  forget() {
    this.widths = new Map();
    this.labelled = new Map(); // node -> the box of its title
  }

  /** `pulse` maps nodes to hops from the selection; `pulseAt` is how many hops the signal has covered. */
  draw({ nodes, edges, bridges, camera, ratio, time, scene, active, selected, bridge, hovered, hoveredBridge, pulse, pulseAt, sparks, background, reserved, titles }) {
    const c = this.ctx;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, camera.width, camera.height);
    if (background) { c.fillStyle = '#050507'; c.fillRect(0, 0, camera.width, camera.height); }

    const shown = [];
    for (const n of nodes) {
      const at = n.visible ? camera.project(n.world, n.brain) : null;
      n.screen = at && { x: at[0], y: at[1], scale: at[2], r: Math.max(2, n.radius * at[2]) };
      if (at) shown.push(n);
    }
    const dot = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };

    // Densely linked vaults would drown the scene, so resting links fade as their number grows.
    const calm = Math.min(1, Math.sqrt(140 / edges.length)), shade = { folder: 'folder', link: 'note', tag: 'tag', missing: 'missing' };
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    edges.forEach((e, i) => {
      const a = e.a.screen, b = e.b.screen;
      if (!a || !b) return;
      const on = active && active.has(e.a) && active.has(e.b) && (!selected || e.a === selected || e.b === selected);
      const alpha = active ? (on ? (selected ? 0.8 : 0.22) : 0.04 * calm) : (e.kind === 'folder' ? 0.2 : 0.3) * calm * (scene.cam.links || 1);
      let dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), w = LINKS[e.kind].weight;
      if (d < a.r + b.r + 9 || d > 6000) return;
      dx /= d; dy /= d;
      const x0 = a.x + dx * (a.r + 3.5), y0 = a.y + dy * (a.r + 3.5), x1 = b.x - dx * (b.r + 3.5), y1 = b.y - dy * (b.r + 3.5);
      c.globalAlpha = alpha;
      c.strokeStyle = SHADES[e.a.brain][shade[e.kind]];
      c.lineWidth = 0.5 + w * 0.6;
      const via = scene.bend && scene.bend(e.a, e.b, e.kind);
      let at = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      c.beginPath(); c.moveTo(x0, y0);
      if (via) {
        const [p, q] = via.map((v) => camera.project(v, e.a.brain));
        c.bezierCurveTo(p[0], p[1], q[0], q[1], x1, y1);
        at = (t) => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0] * x0 + k[1] * p[0] + k[2] * q[0] + k[3] * x1, k[0] * y0 + k[1] * p[1] + k[2] * q[1] + k[3] * y1]; };
      } else c.lineTo(x1, y1);
      const drawn = on || !(scene.cam.quiet || (scene.bend && !via));
      if (drawn) c.stroke();

      c.fillStyle = '#fff';
      const ha = pulse && pulse.get(e.a), hb = pulse && pulse.get(e.b);
      const f = ha != null && hb != null && ha !== hb ? pulseAt - Math.min(ha, hb) : -1;
      if (f >= 0 && f <= 1) { const t = ha < hb ? f : 1 - f; c.globalAlpha = 1; dot(...at(t), 2.2); }
      else if (sparks && drawn && (on || (!active && i % Math.ceil(edges.length / 400) === 0))) {
        const t = (time * 0.3 * (0.6 + w) + i * 0.137) % 1;
        c.globalAlpha = on ? 0.95 : 0.55;
        dot(...at(t), on ? 1.6 : 1.1);
      }
    });
    this.bridges(bridges, { flat: scene.cam.flat, camera, time, active, selected, bridge, hoveredBridge, pulse, pulseAt, sparks });
    c.globalCompositeOperation = 'source-over';

    shown.sort((a, b) => a.screen.scale - b.screen.scale);
    for (const n of shown) {
      const { x, y, r, scale } = n.screen, lit = !active || active.has(n);
      c.globalAlpha = lit ? 1 : 0.18;
      if (scene.cam.dark && n.kind === 'root') {
        const horizon = Math.max(r, 50 * scale);
        c.fillStyle = '#000'; dot(x, y, horizon);
        c.strokeStyle = colorOf(n); c.lineWidth = 1; c.beginPath(); c.arc(x, y, horizon, 0, TAU); c.stroke();
      } else if (n.kind === 'missing') { // hollow: there is nothing in it yet
        c.fillStyle = '#08080a'; dot(x, y, r);
        c.strokeStyle = colorOf(n); c.lineWidth = 1.3; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      } else { c.fillStyle = colorOf(n); dot(x, y, r); if (!n.slot.r) { c.fillStyle = '#fffaf0'; dot(x, y, r * 0.42); } }
      if (n === selected || n === hovered) { c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = n === selected ? 1.6 : 1; c.beginPath(); c.arc(x, y, r + 4, 0, TAU); c.stroke(); }
    }
    if (titles) this.labels(shown, { active, selected, bridge, hovered, camera, reserved, scene });
    if (titles && (hoveredBridge || bridge)) this.reason(hoveredBridge || bridge, camera);
    c.globalAlpha = 1;
  }

  /**
   * Bridges run together where they cross from one person to the other, so many of them read
   * as one bright band and each can still be followed to its ends. Solid: same. Dashed: similar.
   */
  bridges(bridges, { flat, camera, time, active, selected, bridge, hoveredBridge, pulse, pulseAt, sparks }) {
    const c = this.ctx, middle = [0, 1].map((who) => camera.project(camera.target, who));
    const on = bridges.filter((b) => { b.curve = null; return b.visible && b.a.screen && b.b.screen; });
    if (!on.length || !middle[0] || !middle[1]) return;
    const mx = (middle[0][0] + middle[1][0]) / 2, my = (middle[0][1] + middle[1][1]) / 2, calm = Math.min(1, Math.sqrt(60 / on.length));
    const stacked = Math.abs(middle[0][1] - middle[1][1]) > Math.abs(middle[0][0] - middle[1][0]);
    c.strokeStyle = c.fillStyle = COMMON;
    on.forEach((b, i) => {
      const { x: ax, y: ay } = b.a.screen, { x: bx, y: by } = b.b.screen;
      // The point where it crosses: near the middle, in the order in which the ends lie.
      const wx = stacked ? mx + ((ax + bx) / 2 - mx) * 0.4 : (ax + bx) / 2 * 0.3 + mx * 0.7, wy = stacked ? (ay + by) / 2 * 0.3 + my * 0.7 : my + ((ay + by) / 2 - my) * 0.4;
      const toward = (x, y) => (stacked ? [x + (wx - x) * 0.85, y + (wy - y) * 0.6] : [x + (wx - x) * 0.6, y + (wy - y) * 0.85]);
      const [px, py] = toward(ax, ay), [qx, qy] = toward(bx, by);
      const at = (t) => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0] * ax + k[1] * px + k[2] * qx + k[3] * bx, k[0] * ay + k[1] * py + k[2] * qy + k[3] * by]; };
      b.curve = at;
      const chosen = b === bridge || b === hoveredBridge || (selected && (b.a === selected || b.b === selected)), lit = chosen || !active || (!selected && !bridge && active.has(b.a) && active.has(b.b));
      const alpha = chosen ? 1 : lit ? (flat && !active ? 0.42 : 0.62) * calm : 0.05, similar = b.kind === 'similar';
      c.beginPath(); c.moveTo(ax, ay); c.bezierCurveTo(px, py, qx, qy, bx, by);
      if (lit) { c.globalAlpha = alpha * (similar ? 0.1 : 0.17); c.lineWidth = chosen ? 9 : 6; c.stroke(); } // the glow
      c.setLineDash(similar ? [5, 7] : []);
      c.globalAlpha = alpha; c.lineWidth = chosen ? 2 : 1.25; c.stroke();
      c.setLineDash([]);
      const ha = pulse && pulse.get(b.a), hb = pulse && pulse.get(b.b), f = ha != null && hb != null && ha !== hb ? pulseAt - Math.min(ha, hb) : -1;
      const dot = (t, r) => { const [x, y] = at(t); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
      if (f >= 0 && f <= 1) { c.globalAlpha = 1; dot(ha < hb ? f : 1 - f, 3); }
      else if (sparks && lit && (chosen || i % Math.ceil(on.length / 120) === 0)) { const t = (time * 0.14 + i * 0.381) % 1; c.globalAlpha = Math.min(1, alpha * 1.6); dot(i % 2 ? t : 1 - t, chosen ? 2.4 : 1.8); }
    });
  }

  /** Why a bridge exists, written on it. */
  reason(b, camera) {
    if (!b.curve) return;
    const c = this.ctx, [x, y] = b.curve(0.5), lines = [b.by === 'tag' ? b.a.label : b.a.label === b.b.label ? b.a.label : `${b.a.label} · ${b.b.label}`, b.because];
    c.globalAlpha = 1;
    c.font = '11px ' + this.font;
    const half = Math.max(...lines.map((l) => c.measureText(l).width)) / 2 + 12, at = Math.max(half + 6, Math.min(camera.width - half - 6, x)), up = y > 80 ? y - 34 : y + 44;
    c.fillStyle = 'rgba(12,12,14,.9)'; c.strokeStyle = COMMON; c.lineWidth = 1;
    c.beginPath(); c.roundRect(at - half, up - 26, half * 2, 40, 4); c.fill(); c.stroke();
    c.textAlign = 'center';
    c.fillStyle = '#f1f0ed'; c.fillText(lines[0], at, up - 9);
    c.fillStyle = COMMON; c.fillText(lines[1], at, up + 7);
  }

  /** Text with a dark edge, readable over anything. */
  text(c, text, x, y, { font = '11px ' + this.font, align = 'left', color = '#f1f0ed' } = {}) {
    c.font = font; c.textAlign = align;
    c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = 'rgba(3,3,5,.85)'; c.strokeText(text, x, y);
    c.fillStyle = color; c.fillText(text, x, y);
  }

  /** Most important first; a label that would cover another one is left out. */
  labels(shown, { active, selected, bridge, hovered, camera, reserved, scene }) {
    const c = this.ctx, score = new Map(), { flat, centred, tilt = 0 } = scene.cam, cos = Math.cos(tilt), sin = Math.sin(tilt);
    for (const n of shown) {
      const lit = active && active.has(n);
      if (active && !lit && n !== hovered && n.tier !== 0) continue;
      if (!flat && !active && n.tier > 1 && n !== hovered && n.screen.r < 6) continue;
      score.set(n, (n === hovered ? 1e6 : 0) + (n === selected ? 1e5 : 0) + (lit ? 1e4 : 0) + (n.kind === 'root' ? (selected || bridge ? 5e3 : 2e6) : n.tier === 0 ? 1e3 : 0) + (this.labelled.has(n) ? 40 : 0) + n.degree * 4 + n.screen.scale * 20);
    }
    const edge = camera.width + 2 * Math.min(0, camera.shift[0]); // where an open panel begins
    const hits = (list, box) => list.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    // Slanted titles are compared with each other in their own, turned frame.
    const placed = tilt ? [] : reserved.slice(), next = new Map();
    const discs = shown.filter((n) => n.slot.r).map(({ screen: { x, y, r } }) => [x - r, y - r, x + r, y + r]);
    for (const n of [...score.keys()].sort((a, b) => score.get(b) - score.get(a))) {
      if (next.size >= (flat ? 300 : MAX_LABELS)) break;
      const big = n.tier === 0, font = (n.kind === 'root' ? '600 17px ' : big ? '600 12px ' : '11px ') + this.font;
      let text = n.label.length > 34 ? n.label.slice(0, 33) + '…' : n.label;
      c.font = font;
      let w = this.widths.get(n);
      if (!w) this.widths.set(n, (w = c.measureText(text).width));
      const { x, y, r } = n.screen, above = n === hovered || n === selected;
      const lit = active && active.has(n);
      if (x < 0 || x > edge || y < 0 || y > camera.height) continue;
      const person = n.kind === 'root', within = centred && n.slot.r && !above && !lit && !person, room = within ? 2 * r - 6 : n.slot.room && !above && !person ? n.slot.room * n.screen.scale : Infinity;
      if (w > room) { // shorten it to fit in its disc or column, or wait for a closer look
        const keep = Math.floor((text.length * (room - 6)) / w);
        if (keep < 4) continue;
        text = text.slice(0, keep).trimEnd() + '…';
        w = c.measureText(text).width;
      }
      const right = x + r + 6 + w < edge - 4;
      let left = within ? x - w / 2 : right || tilt ? x + r + 6 : x - r - 6 - w, line = y;
      const around = () => [left - 3, line - 8, left + w + 3, line + 8];
      if (n.slot.out) { // outwards: beside the node or above or below it, whichever is more outwards and free
        const [dx, dy] = n.slot.out, beside = [dx > 0 ? x + r + 6 : x - r - 6 - w, y], over = [x - w / 2, y - Math.sign(dy) * (r + 12)];
        const spots = Math.abs(dx) > 0.4 ? [beside, over] : [over, beside];
        const inside = (spot) => spot[0] > 4 && spot[0] + w < edge - 4;
        const free = spots.find((spot) => { [left, line] = spot; return inside(spot) && !hits(placed, around()) && !hits(discs, around()); });
        if (!free && !above) continue;
        [left, line] = free || spots.find(inside) || spots[0];
      }
      const box = around();
      if (tilt) {
        const u = x * cos + y * sin, v = y * cos - x * sin, end = [x + (r + 6 + w) * cos, y + (r + 6 + w) * sin];
        box.splice(0, 4, u + r + 3, v - 7, u + r + 9 + w, v + 7);
        if (!above && hits(reserved, [x, end[1], end[0], y])) continue;
      }
      if (!above && hits(placed, box)) continue;
      placed.push(box);
      next.set(n, box);
      c.globalAlpha = active && !lit && n !== hovered ? 0.35 : big || active || n === hovered ? 1 : 0.8;
      const style = { font, color: big ? colorOf(n) : undefined };
      if (tilt) { c.save(); c.translate(x, y); c.rotate(tilt); this.text(c, text, r + 6, 4, style); c.restore(); }
      else if (within) { c.fillStyle = '#1a1206'; c.fillText(text, left, y + 4); }
      else this.text(c, text, left, line + 4, style);
    }
    this.labelled = next;
  }

  /** The bridge under a point. */
  pickBridge(bridges, x, y, slack) {
    let best = null, distance = slack;
    for (const b of bridges) {
      if (!b.visible || !b.curve) continue;
      let [px, py] = b.curve(0);
      for (let i = 1; i <= 24; i++) {
        const [qx, qy] = b.curve(i / 24), dx = qx - px, dy = qy - py, t = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(px + dx * t - x, py + dy * t - y);
        if (d < distance) { best = b; distance = d; }
        px = qx; py = qy;
      }
    }
    return best;
  }

  /** The visible node under a point, with extra slack for fingers. */
  pick(nodes, x, y, slack) {
    let best = null, distance = Infinity;
    for (const n of nodes) {
      if (!n.screen || !n.visible) continue;
      const d = Math.hypot(x - n.screen.x, y - n.screen.y);
      if (d <= Math.max(slack, n.screen.r + 7) && d < distance) { best = n; distance = d; }
    }
    return best;
  }
}
