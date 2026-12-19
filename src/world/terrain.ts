// Island terrain mesh, shaped by the same height() the sim uses for walking.
import { Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene } from 'three';
import { barT, BOULDERS, BUSHES, FOREST, FOREST_START, grassT, height, isletT, MEADOW_TREES, tAt } from '../sim/island';
import { smooth } from '../sim/util';
import { surface, texture } from './textures';
import { U } from './living';

export function createTerrain(scene: Scene) {
  const SEG = 340; // (v2.2: finer than the old 300, so the coast and the grass edge aren't stair-stepped)
  const g = new PlaneGeometry(200, 200, SEG, SEG); // big enough for the island (lobes included) plus its shallow shelf
  g.rotateX(-Math.PI / 2);
  const pa = g.attributes.position, cols: number[] = [], splat: number[] = [];
  const g1 = new Color('#62A65A'), g2 = new Color('#4B8D4D'), sand = new Color('#EAD7A4'), wet = new Color('#C8AD78'), deep = new Color('#2C7E86');
  const c = new Color(), gc = new Color();
  // darker forest floor around the forest, grey stony ground around the boulders
  const forestFloor = new Color('#3E7343'), stony = new Color('#9C9B8C');
  const near = (x: number, z: number, pts: { pos: { x: number; z: number } }[], r: number) =>
    pts.reduce((m, p) => Math.max(m, 1 - Math.hypot(p.pos.x - x, p.pos.z - z) / r), 0);
  const meadow = MEADOW_TREES.map(pos => ({ pos }));
  // heights first, so the slope at each vertex is known when colouring it
  for (let i = 0; i < pa.count; i++) pa.setY(i, height(pa.getX(i), pa.getZ(i)));
  g.computeVertexNormals();
  const nrm = g.attributes.normal, cliff = new Color('#8C8676');
  for (let i = 0; i < pa.count; i++) {
    // (the bamboo islet and its sandbar are coloured like a little island of their own)
    const x = pa.getX(i), z = pa.getZ(i), t0 = Math.min(tAt(x, z), isletT(x, z), barT(x, z));
    // colour by a "t" pulled inwards on the forest and north headlands, so the forest, the meadow and the hill stand on grass, not sand
    const t = t0 < 0.97 ? grassT(x, z) : t0;
    // grass → sand → wet sand → deep water, by distance from the centre
    gc.copy(g1).lerp(g2, 0.5 + 0.5 * Math.sin(x * 0.7 + z * 0.5));
    if (t < 0.97) gc.lerp(forestFloor, 0.75 * smooth(near(x, z, FOREST.slice(0, FOREST_START), 2.6)));
    if (t < 0.6) c.copy(gc);
    else if (t < 0.68) c.copy(gc).lerp(sand, smooth((t - 0.6) / 0.08));
    else if (t < 0.97) c.copy(sand);
    else if (t < 1.1) c.copy(sand).lerp(wet, smooth((t - 0.97) / 0.13));
    else c.copy(wet).lerp(deep, smooth((t - 1.1) / 0.45));
    if (t < 0.97) c.lerp(stony, 0.8 * smooth(near(x, z, BOULDERS, 2.4)));
    // steep ground (the hill's bank by the waterfall, the ridge) shows bare rock
    const steep = t0 < 0.97 ? smooth((0.9 - nrm.getY(i)) / 0.18) : 0;
    if (t0 < 0.97) c.lerp(cliff, 0.85 * steep);
    // v2.3 ambient occlusion, baked in once: the ground is darker right under trees, boulders and bushes,
    // where little sky light reaches it (contact shadows that never move with the sun)
    const occ = t0 < 1.0 ? Math.max(0.42 * smooth(near(x, z, FOREST, 1.7)), 0.4 * smooth(near(x, z, meadow, 2.4)), 0.38 * smooth(near(x, z, BOULDERS, 1.35)), 0.3 * smooth(near(x, z, BUSHES, 1.0))) : 0;
    c.multiplyScalar(1 - occ);
    cols.push(c.r, c.g, c.b);
    // v2.3 texture splatting: how much of each ground texture shows here (grass, sand, rock)
    const rock = Math.max(steep, t < 0.97 ? 0.8 * smooth(near(x, z, BOULDERS, 2.4)) : 0);
    const sandy = t < 0.6 ? 0 : t < 0.68 ? smooth((t - 0.6) / 0.08) : 1;
    splat.push((1 - sandy) * (1 - rock), sandy * (1 - rock), rock);
  }
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  g.setAttribute('splat', new Float32BufferAttribute(splat, 3));
  // (v2.3: a soft bump all over, and texture splatting: grass, sand and rock patterns blended by the
  // weights above, laid out in world space so they never stretch)
  const mat = surface(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }), 'ground', 64, 0.35);
  mat.map = null;
  const layers = { tGrass: { value: texture('grass') }, tSand: { value: texture('sand') }, tRock: { value: texture('rock') }, tCloud: { value: texture('clouds') }, tCaustic: { value: texture('turbulence') } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, layers, U);
    sh.vertexShader = 'attribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec2 vGround;\nvarying float vHeight;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSplat = splat; vGround = (modelMatrix * vec4(position, 1.0)).xz; vHeight = position.y;');
    sh.fragmentShader = 'uniform sampler2D tGrass, tSand, tRock, tCloud, tCaustic;\nuniform float wTime, wWet, cloudAmt, wDay, seaY;\nuniform vec2 cloudOff;\nvarying vec3 vSplat;\nvarying vec2 vGround;\nvarying float vHeight;\nfloat wPud = 0.0;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 w = vSplat / max(0.001, vSplat.x + vSplat.y + vSplat.z);
    float d = texture2D(tGrass, vGround * 0.33).r * w.x + texture2D(tSand, vGround * 0.25).r * w.y + texture2D(tRock, vGround * 0.3).r * w.z;
    diffuseColor.rgb *= d / 0.7; // (the patterns average ~0.7 once decoded from sRGB, so this keeps the island's brightness)
    // v2.3 living world (see living.ts)
    // cloud shadows drifting over the island
    float cs = smoothstep(0.5, 0.7, texture2D(tCloud, (vGround + cloudOff) * 0.009).r) * cloudAmt;
    diffuseColor.rgb *= 1.0 - 0.3 * cs * wDay;
    // wet after rain: the ground darkens, and puddles gather in patches on dry land
    wPud = smoothstep(0.56, 0.62, texture2D(tCloud, vGround * 0.06).r) * wWet * step(seaY + 0.25, vHeight) * (1.0 - w.z);
    diffuseColor.rgb *= 1.0 - 0.22 * wWet - 0.3 * wPud;
    // caustics: rippling light on the sandy bottom in the shallows, in the sun
    float under = smoothstep(seaY + 0.02, seaY - 0.12, vHeight) * smoothstep(seaY - 2.4, seaY - 0.6, vHeight);
    vec2 cu = vGround * 0.24;
    float c1 = texture2D(tCaustic, cu + vec2(wTime * 0.03, wTime * 0.021)).r, c2 = texture2D(tCaustic, cu * 1.31 - vec2(wTime * 0.024, -wTime * 0.017)).r;
    float caus = pow(1.0 - abs(c1 - c2), 7.0);
    diffuseColor.rgb += vec3(0.5, 0.78, 0.72) * caus * under * 0.4 * wDay;
  }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.55, wWet * 0.6); roughnessFactor = mix(roughnessFactor, 0.06, wPud); // (wet ground, and mirror-smooth puddles)');
  };
  const terrain = new Mesh(g, mat);
  terrain.receiveShadow = true;
  scene.add(terrain);
  // (the material's colour tints the whole island per season, see world/seasons.ts;
  // the geometry's vertex colours get trodden paths painted in, see world/paths.ts)
  return { material: terrain.material, geometry: g, baseColors: Float32Array.from(cols), size: 200, segments: SEG };
}
