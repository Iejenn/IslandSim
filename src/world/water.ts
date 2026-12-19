// Animated sea plane (vertex waves), riding on the tide. The swell calms down
// near the island, so the water's edge only creeps up and down the beach a
// little instead of sliding metres back and forth.
import { Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene } from 'three';
import { barDist, height, islandR, ISLET_C, ISLET_R } from '../sim/island';
import { patch, U } from './living';
import { texture } from './textures';
import { seaLevel } from '../sim/tide';
import { clamp } from '../sim/util';
import { flowWater } from './graphics';

/** How much of the open-sea swell is left at (x, z): 0.35 on the beach, the full swell ~12 units out. */
export function swellDamp(x: number, z: number) {
  // (the bamboo islet and its sandbar calm the water around them too)
  const out = Math.min(Math.hypot(x, z) - islandR(Math.atan2(z, x)), Math.hypot(x - ISLET_C.x, z - ISLET_C.z) - ISLET_R, barDist(x, z) - 1);
  const k = clamp(out / 12, 0, 1);
  return 0.35 + 0.65 * k * k * (3 - 2 * k);
}
/** The swell's height at (x, z) at time t (add seaLevel() for the water surface). */
export const swell = (x: number, z: number, t: number, damp = swellDamp(x, z)) =>
  damp * (0.07 * Math.sin(x * 0.35 + t * 1.1) + 0.05 * Math.cos(z * 0.4 + t * 0.8));

export function createWater(scene: Scene) {
  const wg = new PlaneGeometry(320, 320, 104, 104); // (v2.3: finer, so the shallow-to-deep colours blend smoothly)
  wg.rotateX(-Math.PI / 2);
  const wBase = wg.attributes.position.array.slice();
  const damp = new Float32Array(wBase.length / 3).map((_, i) => swellDamp(wBase[i * 3], wBase[i * 3 + 2]));
  // v2.3: turquoise over the shallows and the sandbar, deepening to blue further out (by how deep the bottom is)
  const shallow = new Color('#5FD3C4'), mid = new Color('#2FA3B5'), deep = new Color('#1C6A88'), c = new Color(), cols: number[] = [];
  for (let i = 0; i < wBase.length; i += 3) {
    const depth = 0.12 - height(wBase[i], wBase[i + 2]);
    if (depth < 1.2) c.copy(shallow).lerp(mid, Math.max(0, depth) / 1.2); else c.copy(mid).lerp(deep, Math.min(1, (depth - 1.2) / 2.2));
    cols.push(c.r, c.g, c.b, 0.5 + 0.4 * Math.min(1, Math.max(0, depth) / 2.5)); // (and clearer in the shallows, so the sandy bottom and its caustics show through)
  }
  wg.setAttribute('color', new Float32BufferAttribute(cols, 4));
  const water = new Mesh(wg, new MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, transparent: true, opacity: 1, roughness: 0.42, metalness: 0.05, envMapIntensity: 0.35, flatShading: true })); // (v2.3: a little less mirror-like, or the noon sun glares white across the shallows)
  // (cloud shadows drift over the sea too)
  patch(water.material, 'seaClouds', sh => {
    Object.assign(sh.uniforms, { tCloud: { value: texture('clouds') }, cloudOff: U.cloudOff, cloudAmt: U.cloudAmt, wDay: U.wDay });
    sh.vertexShader = 'varying vec2 vSea;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vSea = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'uniform sampler2D tCloud;\nuniform vec2 cloudOff;\nuniform float cloudAmt, wDay;\nvarying vec2 vSea;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= 1.0 - 0.28 * smoothstep(0.5, 0.7, texture2D(tCloud, (vSea + cloudOff) * 0.009).r) * cloudAmt * wDay;');
  });
  water.position.y = 0.12;
  // (v2.3: ripples drifting in towards the shore, bent by turbulence: see graphics.ts)
  const flow = flowWater(water.material, { flow: 'shore', scale: 0.22, strength: 0.32, speed: 0.05 });
  water.receiveShadow = true;
  scene.add(water);

  /** @param t real seconds since start */
  return function animateWater(t: number) {
    water.position.y = seaLevel(); // (the tide)
    flow(t);
    const a = wg.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) a[i + 1] = swell(wBase[i], wBase[i + 2], t, damp[i / 3]);
    wg.attributes.position.needsUpdate = true;
    wg.computeVertexNormals();
  };
}
