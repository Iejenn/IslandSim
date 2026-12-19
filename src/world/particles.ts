// v2.3: a small particle system, for the places where things really do fly
// about: embers rising from the campfire, mist drifting off the bottom of the
// waterfall, and sparks from the furnace once it's built. Each effect is one
// pooled Points object (one draw call); particles fade by darkening, since
// they're drawn additively (black adds nothing).
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, PointsMaterial, type Scene } from 'three';
import { FIRE, FURNACE_P, height, WATERFALL } from '../sim/island';
import { seaLevel } from '../sim/tide';
import type { SimState } from '../sim/state';
import { softDot } from './materials';

interface Effect { color: Color; size: number; life: [number, number]; gravity: number; drag: number; wobble: number }

function emitter(scene: Scene, max: number, fx: Effect) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), vel = new Float32Array(max * 3), age = new Float32Array(max).fill(1), life = new Float32Array(max).fill(1);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  const pts = new Points(g, new PointsMaterial({ size: fx.size, map: softDot(), vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  let next = 0;
  return {
    /** Start one particle at (x, y, z) moving at (vx, vy, vz). */
    spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
      const i = next; next = (next + 1) % max;
      pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3);
      age[i] = 0; life[i] = fx.life[0] + Math.random() * (fx.life[1] - fx.life[0]);
    },
    /** @param dt seconds on the game's clock  @param bright 0…1 (dimmer by daylight, for glowing things) */
    update(dt: number, t: number, bright = 1) {
      for (let i = 0; i < max; i++) {
        if (age[i] >= life[i]) { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
        age[i] += dt;
        const k = age[i] / life[i], f = Math.max(0, 1 - k) * Math.min(1, k * 6) * bright; // (fade in quickly, out slowly)
        vel[i * 3 + 1] += fx.gravity * dt;
        for (let a = 0; a < 3; a++) vel[i * 3 + a] *= 1 - fx.drag * dt;
        pos[i * 3] += (vel[i * 3] + fx.wobble * Math.sin(t * 3 + i)) * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += (vel[i * 3 + 2] + fx.wobble * Math.cos(t * 2.6 + i * 1.7)) * dt;
        col[i * 3] = fx.color.r * f; col[i * 3 + 1] = fx.color.g * f; col[i * 3 + 2] = fx.color.b * f;
      }
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    },
  };
}

export function createParticles(scene: Scene) {
  const embers = emitter(scene, 60, { color: new Color('#FF9A3C'), size: 0.09, life: [0.9, 2.2], gravity: 0.25, drag: 0.6, wobble: 0.25 });
  const mist = emitter(scene, 50, { color: new Color('#3A4244'), size: 0.5, life: [1.8, 3.2], gravity: 0.05, drag: 0.8, wobble: 0.15 });
  const sparks = emitter(scene, 30, { color: new Color('#FFC86A'), size: 0.07, life: [0.4, 0.9], gravity: -2.5, drag: 0.4, wobble: 0 });
  const splash = emitter(scene, 160, { color: new Color('#9FB2BC'), size: 0.11, life: [0.18, 0.32], gravity: -9, drag: 0, wobble: 0 });
  let eT = 0, mT = 0, sT = 0, rT = 0;
  const B = WATERFALL.bottom;
  /** @param dt seconds on the game's clock (0 when paused)  @param light 0…1 daylight */
  return function updateParticles(S: SimState, dt: number, t: number, light: number, rain: number, look: { x: number; z: number }) {
    // embers: more from a big fire, fewer in the rain
    if (S.fire > 0) for (eT -= dt * (3 + S.fire / 12) * (1 - 0.7 * rain); eT < 0; eT += 1) embers.spawn(FIRE.x + (Math.random() - 0.5) * 0.4, FIRE.y + 0.45, FIRE.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3);
    embers.update(dt, t, 0.55 + 0.45 * (1 - light));
    // mist where the waterfall lands, drifting outwards over the pond
    for (mT -= dt * 9; mT < 0; mT += 1) { const a = Math.random() * 6.28; mist.spawn(B.x + Math.cos(a) * 0.3, B.y + 0.1, B.z + Math.sin(a) * 0.3, Math.cos(a) * 0.35, 0.15 + Math.random() * 0.15, Math.sin(a) * 0.35); }
    mist.update(dt, t, 0.25 + 0.75 * light);
    // sparks from the furnace's mouth
    if (S.projects.furnace?.done) for (sT -= dt * 4; sT < 0; sT += 1) sparks.spawn(FURNACE_P.x + (Math.random() - 0.5) * 0.3, FURNACE_P.y + 1.2, FURNACE_P.z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.8, 1.2 + Math.random(), (Math.random() - 0.5) * 0.8);
    sparks.update(dt, t, 1);
    // rain splashes: little bursts all around where the camera's looking, on the ground and on the water
    if (rain > 0.15) for (rT -= dt * 90 * rain; rT < 0; rT += 1) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 14, x = look.x + Math.cos(a) * r, z = look.z + Math.sin(a) * r;
      splash.spawn(x, Math.max(height(x, z), seaLevel()) + 0.02, z, (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6);
    }
    splash.update(dt, t, 0.35 + 0.65 * light);
  };
}
