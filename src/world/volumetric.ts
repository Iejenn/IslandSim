// v2.3: light you can see. True volumetric lighting (marching light through
// fog for every pixel) is far too heavy for a phone, so it's done the way many
// games do it: soft additive "light volumes".
//  - Sun shafts: long, soft beams slanting down through the trees along the
//    sun's direction, strongest in the low morning and evening sun, gone in
//    cloud and at night.
//  - Glows: a soft halo of firelight around the campfire (and the furnace),
//    filling the air around it at night.
import {
  AdditiveBlending, CanvasTexture, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Sprite, SpriteMaterial, Vector3,
  type Camera, type Scene,
} from 'three';
import { FIRE, FOREST, FOREST_START, FURNACE_P, MEADOW_TREES } from '../sim/island';
import type { SimState } from '../sim/state';
import { skyNow } from './sky';

function beamTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 128;
  const g = c.getContext('2d')!;
  // soft across, and fading out at both ends
  for (let y = 0; y < 128; y++) {
    const along = Math.sin((y / 127) * Math.PI);
    const grad = g.createLinearGradient(0, 0, 32, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.5, `rgba(255,255,255,${0.9 * along})`); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, y, 32, 1);
  }
  return new CanvasTexture(c);
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.8)'); grad.addColorStop(0.35, 'rgba(255,255,255,0.3)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export function createVolumetrics(scene: Scene) {
  const beamTex = beamTexture();
  // beams over a few trees at the forest's edge and on the meadow (where she, and the camera, usually are)
  const spots = [...FOREST.slice(FOREST_START, FOREST_START + 6).map(t => t.pos), ...FOREST.slice(4, 40).filter((_, i) => i % 6 === 0).map(t => t.pos), ...MEADOW_TREES.slice(0, 3)];
  const beams = spots.map((p, i) => {
    const m = new Mesh(new PlaneGeometry(1.6 + (i % 3) * 0.5, 16), new MeshBasicMaterial({ map: beamTex, color: '#FFE2B0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
    m.userData.base = p; m.userData.k = 0.7 + (i % 4) * 0.12;
    scene.add(m);
    return m;
  });
  const glowTex = glowTexture();
  const glow = (color: string) => { const s = new Sprite(new SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })); scene.add(s); return s; };
  const fireGlow = glow('#FF9A4A'), furnaceGlow = glow('#FF7A3A');
  fireGlow.position.set(FIRE.x, FIRE.y + 0.8, FIRE.z);
  furnaceGlow.position.set(FURNACE_P.x, FURNACE_P.y + 1.0, FURNACE_P.z);
  const axis = new Vector3(), side = new Vector3(), face = new Vector3(), basis = new Matrix4();

  return function updateVolumetrics(S: SimState, camera: Camera, t: number) {
    // sun shafts: a low sun (elevation ~0.05–0.5) in a clear sky
    const e = skyNow.sunUp, low = Math.max(0, Math.min(1, (e - 0.03) / 0.1)) * Math.max(0, Math.min(1, (0.55 - e) / 0.25));
    const strength = 0.42 * low * (1 - skyNow.gloom);
    if (skyNow.sun) axis.copy(skyNow.sun.position).normalize();
    for (const b of beams) {
      b.visible = strength > 0.005;
      if (!b.visible) continue;
      const p = b.userData.base as Vector3;
      // the beam runs along the sun's direction, from high in the air down to the ground by the tree, turned to face the camera
      b.position.set(p.x + axis.x * 7, p.y + axis.y * 7 + 1.2, p.z + axis.z * 7);
      face.copy(camera.position).sub(b.position); face.addScaledVector(axis, -face.dot(axis)).normalize();
      side.crossVectors(axis, face).normalize();
      basis.makeBasis(side, axis, face); b.quaternion.setFromRotationMatrix(basis);
      (b.material as MeshBasicMaterial).opacity = strength * (b.userData.k as number) * (0.85 + 0.15 * Math.sin(t * 0.3 + p.x));
    }
    // firelight in the air: much stronger in the dark
    const dark = 1 - skyNow.day, fire = Math.min(1, S.fire / 50);
    fireGlow.visible = S.fire > 0;
    fireGlow.scale.setScalar(3.2 + 0.4 * fire + 0.15 * Math.sin(t * 9) * Math.sin(t * 5.3));
    fireGlow.material.opacity = (0.12 + 0.5 * dark) * (0.5 + 0.5 * fire);
    furnaceGlow.visible = !!S.projects.furnace?.done;
    furnaceGlow.scale.setScalar(2.4 + 0.2 * Math.sin(t * 7));
    furnaceGlow.material.opacity = 0.1 + 0.45 * dark;
  };
}
