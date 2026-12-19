// Island terrain mesh, shaped by the same height() the sim uses for walking.
import { Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene } from 'three';
import { barT, BOULDERS, FOREST, FOREST_START, grassT, height, isletT, tAt } from '../sim/island';
import { smooth } from '../sim/util';
import { surface } from './textures';

export function createTerrain(scene: Scene) {
  const SEG = 340; // (v2.2: finer than the old 300, so the coast and the grass edge aren't stair-stepped)
  const g = new PlaneGeometry(200, 200, SEG, SEG); // big enough for the island (lobes included) plus its shallow shelf
  g.rotateX(-Math.PI / 2);
  const pa = g.attributes.position, cols: number[] = [];
  const g1 = new Color('#62A65A'), g2 = new Color('#4B8D4D'), sand = new Color('#EAD7A4'), wet = new Color('#C8AD78'), deep = new Color('#2C7E86');
  const c = new Color(), gc = new Color();
  // darker forest floor around the forest, grey stony ground around the boulders
  const forestFloor = new Color('#3E7343'), stony = new Color('#9C9B8C');
  const near = (x: number, z: number, pts: { pos: { x: number; z: number } }[], r: number) =>
    pts.reduce((m, p) => Math.max(m, 1 - Math.hypot(p.pos.x - x, p.pos.z - z) / r), 0);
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
    if (t0 < 0.97) c.lerp(cliff, 0.85 * smooth((0.9 - nrm.getY(i)) / 0.18));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  // (v2.3: a soft tiling detail pattern and bump under the vertex colours: grass and sand get some grit)
  const terrain = new Mesh(g, surface(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }), 'ground', 64, 0.35));
  terrain.receiveShadow = true;
  scene.add(terrain);
  // (the material's colour tints the whole island per season, see world/seasons.ts;
  // the geometry's vertex colours get trodden paths painted in, see world/paths.ts)
  return { material: terrain.material, geometry: g, baseColors: Float32Array.from(cols), size: 200, segments: SEG };
}
