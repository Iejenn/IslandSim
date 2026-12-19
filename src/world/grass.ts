// v2.3: grass tufts. Little alpha-masked bunches of blades (two crossed
// cards each) scattered over the grass, but only around where the camera is
// looking, and only when it's close enough to see them: they move with the
// view, re-scattering when it has moved on. They sway in the wind, take on the
// season's tint, and keep off her trodden paths and the things she's built.
import { CanvasTexture, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Camera, type Color, type Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clearOf, grassT, height, tAt } from '../sim/island';
import { cellKey } from '../sim/paths';
import type { SimState } from '../sim/state';
import { addWet, addWind } from './living';

const N = 1400, R = 20; // how many tufts, and how far round the view they reach

function bladeTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    // a tapering, slightly curved blade, darker at its root
    const x = 6 + i * 6.5 + (i % 2) * 2, top = 6 + ((i * 7) % 18), lean = ((i * 5) % 7) - 3;
    const grad = g.createLinearGradient(0, 64, 0, top); grad.addColorStop(0, '#C4C4C4'); grad.addColorStop(1, '#FFFFFF');
    g.fillStyle = grad; g.beginPath(); g.moveTo(x - 2.4, 64); g.quadraticCurveTo(x + lean * 0.5, 36, x + lean, top); g.quadraticCurveTo(x + lean * 0.5 + 1, 36, x + 2.4, 64); g.fill();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

export function createGrass(scene: Scene, groundTint: Color) {
  const card = (yaw: number) => new PlaneGeometry(0.55, 0.42).translate(0, 0.21, 0).rotateY(yaw);
  const geo = mergeGeometries([card(0), card(Math.PI / 2)]);
  const base = '#8CCB6E'; // (lighter than the ground: the upright blades catch less sun, so they'd read darker)
  const mat = new MeshStandardMaterial({ color: base, map: bladeTexture(), alphaTest: 0.45, side: DoubleSide, roughness: 1 });
  addWind(mat, 6); addWet(mat, 0.2);
  const tufts = new InstancedMesh(geo, mat, N);
  tufts.receiveShadow = true; tufts.castShadow = false; tufts.frustumCulled = false;
  scene.add(tufts);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), sc = new Vector3(), ZERO = new Matrix4().makeScale(0, 0, 0);
  let cx = 1e9, cz = 1e9, seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 8) & 0xffff) / 0xffff; };

  /** Scatter the tufts round (x, z): on grass, off her paths and away from everything that stands there. */
  function scatter(x0: number, z0: number, S: SimState) {
    cx = x0; cz = z0; seed = 7;
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      const ok = tAt(x, z) < 0.95 && grassT(x, z) < 0.56 && Math.hypot(x, z) > 2.2 && clearOf({ x, y: 0, z }, 0.75) && (S.wear[cellKey(x, z)] ?? 0) < 0.25;
      if (!ok) { tufts.setMatrixAt(i, ZERO); continue; }
      tufts.setMatrixAt(i, m.compose(p.set(x, height(x, z) - 0.02, z), q.setFromAxisAngle(up, rnd() * 6.3), sc.setScalar(0.7 + rnd() * 0.7)));
    }
    tufts.instanceMatrix.needsUpdate = true;
  }
  const target = new Vector3();
  /** @param look where the camera is looking */
  return function updateGrass(S: SimState, camera: Camera, look: Vector3) {
    // only close up: from far away they're too small to see, so don't draw them at all
    tufts.visible = camera.position.distanceTo(look) < 42;
    if (!tufts.visible) return;
    target.copy(look);
    if (Math.hypot(target.x - cx, target.z - cz) > 7) scatter(Math.round(target.x), Math.round(target.z), S);
    mat.color.set(base).multiply(groundTint); // (the season's tint, like the ground's)
  };
}
