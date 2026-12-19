// v2.3: procedural textures, drawn in code at startup (no image files to load).
// Each surface gets a small, soft, tiling greyscale "detail" pattern that is
// multiplied with the material's own colour (so islands' palettes, the seasons
// and weathering still recolour everything), and the same pattern as a bump map
// so grain and grit catch the light. Leaves get alpha-masked cut-outs.
import { BufferGeometry, CanvasTexture, DoubleSide, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type MeshStandardMaterial, type Texture } from 'three';

type Kind = 'wood' | 'bark' | 'rock' | 'thatch' | 'cloth' | 'ground' | 'grass' | 'sand' | 'turbulence' | 'clouds';

/* ---------- a little value noise, so patterns tile seamlessly ---------- */
function noise2(size: number, cells: number, seed: number) {
  // a grid of random values that wraps around, smoothly interpolated
  let a = seed | 0; const rnd = () => { a = (a * 1664525 + 1013904223) | 0; return ((a >>> 8) & 0xffff) / 0xffff; };
  const g = Array.from({ length: cells * cells }, rnd), at = (x: number, y: number) => g[((y + cells) % cells) * cells + ((x + cells) % cells)];
  const s = (t: number) => t * t * (3 - 2 * t);
  return (px: number, py: number) => {
    const fx = (px / size) * cells, fy = (py / size) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx, bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return top + (bot - top) * ty;
  };
}
/** A random value per pixel (0…1) with no visible pattern (unlike a formula on x and y, which shows grid lines). */
const hash = (x: number, y: number, seed: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };
/** Sum of a few octaves of tiling noise, 0…1. */
function fbm(size: number, seed: number, base = 4, oct = 4) {
  const layers = Array.from({ length: oct }, (_, i) => noise2(size, base << i, seed + i * 101));
  return (x: number, y: number) => layers.reduce((s, f, i) => s + f(x, y) / (2 << i), 0) / (1 - 1 / (1 << oct));
}

/** Draw a pattern (v: 0 dark … 1 light, per pixel) into a tiling texture. */
function makeTexture(size: number, pixel: (x: number, y: number) => number) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.max(0, Math.min(255, Math.round(pixel(x, y) * 255))), i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* ---------- the patterns (kept light, 0.75…1, so they shade the colour rather than darken it) ---------- */
const PATTERNS: Record<Kind, () => Texture> = {
  // long grain lines with the odd knot
  // (with edge wear: the ends of every board, post and log are scuffed lighter, raggedly)
  wood: () => { const n = fbm(128, 11, 2, 3), m = noise2(128, 8, 5), w = noise2(128, 16, 77); return makeTexture(128, (x, y) => { const grain = Math.sin((x + n(x, y) * 40) * 0.55) * 0.5 + 0.5; const edge = Math.min(y, 127 - y) / 128, wear = edge < 0.05 + 0.05 * w(x, y) ? 0.13 * (1 - edge / 0.1) : 0; return 0.8 + 0.12 * grain + 0.08 * m(x * 0.2, y) + wear; }); },
  // rough vertical ridges
  bark: () => { const n = fbm(128, 23, 4, 3); return makeTexture(128, (x, y) => { const ridge = Math.abs(Math.sin((x + n(x, y) * 30) * 0.35)); return 0.74 + 0.22 * ridge + 0.04 * n(y, x); }); },
  // speckles, blotches and a few dark cracks
  rock: () => { const n = fbm(128, 37, 4, 4), c = noise2(128, 5, 41); return makeTexture(128, (x, y) => { const d = Math.abs(c(x, y) - 0.5), crack = d < 0.02 ? -0.07 * (1 - d / 0.02) : 0; const h = hash(x, y, 3), speck = h > 0.97 ? -0.07 : h < 0.03 ? 0.05 : 0; return 0.8 + 0.18 * n(x, y) + crack + speck; }); },
  // straw: fine strands running one way
  thatch: () => { const n = fbm(128, 53, 8, 2); return makeTexture(128, (x, y) => 0.78 + 0.2 * Math.abs(Math.sin((x + n(x, y) * 12) * 1.3)) * (0.6 + 0.4 * n(y, x))); },
  // a woven cloth: over-under
  cloth: () => makeTexture(64, (x, y) => { const over = ((Math.floor(x / 4) + Math.floor(y / 4)) % 2) === 0; return 0.84 + (over ? 0.1 * Math.sin((x % 4) / 4 * Math.PI) : 0.1 * Math.sin((y % 4) / 4 * Math.PI)); }),
  // texture splatting layers for the terrain (see terrain.ts): grass blades, rippled sand
  grass: () => { const n = fbm(128, 83, 8, 3); return makeTexture(128, (x, y) => { const h = hash(x, y, 13), blade = h > 0.9 ? -0.12 : h < 0.08 ? 0.08 : 0; return 0.82 + 0.14 * n(x, y) + blade; }); },
  sand: () => { const n = fbm(128, 89, 4, 3); return makeTexture(128, (x, y) => { const ripple = Math.sin((y + n(x, y) * 26) * 0.4) * 0.5 + 0.5, h = hash(x, y, 17); return 0.86 + 0.08 * ripple + (h > 0.96 ? -0.06 : h < 0.02 ? 0.06 : 0); }); },
  // big soft blobs, for cloud shadows (and the patches where puddles gather)
  clouds: () => { const n = fbm(128, 131, 3, 4); return makeTexture(128, (x, y) => n(x, y)); },
  // turbulence: the sum of folded noise octaves (sharp creases), for the water's flow distortion
  turbulence: () => { const layers = [4, 8, 16, 32].map((c, i) => noise2(128, c, 97 + i)); return makeTexture(128, (x, y) => layers.reduce((s, f, i) => s + Math.abs(f(x, y) * 2 - 1) / (1 << i), 0) / 1.875); },
  // the ground: soft mottling and fine grit (grass and sand both, under the terrain's own colours)
  ground: () => { const n = fbm(256, 71, 8, 4); return makeTexture(256, (x, y) => { const h = hash(x, y, 9), grit = h > 0.93 ? -0.05 : h < 0.06 ? 0.04 : 0; return 0.84 + 0.14 * n(x, y) + grit; }); },
};
const cache = new Map<Kind, Texture>();
export const texture = (k: Kind) => { let t = cache.get(k); if (!t) { t = PATTERNS[k](); cache.set(k, t); } return t; };

/** Give a material its surface: the detail pattern on its colour, and the same as a gentle bump. */
export function surface<M extends MeshStandardMaterial>(m: M, kind: Kind, repeat = 1, bump = 0.6): M {
  const t = texture(kind);
  m.map = repeat === 1 ? t : withRepeat(t, repeat);
  m.bumpMap = m.map; m.bumpScale = bump;
  m.needsUpdate = true;
  return m;
}
const repeats = new Map<string, Texture>();
function withRepeat(t: Texture, r: number) {
  const k = `${t.uuid}:${r}`;
  let c = repeats.get(k);
  if (!c) { c = t.clone(); c.repeat.set(r, r); c.needsUpdate = true; repeats.set(k, c); }
  return c;
}

/* ---------- alpha-masked leaves ---------- */
let frondTex: Texture | null = null;
/** A palm frond: a rib with leaflets on both sides, cut out of the texture (alpha mask). */
export function frondTexture() {
  if (frondTex) return frondTex;
  const W = 64, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = '#FFFFFF'; g.lineCap = 'round';
  // leaflets: long at the base, shorter towards the tip, angled forwards
  for (let y = 10; y < H - 6; y += 7) {
    const k = y / H, len = (W / 2 - 3) * Math.sin(Math.min(1, (1 - k) * 1.15) * Math.PI * 0.5 + 0.15), w = 4.5 - 2.5 * k;
    g.lineWidth = w;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + s * len * 0.5, y - 6, W / 2 + s * len, y - 16 + 10 * k); g.stroke(); }
  }
  // the rib, a touch darker
  g.strokeStyle = '#D8D8C8'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return (frondTex = t);
}
/** Turn a leaf material into an alpha-masked frond (cut out where the texture is empty). */
export function frondMaterial<M extends MeshStandardMaterial>(m: M): M {
  m.map = frondTexture(); m.alphaTest = 0.5; m.side = DoubleSide; m.needsUpdate = true;
  return m;
}
/**
 * A frond's shape: a long strip (along +y, from the stem) that droops towards its tip,
 * lying flat (its face up) once it's tilted out from the trunk like the old cone leaves.
 */
export function frondGeometry(width: number, length: number, droop = 0.35): BufferGeometry {
  const g = new PlaneGeometry(width, length, 1, 6).translate(0, length / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = p.getY(i) / length; p.setZ(i, droop * length * k * k); } // (bent down towards the tip, once tilted)
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/* ---------- real displacement, done once: weathered rocks ---------- */
/**
 * Nudge every corner of a rock in or out by a little noise, so it isn't a perfect
 * polyhedron. Corners at the same spot move together, so the faces stay closed.
 */
export function roughen(g: BufferGeometry, amount = 0.18, seed = 1) {
  const p = g.attributes.position, moved = new Map<string, number>();
  let a = seed | 0; const rnd = () => { a = (a * 1664525 + 1013904223) | 0; return ((a >>> 8) & 0xffff) / 0xffff; };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let f = moved.get(key);
    if (f === undefined) { f = 1 + (rnd() - 0.5) * 2 * amount; moved.set(key, f); }
    p.setXYZ(i, x * f, y * f, z * f);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- a normal map from a height pattern (for the water's flow-distorted ripples) ---------- */
let rippleNormals: Texture | null = null;
/** The turbulence pattern turned into a tiling normal map (bumps that light like real ripples). */
export function rippleNormalMap() {
  if (rippleNormals) return rippleNormals;
  const src = texture('turbulence').image as HTMLCanvasElement, S = src.width, d = src.getContext('2d')!.getImageData(0, 0, S, S).data;
  const h = (x: number, y: number) => d[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 2.5, dy = (h(x, y + 1) - h(x, y - 1)) * 2.5, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping;
  return (rippleNormals = t);
}
