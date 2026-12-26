// Shared low-poly materials and a mesh helper used by every world builder.
import { ConeGeometry, CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3, type BufferGeometry, type Material, type MeshStandardMaterialParameters, CanvasTexture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { frondMaterial, surface } from './textures';
import { addWet, addWind } from './living';
export const mat = (c: string, o?: MeshStandardMaterialParameters) =>
  new MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, metalness: 0, ...o });

export const M = {
  trunk: mat('#8B6B4A'), leaf: mat('#4E9A55'), leaf2: mat('#3E8449'), coco: mat('#6B4A2E'), rock: mat('#9AA3A6'), bush: mat('#3E7F46'),
  berry: mat('#D2304A', { roughness: 0.5 }),
  log: mat('#7A5638'), wood: mat('#A07A50'), thatch: mat('#A9B861'), bed: mat('#B39462'),
  spring: mat('#3DB4C6', { roughness: 0.2, transparent: true, opacity: 0.9 }),
  pianoBody: mat('#3B2A22', { roughness: 0.5 }), ivory: mat('#F4F0E6', { roughness: 0.5 }), ebony: mat('#1A1512'),
  cloth: mat('#E2604E', { side: DoubleSide }),
  book1: mat('#2F6FA3'), book2: mat('#D9961C'), book3: mat('#7A3E6B'), rod: mat('#5A4632'),
  // forest leaves get their own materials so the seasons can recolour them (palms stay green)
  forestLeaf: mat('#4E9A55'), forestLeaf2: mat('#3E8449'),
  // recoloured per island by applyLook()
  tarp: mat('#5E8F5A', { side: DoubleSide }), hammock: mat('#B9A26A', { side: DoubleSide }), cushion: mat('#EDE6D6'),
  blanket: mat('#B5523B'), blanketStripe: mat('#E8D7B5'),
};
// v2.3: their surfaces (procedural detail patterns and bump, see textures.ts), and the palms' own
// alpha-masked fronds (separate from M.leaf, which other things use as a plain green)
surface(M.trunk, 'bark'); surface(M.coco, 'bark', 1, 0.3);
for (const m of [M.log, M.wood, M.rod]) surface(m, 'wood');
surface(M.rock, 'rock', 1, 1.0);
surface(M.thatch, 'thatch');
for (const m of [M.tarp, M.hammock, M.cloth, M.bed, M.cushion, M.blanket, M.blanketStripe]) surface(m, 'cloth', 2, 0.3);
export const FROND = [frondMaterial(mat('#4E9A55')), frondMaterial(mat('#3E8449'))];
// v2.3 living world (see living.ts): leaves bend with the wind, and wood, straw, stone and cloth get wet in the rain
addWind(M.forestLeaf, 0.8); addWind(M.forestLeaf2, 0.8); addWind(M.bush, 2.2); addWind(M.leaf, 1.2); addWind(M.leaf2, 1.2);
for (const f of FROND) addWind(f, 0.6);
for (const m of [M.wood, M.log, M.trunk, M.thatch, M.rock, M.tarp, M.coco]) addWet(m);

// Materials whose colour differs per island (see S.look): the shelter's tarp,
// bedding, hammock cloth, cushions, blanket, roofs and the wood she works.
const PALETTE = {
  tarp: ['#5E8F5A', '#3F79A8', '#D9822B', '#B8483A', '#D8B23C', '#2F8C8A', '#C9B98F', '#8A5BA8'],
  bedding: ['#B39462', '#7FA6C9', '#C97F7F', '#8FB98A', '#D8C38A', '#A68CC0'],
  hammock: ['#B9A26A', '#E2604E', '#4F8FBF', '#E8C547', '#6BAF7A', '#F2EEE2'],
  cushion: ['#EDE6D6', '#C9DCEB', '#E8C9C9', '#D6E3C8', '#E9DDB8', '#D8CBE6'],
  blanket: [['#B5523B', '#E8D7B5'], ['#3F6E9E', '#F1E7CF'], ['#5B8C4E', '#F0E2B0'], ['#7A4E86', '#EBD9A6'], ['#D08A2E', '#5A3A28']],
  roof: ['#A9B861', '#C9A95A', '#9C8A5A', '#B8C27A', '#8E9E58'],
  wood: [['#A07A50', '#7A5638'], ['#B38B5E', '#8A6440'], ['#8E6844', '#6A4A30'], ['#A8784E', '#7D4F33']], // planks, logs
};
const choose = <T>(list: T[], v: number) => list[Math.min(list.length - 1, Math.floor((v || 0) * list.length))];
/** Recolour the per-island materials from her island's look (0…1 per key). */
export function applyLook(look: Record<string, number>) {
  const m = M;
  m.tarp.color.set(choose(PALETTE.tarp, look.tarp));
  m.bed.color.set(choose(PALETTE.bedding, look.bedding));
  m.hammock.color.set(choose(PALETTE.hammock, look.hammock));
  m.cushion.color.set(choose(PALETTE.cushion, look.cushion));
  const [b, stripe] = choose(PALETTE.blanket, look.blanket);
  m.blanket.color.set(b);
  m.blanketStripe.color.set(stripe);
  m.thatch.color.set(choose(PALETTE.roof, look.roof));
  const [plank, log] = choose(PALETTE.wood, look.wood);
  m.wood.color.set(plank);
  m.log.color.set(log);
}

export const flameMat = new MeshBasicMaterial({ color: '#FF9F3A' });
export const flameMat2 = new MeshBasicMaterial({ color: '#FFE07A' });

let dot: CanvasTexture | null = null;
/** A soft round dot (shared), so stars, fireflies, spray and glow-worms aren't little squares. */
export function softDot() {
  if (dot) return dot;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!, grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.6)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
  return (dot = new CanvasTexture(c));
}

/* ---------- v2.4: a little less blocky ---------- */
// Every model in the world is built through mesh(), so this is where boxes get softly chamfered
// edges and round things (posts, logs, domes, barrels) get more sides. A shape that was already
// moved or bent before it got here is left alone (rebuilding it from its sizes would undo that),
// as are tiny things nobody would see the difference on.
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3();
function smoother(geo: BufferGeometry): BufferGeometry {
  const p = (geo as unknown as { parameters?: Record<string, number> }).parameters;
  if (!p) return geo;
  let out: BufferGeometry | null = null;
  if (geo.type === 'BoxGeometry') {
    const m = Math.min(p.width, p.height, p.depth);
    if (m >= 0.035 && Math.max(p.width, p.height, p.depth) >= 0.15) out = new RoundedBoxGeometry(p.width, p.height, p.depth, 1, Math.min(0.05, m * 0.22));
  } else if (geo.type === 'CylinderGeometry') {
    if (p.radialSegments < 12 && Math.max(p.radiusTop, p.radiusBottom) > 0.045) out = new CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, Math.min(16, Math.max(10, p.radialSegments * 2)), p.heightSegments, !!p.openEnded, p.thetaStart, p.thetaLength);
  } else if (geo.type === 'SphereGeometry') {
    if (p.widthSegments < 12 && p.radius > 0.1) out = new SphereGeometry(p.radius, Math.min(18, Math.round(p.widthSegments * 1.7)), Math.min(12, Math.round(p.heightSegments * 1.6)), p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
  } else if (geo.type === 'ConeGeometry') {
    // (four-sided cones are pyramid roofs on purpose; rounder ones get smoother)
    if (p.radialSegments >= 5 && p.radialSegments < 12 && p.radius > 0.1) out = new ConeGeometry(p.radius, p.height, Math.min(16, p.radialSegments * 2), p.heightSegments, !!p.openEnded, p.thetaStart, p.thetaLength);
  }
  if (!out) return geo;
  // only if it sits exactly where the original did (it wasn't translated, rotated or scaled first)
  geo.computeBoundingBox(); out.computeBoundingBox();
  const a = geo.boundingBox!, b = out.boundingBox!, ca = a.getCenter(v1), cb = b.getCenter(v2), sa = a.getSize(v3), sb = b.getSize(v4);
  const same = ca.distanceTo(cb) < 0.02 && [0, 1, 2].every(i => Math.abs(sa.getComponent(i) - sb.getComponent(i)) <= 0.16 * Math.max(sa.getComponent(i), 0.05));
  if (!same) { out.dispose(); return geo; }
  geo.dispose();
  return out;
}

export function mesh(geo: BufferGeometry, m: Material, x = 0, y = 0, z = 0, cast = true) {
  const o = new Mesh(smoother(geo), m);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}
