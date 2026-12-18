// Prints Library: draws thumbnails of a model (and of each plate) from the small mesh the worker made,
// and the 3D view in the details panel.
import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/OrbitControls.js';

const VIEW_DIR = new THREE.Vector3(0.55, -1, 0.72).normalize();   // front-right, from above (as slicers show it)
const toLin = (v) => Math.pow(v / 255, 2.2);

function geometry(mesh, plate) {
  const n = mesh.pos.length / 9;
  let count = n;
  if (plate != null) { count = 0; for (let t = 0; t < n; t++) if (mesh.plate[t] === plate) count++; }
  const pos = new Float32Array(count * 9), col = new Float32Array(count * 9);
  let j = 0;
  for (let t = 0; t < n; t++) {
    if (plate != null && mesh.plate[t] !== plate) continue;
    pos.set(mesh.pos.subarray(t * 9, t * 9 + 9), j * 9);
    const r = toLin(mesh.col[t * 3]), g = toLin(mesh.col[t * 3 + 1]), b = toLin(mesh.col[t * 3 + 2]);
    for (let k = 0; k < 3; k++) { col[j * 9 + k * 3] = r; col[j * 9 + k * 3 + 1] = g; col[j * 9 + k * 3 + 2] = b; }
    j++;
  }
  if (plate != null) {   // a plate on its own: centre it
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < pos.length; i += 3) { if (pos[i] < minX) minX = pos[i]; if (pos[i] > maxX) maxX = pos[i]; }
    const dx = -(minX + maxX) / 2;
    for (let i = 0; i < pos.length; i += 3) pos[i] += dx;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

function lights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a5560, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(0.6, -1, 1.4); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.55); fill.position.set(-1, 0.4, 0.6); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.45); rim.position.set(-0.3, 1, -0.2); scene.add(rim);
}
const material = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });

function aim(camera, g, margin = 1.06) {
  const s = g.boundingSphere, b = g.boundingBox;
  const c = new THREE.Vector3(); b.getCenter(c);
  camera.up.set(0, 0, 1);
  camera.position.copy(c).add(VIEW_DIR);
  camera.lookAt(c);
  camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const tanV = Math.tan(camera.fov * Math.PI / 360), tanH = tanV * camera.aspect;
  // the distance at which every corner of the box is inside the picture
  let dist = 0;
  const p = new THREE.Vector3();
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    p.set(x, y, z).sub(c);
    const toward = p.dot(VIEW_DIR);
    dist = Math.max(dist, toward + Math.abs(p.dot(right)) * margin / tanH, toward + Math.abs(p.dot(up)) * margin / tanV);
  }
  dist = Math.max(dist, s.radius * 0.6, 1e-4);
  camera.position.copy(c).addScaledVector(VIEW_DIR, dist);
  camera.near = Math.max(dist * 1e-3, dist - s.radius * 2); camera.far = dist + s.radius * 4;
  camera.lookAt(c);
  camera.updateProjectionMatrix();
  return { c, dist };
}

let R = null;
function offscreen(size) {
  if (!R) {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    lights(scene);
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 10000);
    R = { renderer, scene, camera, size: 0 };
  }
  if (R.size !== size) { R.renderer.setSize(size, size, false); R.size = size; }
  return R;
}

// -> data URL (webp)
export function snapshot(mesh, { plate = null, size = 384 } = {}) {
  const { renderer, scene, camera } = offscreen(size);
  const g = geometry(mesh, plate);
  if (!g.attributes.position.count) { g.dispose(); return null; }
  const obj = new THREE.Mesh(g, material());
  scene.add(obj);
  camera.aspect = 1;
  aim(camera, g);
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/webp', 0.88);
  scene.remove(obj); g.dispose(); obj.material.dispose();
  return url;
}

// The details panel's 3D view: drag to turn, wheel to zoom.
export class View3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    lights(this.scene);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 10000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => this.draw());
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
    this.loop = () => { if (this.dead) return; this.controls.update(); this.raf = requestAnimationFrame(this.loop); };
    this.loop();
  }
  show(mesh) {
    if (this.obj) { this.scene.remove(this.obj); this.obj.geometry.dispose(); }
    if (this.grid) this.scene.remove(this.grid);
    const g = geometry(mesh, null);
    this.obj = new THREE.Mesh(g, material());
    this.scene.add(this.obj);
    const b = g.boundingBox, w = Math.max(b.max.x - b.min.x, b.max.y - b.min.y) * 1.4;
    this.grid = new THREE.GridHelper(w, 12, 0x7a8894, 0x7a8894);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z - 0.01);
    this.grid.material.transparent = true; this.grid.material.opacity = 0.25;
    this.scene.add(this.grid);
    this.resize();
    const { c } = aim(this.camera, g, 1.15);
    this.controls.target.copy(c);
    const d = this.camera.position.distanceTo(c);
    this.camera.near = d * 0.005; this.camera.far = d * 20; this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.draw();
  }
  draw() { if (!this.dead) this.renderer.render(this.scene, this.camera); }
  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.controls.dispose();
    if (this.obj) this.obj.geometry.dispose();
    this.renderer.dispose();
  }
}
