// WebGL 1, one program, additive points. Each scene is one static buffer: all
// particle motion is a function of time computed in the vertex shader, so the
// CPU never touches a particle again after building it.
import { STRIDE } from './builder.js';
import { colorOf, SHADES } from './graph.js';
import { rgb } from './math.js';

const VERTEX = `
attribute vec3 aPos, aCenter; attribute vec2 aTilt; attribute vec4 aColor, aMotion; attribute float aSize;
uniform float uTime, uFocal, uDistance, uRatio, uGain; uniform vec2 uView, uShift; uniform vec3 uTarget, uMove; uniform vec4 uRot;
varying vec4 vColor;
void main() {
  vec3 p = aPos; float alpha = 1.;
  // aMotion: x spin speed, y phase, z flow (<0) or breathing (>0), w breathing speed
  if (aMotion.z < 0.) { float f = fract(uTime * -aMotion.z + aMotion.y); p *= f; alpha = sin(f * 3.1416); }
  else if (aMotion.z > 0.) { p *= 1. + aMotion.z * sin(uTime * aMotion.w + aMotion.y * 6.2832); }
  float a = aMotion.x * uTime, c = cos(a), s = sin(a);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  c = cos(aTilt.x); s = sin(aTilt.x); p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
  c = cos(aTilt.y); s = sin(aTilt.y); p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
  p += aCenter - uTarget;
  float x1 = p.x * uRot.x + p.z * uRot.y, z1 = -p.x * uRot.y + p.z * uRot.x;
  float y1 = p.y * uRot.z - z1 * uRot.w, z2 = p.y * uRot.w + z1 * uRot.z + uDistance;
  x1 += uMove.x; y1 += uMove.y; z2 += uMove.z; // each person beside the other, seen from any side
  gl_Position = vec4((x1 * uFocal + uShift.x * z2) * 2. / uView.x, (y1 * uFocal - uShift.y * z2) * 2. / uView.y, 0., z2);
  float size = aSize * uFocal / max(z2, 1.) * 1.7;
  float twinkle = .8 + .2 * sin(uTime * 2.6 + fract(aPos.x * 12.9898 + aPos.y * 78.233 + aPos.z * 37.719) * 6.2832);
  vColor = vec4(aColor.rgb, aColor.a * alpha * twinkle * uGain * clamp(size / 1.6, .35, 1.) * smoothstep(8., 70., z2));
  gl_PointSize = clamp(size, 1.6, 200.) * uRatio;
}`;
const FRAGMENT = `
precision mediump float; varying vec4 vColor;
void main() {
  vec2 d = gl_PointCoord - .5; float r = dot(d, d) * 4.;
  if (r > 1.) discard;
  gl_FragColor = vec4(vColor.rgb * vColor.a * (exp(-r * 4.5) - .011), 1.);
}`;
const ATTRIBUTES = [['aPos', 3], ['aCenter', 3], ['aTilt', 2], ['aColor', 4], ['aSize', 1], ['aMotion', 4]];
const UNIFORMS = ['uTime', 'uFocal', 'uDistance', 'uRatio', 'uGain', 'uView', 'uShift', 'uTarget', 'uMove', 'uRot'];

const RGB = Object.fromEntries(SHADES.flatMap((s) => Object.values(s)).map((c) => [c, rgb(c)]));

export class Renderer {
  constructor(canvas, onRestore) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (this.gl) this.init();
    // Phones drop the context of a page left in the background.
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.setSky(this.skyData); this.setScenes(this.sceneData); onRestore(); });
  }

  init() {
    const gl = this.gl;
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.attributes = ATTRIBUTES.map(([name, size]) => { const at = gl.getAttribLocation(program, name); gl.enableVertexAttribArray(at); return [at, size]; });
    this.u = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.sky = gl.createBuffer(); this.scenes = [gl.createBuffer(), gl.createBuffer()]; this.nodes = gl.createBuffer();
    this.ready = true;
  }

  upload(buffer, data) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.STATIC_DRAW);
  }
  setSky(data) { this.skyData = data; if (this.ready) this.upload(this.sky, data); }
  /** The particles of each person. */
  setScenes(data) { this.sceneData = data; if (this.ready) data.forEach((d, i) => this.upload(this.scenes[i], d)); }

  points(buffer, floats, first = 0) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    for (const [at, size] of this.attributes) { gl.vertexAttribPointer(at, size, gl.FLOAT, false, STRIDE * 4, offset); offset += size * 4; }
    gl.drawArrays(gl.POINTS, first / STRIDE, floats / STRIDE);
  }

  draw({ time, camera, ratio, scene, people, active }) {
    if (!this.ready) return;
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.01, 0.01, 0.014, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.uTime, time); gl.uniform1f(u.uFocal, camera.focal); gl.uniform1f(u.uRatio, ratio);
    gl.uniform2f(u.uView, camera.width, camera.height); gl.uniform2f(u.uShift, camera.shift[0], camera.shift[1]);
    gl.uniform4f(u.uRot, camera.cy, camera.sy, camera.cp, camera.sp);

    gl.uniform3f(u.uTarget, 0, 0, 0); gl.uniform3f(u.uMove, 0, 0, 0); gl.uniform1f(u.uDistance, 0); gl.uniform1f(u.uGain, 1.5);
    this.points(this.sky, this.skyData.length);

    gl.uniform3f(u.uTarget, ...camera.target); gl.uniform1f(u.uDistance, camera.distance);
    gl.uniform1f(u.uGain, (active ? 1.2 : scene.cam.gain || 2.8) * (scene.cam.flat ? 1 : 1.9)); // seen from further away than one person alone
    this.sceneData.forEach((d, i) => { gl.uniform3f(u.uMove, ...camera.move(i)); this.points(this.scenes[i], d.length); });

    // Two soft points per node: a wide halo in its colour and a small white core.
    const size = people.reduce((sum, p) => sum + p.nodes.length, 0) * STRIDE * 2;
    if (!this.nodeData || this.nodeData.length < size) this.nodeData = new Float32Array(size);
    const a = this.nodeData.fill(0), halo = scene.cam.halo || 5.5, parts = [];
    let i = 0;
    for (const { nodes } of people) {
      const from = i;
      for (const n of nodes) {
        if (!n.visible || (scene.cam.dark && n.kind === 'root')) continue;
        const c = RGB[colorOf(n)], dim = active ? (active.has(n) ? 1 : 0.12) : 1;
        for (const core of [false, true]) {
          a.set(n.world, i);
          a.set(core ? [1, 0.95, 0.88, 0.9 * dim, n.radius * 1.5] : [c[0], c[1], c[2], 0.5 * dim * (n.tier === 0 ? 1.5 : 1), n.radius * halo], i + 8);
          i += STRIDE;
        }
      }
      parts.push([from, i - from]);
    }
    gl.uniform1f(u.uGain, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodes);
    gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
    parts.forEach(([from, count], who) => { gl.uniform3f(u.uMove, ...camera.move(who)); this.points(this.nodes, count, from); });
  }
}
