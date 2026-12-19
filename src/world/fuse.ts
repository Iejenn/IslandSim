// v2.2: fewer things to draw. A palm used to be 11 separate meshes and a
// clump of bamboo about 60; every one is a draw call (two, with shadows), and
// on a phone that's what makes the frame rate stutter. fuse() bakes all the
// meshes under a group into one (or one per material), keeping the look.
import { BufferAttribute, Matrix4, Mesh, MeshStandardMaterial, type BufferGeometry, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { height } from '../sim/island';

// shared materials for everything baked with its colours in the vertices: one per surface
// texture (v2.3: wood, bark, rock… and the alpha-masked palm fronds), so the patterns survive
const bakedMats = new Map<string, MeshStandardMaterial>();
function bakedFor(mt: MeshStandardMaterial) {
  const key = `${mt.map?.uuid ?? ''}|${mt.bumpMap?.uuid ?? ''}|${mt.bumpScale}|${mt.alphaTest}|${mt.side}`;
  let b = bakedMats.get(key);
  if (!b) {
    b = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, map: mt.map, bumpMap: mt.bumpMap, bumpScale: mt.bumpScale, alphaTest: mt.alphaTest, side: mt.side });
    // (the merged copy keeps the original's shader patches: wind, wetness)
    b.onBeforeCompile = mt.onBeforeCompile; b.customProgramCacheKey = mt.customProgramCacheKey;
    bakedMats.set(key, b);
  }
  return b;
}

/**
 * Merge every mesh under `root` into as few meshes as possible (in place).
 * @param bake true: one mesh, each part's colour baked into its vertices (for things whose
 *   materials never change colour); false: one mesh per material (for leaves the seasons recolour).
 */
export function fuse(root: Object3D, bake = true) {
  root.updateMatrixWorld(true);
  const inv = new Matrix4().copy(root.matrixWorld).invert(), m = new Matrix4();
  const groups = new Map<Material, { geos: BufferGeometry[]; cast: boolean }>();
  const meshes: Mesh[] = [];
  root.traverse(o => {
    const me = o as Mesh, mt = me.material as MeshStandardMaterial;
    // (only opaque standard materials, textured or not; glows, water and the like stay as they are)
    if (!me.isMesh || Array.isArray(me.material) || !mt.isMeshStandardMaterial || mt.transparent || !mt.flatShading) return;
    meshes.push(me);
  });
  if (meshes.length < 2) return root;
  for (const me of meshes) {
    const mt = me.material as MeshStandardMaterial;
    const g = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry.clone();
    g.applyMatrix4(m.multiplyMatrices(inv, me.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); // (all merged parts need the same attributes)
    if (bake) {
      // (v2.3 ambient occlusion, baked in: each part darkens towards the ground it stands on, where less sky reaches it)
      const n = g.attributes.position.count, col = new Float32Array(n * 3), wp = g.attributes.position;
      for (let i = 0; i < n; i++) {
        tmp.set(wp.getX(i), wp.getY(i), wp.getZ(i)).applyMatrix4(root.matrixWorld);
        const up = tmp.y - height(tmp.x, tmp.z), ao = 0.62 + 0.38 * Math.min(1, Math.max(0, up / 0.7));
        col[i * 3] = mt.color.r * ao; col[i * 3 + 1] = mt.color.g * ao; col[i * 3 + 2] = mt.color.b * ao;
      }
      g.setAttribute('color', new BufferAttribute(col, 3));
    }
    const key = bake ? bakedFor(mt) : mt, e = groups.get(key) ?? { geos: [], cast: false };
    e.geos.push(g); e.cast ||= me.castShadow;
    groups.set(key, e);
    me.removeFromParent();
    me.geometry.dispose();
  }
  for (const [mt, { geos, cast }] of groups) {
    const out = new Mesh(mergeGeometries(geos), mt);
    out.castShadow = cast; out.receiveShadow = true;
    root.add(out);
    for (const g of geos) g.dispose();
  }
  return root;
}

/** Tiny things don't need a shadow of their own (nobody can see a berry's): saves a draw call each. */
export function trimShadows(scene: Object3D, minSize = 0.16) {
  scene.traverse(o => {
    const me = o as Mesh;
    if (!me.isMesh || !me.castShadow || (me as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    if (!me.geometry.boundingSphere) me.geometry.computeBoundingSphere();
    const s = me.getWorldScale(tmp);
    if (me.geometry.boundingSphere!.radius * Math.max(s.x, s.y, s.z) < minSize) me.castShadow = false;
  });
}
import { Vector3 } from 'three';
const tmp = new Vector3();
