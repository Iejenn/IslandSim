// v2.3 graphics: the quality setting, flowing water, sky lighting and the
// "High" extras.
//  - Normal (phones): soft shadows, flow-map water, particles, texture
//    splatting, baked ambient occlusion, sun shafts, sky lighting.
//  - High (computers, or anyone who switches it on): adds a real planar
//    reflection on the pond (it draws the scene a second time, which is why
//    it's not on by default on a phone) and finer, softer shadows.
// (Screen-space ambient occlusion was tried for High, but running the frame
// through post-processing changes the colour of the sky and the whole look;
// ambient occlusion is baked in instead, for everyone: see terrain.ts and fuse.ts.)
import {
  BackSide, CircleGeometry, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry,
  type Camera, type MeshStandardMaterial, type WebGLRenderer, type WebGLRenderTarget, type DirectionalLight,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { POND_R, SP } from '../sim/island';
import { rippleNormalMap, texture } from './textures';
import { patch } from './living';

/* ---------- the setting ---------- */
export type Quality = 'normal' | 'high';
const KEY = 'islandsim.graphics';
export function loadQuality(): Quality {
  try { const v = localStorage.getItem(KEY); if (v === 'high' || v === 'normal') return v; } catch { /* storage blocked */ }
  return matchMedia('(pointer: coarse)').matches ? 'normal' : 'high'; // (phones and tablets start on Normal)
}
export function saveQuality(q: Quality) { try { localStorage.setItem(KEY, q); } catch { /* fine */ } }

/* ---------- flow-map distortion: ripples that drift along a flow, bent by turbulence ---------- */
/**
 * Give a water material moving ripples. Two copies of a ripple normal map slide along the flow
 * and cross-fade (the classic flow-map trick, so they never stretch), and a turbulence texture
 * bends the flow so it never looks like a conveyor belt.
 * @param flow 'shore': towards the island's centre (the sea); 'radial': out from a point (the pond, from the waterfall)
 */
export function flowWater(m: MeshStandardMaterial, o: { flow: 'shore' | 'radial'; center?: { x: number; z: number }; scale: number; strength: number; speed: number }) {
  const u = {
    flowNormal: { value: rippleNormalMap() }, flowTurb: { value: texture('turbulence') }, flowTime: { value: 0 },
    flowCenter: { value: [o.center?.x ?? 0, o.center?.z ?? 0] }, flowScale: { value: o.scale }, flowStrength: { value: o.strength },
  };
  // (through patch(), so the sea's and the pond's programs are kept apart: their flows differ)
  patch(m, `flow:${o.flow}:${o.scale}:${o.strength}:${o.speed}`, sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vFlowPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vFlowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vFlowPos;
uniform sampler2D flowNormal, flowTurb; uniform float flowTime, flowScale, flowStrength; uniform vec2 flowCenter;
` + sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec2 p = vFlowPos.xz;
    vec2 dir = ${o.flow === 'shore' ? 'normalize(-p + 0.0001)' : 'normalize(p - flowCenter + 0.0001)'};
    float tb = texture2D(flowTurb, p * 0.035).r;               // turbulence bends the flow
    dir = normalize(dir + vec2(tb - 0.5, 0.5 - tb) * 1.4);
    float ph0 = fract(flowTime * ${o.speed.toFixed(3)}), ph1 = fract(flowTime * ${o.speed.toFixed(3)} + 0.5), w = abs(ph0 - 0.5) * 2.0;
    vec2 uv = p * flowScale;
    vec3 n0 = texture2D(flowNormal, uv - dir * ph0 * 0.7).xyz * 2.0 - 1.0;
    vec3 n1 = texture2D(flowNormal, uv - dir * ph1 * 0.7 + 0.37).xyz * 2.0 - 1.0;
    vec3 nt = mix(n0, n1, w);
    // (the water lies flat, so its ripples tilt the normal in world x and z)
    normal = normalize(normal + (viewMatrix * vec4(nt.x, 0.0, nt.y, 0.0)).xyz * flowStrength);
  }`);
  });
  return (t: number) => { u.flowTime.value = t; };
}

/* ---------- sky lighting (an approximation of global illumination) ---------- */
// Every material gets lit by the whole sky as well as the sun: a tiny scene of a sky dome in the
// current sky, horizon and ground-bounce colours is turned into an environment map every few
// seconds. So a red sunset tints everything warm, the grass bounces green into the shadows, and
// a grey storm flattens the light, the way light really bounces around.
export function createSkyLight(renderer: WebGLRenderer, scene: Scene) {
  const pmrem = new PMREMGenerator(renderer);
  const env = new Scene();
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { top: { value: new Color() }, horizon: { value: new Color() }, ground: { value: new Color() } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, horizon, ground; varying vec3 vDir;
      void main() { float y = vDir.y; vec3 c = y > 0.0 ? mix(horizon, top, smoothstep(0.0, 0.6, y)) : mix(horizon, ground, smoothstep(0.0, 0.25, -y)); gl_FragColor = vec4(c, 1.0); }`,
  });
  env.add(new Mesh(new SphereGeometry(10, 24, 12), mat));
  let rt: WebGLRenderTarget | null = null, last = -99;
  const grass = new Color('#5E8F4A'), sand = new Color('#CDBB8A');
  /** @param t real seconds  @param day 0 night … 1 day */
  return function updateSkyLight(t: number, top: Color, horizon: Color, day: number, gloom: number) {
    scene.environmentIntensity = (0.05 + 0.2 * day) * (1 - 0.3 * gloom); // (a touch: enough to tint, not enough to wash out the shadows)
    if (t - last < 4 && rt) return; // (the sky changes slowly: every few seconds is plenty)
    last = t;
    mat.uniforms.top.value.copy(top);
    mat.uniforms.horizon.value.copy(horizon);
    mat.uniforms.ground.value.copy(grass).lerp(sand, 0.35).multiplyScalar(0.25 + 0.75 * day); // (light bouncing off the island)
    const next = pmrem.fromScene(env, 0, 0.1, 50);
    scene.environment = next.texture;
    rt?.dispose(); rt = next;
  };
}

/* ---------- High: the pond's planar reflection, and finer shadows ---------- */
export function createHighGraphics(renderer: WebGLRenderer, scene: Scene, camera: Camera, sun: DirectionalLight) {
  const mirror = new Reflector(new CircleGeometry(POND_R * 0.97, 32), { textureWidth: 256, textureHeight: 256, color: 0x6FAAB4 });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(SP.x, SP.y + 0.102, SP.z);
  mirror.visible = false;
  scene.add(mirror);
  let quality: Quality = 'normal';
  return {
    set(q: Quality) {
      quality = q;
      // softer, finer shadows on High (a bigger shadow map)
      const size = q === 'high' ? 3072 : 2048;
      if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    },
    /** Draw the frame. @param pondScale the pond shrinks in a drought */
    render(pondScale: number) {
      // (the mirror only when it's worth it: High, and close enough to see)
      mirror.visible = quality === 'high' && camera.position.distanceTo(mirror.position) < 45;
      mirror.scale.setScalar(pondScale);
      renderer.render(scene, camera);
    },
  };
}
