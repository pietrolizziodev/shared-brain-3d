// An orbit camera with eased motion, looking at two things at once. Each person's notes
// keep to their own side of the picture: turning the scene turns both in place, so
// neither ever hides behind the other. Flat scenes are seen from the front and only move.
import { clamp } from './math.js';

export class Camera {
  yaw = 0.6; pitch = -0.3; distance = 3000; goalDistance = 2400;
  target = [0, 0, 0]; goal = [0, 0, 0]; // the point each scene turns around, in its own space
  pan = [0, 0, 0]; goalPan = [0, 0, 0]; // where the camera stands: right, up, forward
  sides = [[0, 0], [0, 0]]; // where each person sits: right, up
  shift = [0, 0]; goalShift = [0, 0]; // moves the centre of the picture, in pixels, clear of open panels
  following = null; covered = [0, 0]; depth = 0;
  width = 1; height = 1;

  /**
   * Frames both people in the part of the page that the interface leaves free. `reach` is
   * half the width and half the height of one of them. `arrive` starts further out and glides in.
   */
  frame(scene, { reach: [w, h], stacked, arrive, instant }) {
    const gap = (stacked ? h : w) * (scene.cam.flat ? 0.05 : 0.14);
    this.flat = !!scene.cam.flat;
    this.depth = this.flat ? 0 : w * 0.35; // what is nearer than the centre looks bigger, so stand back a little more
    this.sides = stacked ? [[0, h + gap], [0, -h - gap]] : [[-w - gap, 0], [w + gap, 0]];
    this.all = stacked ? [w, 2 * h + gap] : [2 * w + gap, h];
    this.following = null;
    this.goal = [0, 0, 0];
    this.fit();
    this.goalDistance = this.home;
    this.goalPan = this.middle.slice();
    this.pitch = this.flat ? 0 : scene.cam.pit;
    if (this.flat) this.yaw = 0;
    if (arrive) {
      if (!this.flat) this.yaw = scene.cam.yaw;
      this.target = [0, 0, 0];
      this.pan = this.goalPan.slice();
      this.distance = this.flat || instant ? this.home : this.home * 1.5;
    }
  }

  /** Works out from where both people fill the free part of the page: `home` and `middle`. */
  fit() {
    const small = this.width <= 760 || this.height <= 600, [left, right, top, bottom] = small ? [10, 10, 122, 104] : [140, 30, 92, 104];
    const scale = (w, h) => Math.max(0.02, Math.min((w - left - right) / 2 / this.all[0], (h - top - bottom) / 2 / this.all[1]));
    const [w, h] = this.covered, free = scale(this.width, this.height), k = Math.max(free * 0.62, scale(this.width - w, this.height - h + (h ? bottom - 10 : 0)));
    this.home = (Math.min(this.width, this.height) * 1.15) / k + this.depth;
    this.middle = [(right - left) / 2 / k, (top - (h ? 10 : bottom)) / 2 / k, 0];
  }

  /** An open panel covers this much at the right and at the bottom: moves aside and stands back. */
  cover(right, bottom) {
    this.goalShift = [-right / 2, -bottom / 2];
    if (!this.all || (this.covered[0] === right && this.covered[1] === bottom)) return;
    const { home, middle } = this;
    this.covered = [right, bottom];
    this.fit();
    if (this.following) return;
    this.goalDistance *= this.home / home;
    this.goalPan = this.goalPan.map((v, i) => v + this.middle[i] - middle[i]);
  }

  /** Goes to a note. If a bridge starts there, both ends stay in the picture. */
  flyTo(node) {
    if (node.bridges.some((b) => b.visible)) {
      this.following = null;
      this.goal = [0, 0, 0];
      this.goalPan = this.middle.slice();
      this.goalDistance = this.home * 0.92;
      return;
    }
    this.following = node;
    this.goalPan = [...this.sides[node.brain], 0];
    this.goalDistance = Math.min(this.goalDistance, this.home * 0.4);
  }

  rotate(dx, dy) {
    if (this.flat) return this.slide(dx, dy);
    this.yaw -= dx * 0.005;
    this.pitch = clamp(this.pitch - dy * 0.005, -1.5, 1.5);
  }

  /** Moves the picture with the pointer. */
  slide(dx, dy) {
    this.release();
    const k = Math.max(this.distance, 100) / this.focal;
    this.goalPan[0] -= dx * k;
    this.goalPan[1] += dy * k;
  }

  zoom(k) {
    if (k > 1 && this.goalDistance <= 45 && !this.flat) { this.release(); this.goalPan[2] += 45; } // already there: keep going forward
    this.goalDistance = clamp(this.goalDistance / k, 40, 24000);
  }

  /** Moves with the keyboard: `v` is right, up, forward in -1..1. */
  fly(v, dt) {
    this.release();
    const s = Math.max(this.distance, 140) * dt * 0.9, [x, y, z] = this.flat ? [v[0], v[1] + v[2], 0] : v;
    this.goalPan[0] += x * s; this.goalPan[1] += y * s; this.goalPan[2] += z * s;
  }

  /** Stops following a note, without a jump. */
  release() {
    if (this.following) this.goal = this.following.world.slice();
    this.following = null;
  }

  /** Advances the easing by dt seconds; returns true while still moving. */
  update(dt, { drift = 0, instant = false } = {}) {
    if (this.following) this.goal = this.following.world.slice();
    // 0.08 and 0.1 per frame at 60 fps, made independent of the frame rate
    const slow = instant ? 1 : 1 - Math.pow(0.92, dt * 60), fast = instant ? 1 : 1 - Math.pow(0.9, dt * 60);
    this.distance += (this.goalDistance - this.distance) * slow;
    let moving = Math.abs(this.goalDistance - this.distance) > this.distance * 0.002;
    const ease = (at, goal, slack) => at.forEach((v, i) => { at[i] = v + (goal[i] - v) * fast; moving ||= Math.abs(goal[i] - at[i]) > slack; });
    ease(this.target, this.goal, this.distance * 0.001);
    ease(this.pan, this.goalPan, this.distance * 0.001);
    ease(this.shift, this.goalShift, 0.5);
    if (!this.following && !this.flat) this.yaw += drift * 0.025;
    this.cy = Math.cos(this.yaw); this.sy = Math.sin(this.yaw);
    this.cp = Math.cos(this.pitch); this.sp = Math.sin(this.pitch);
    this.focal = Math.min(this.width, this.height) * 1.15;
    return moving;
  }

  /** What to add to a turned point of a person to put it on their side. */
  move(who) { const [x, y] = this.sides[who]; return [x - this.pan[0], y - this.pan[1], -this.pan[2]]; }

  /** World to screen: [x, y, scale], or null behind the viewer. Same maths as the vertex shader. */
  project(p, who) {
    const x = p[0] - this.target[0], y = p[1] - this.target[1], z = p[2] - this.target[2], [mx, my, mz] = this.move(who);
    const x1 = x * this.cy + z * this.sy + mx, z1 = -x * this.sy + z * this.cy;
    const y1 = y * this.cp - z1 * this.sp + my, z2 = y * this.sp + z1 * this.cp + this.distance + mz;
    if (z2 < 12) return null;
    const s = this.focal / z2;
    return [this.width / 2 + this.shift[0] + x1 * s, this.height / 2 + this.shift[1] - y1 * s, s];
  }
}
