// v2.3: a living world. Shared shader uniforms and the small shader patches
// that use them:
//  - wind: leaves, fronds, bushes, flowers, crops and grass bend with the
//    wind (a gentle sway on calm days, hard in a storm)
//  - wetness: after rain, wood, thatch, stone and the ground are darker and
//    shinier for a while, then dry out (see terrain.ts for the puddles)
//  - cloud shadows drifting over the ground and the sea, and caustics (light
//    patterns) on the sandy bottom in the shallows (also in terrain.ts)
import type { Material, MeshStandardMaterial, WebGLProgramParametersWithUniforms as Shader, WebGLRenderer } from 'three';
import type { SimState } from '../sim/state';

/** The world's shared uniforms (one object, so every patched material sees the same values). */
export const U = {
  wTime: { value: 0 }, wWind: { value: 0.2 }, wWet: { value: 0 },
  cloudAmt: { value: 0.3 }, cloudOff: { value: [0, 0] as number[] }, wDay: { value: 1 }, seaY: { value: 0.12 },
};

/**
 * Add a shader patch to a material, keeping any it already has (they chain), and giving the
 * compiled program its own cache key (three otherwise shares programs between materials whose
 * patch functions look alike, even when they do different things).
 */
export function patch(m: Material, key: string, fn: (sh: Shader) => void) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.() ?? '';
  m.onBeforeCompile = (sh: Shader, r: WebGLRenderer) => { prev.call(m, sh, r); fn(sh); };
  m.customProgramCacheKey = () => prevKey + '|' + key;
  m.needsUpdate = true;
}

/**
 * Plants bend with the wind: the higher up the plant, the more it moves (the base stays put).
 * @param amp how bendy (per unit of height)
 */
export function addWind(m: Material, amp = 1) {
  patch(m, `wind${amp}`, sh => {
    sh.uniforms.wTime = U.wTime; sh.uniforms.wWind = U.wWind;
    sh.vertexShader = 'uniform float wTime, wWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec2 base = modelMatrix[3].xz;
    #ifdef USE_INSTANCING
      base += instanceMatrix[3].xz;
    #endif
    float h = max(0.0, transformed.y) * ${amp.toFixed(3)};
    float ph = wTime * 1.6 + base.x * 0.35 + base.y * 0.27;
    float sway = (sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.25) * (0.2 + wWind);
    transformed.x += sway * h * 0.06;
    transformed.z += cos(ph * 0.8) * sway * h * 0.04;
  }`);
  });
}

/** Wet surfaces after rain: darker, and smoother (they catch the light). */
export function addWet(m: MeshStandardMaterial, darken = 0.28) {
  patch(m, `wet${darken}`, sh => {
    sh.uniforms.wWet = U.wWet;
    sh.fragmentShader = 'uniform float wWet;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb *= 1.0 - ${darken.toFixed(3)} * wWet;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.32, wWet * 0.8);');
  });
}

/* ---------- the weather the shaders see ---------- */
let wet = 0, lastMin = -1;
/** @param t seconds on the island's clock (stops when paused)  @param dt the same, since the last frame */
export function updateLiving(S: SimState, t: number, dt: number, day: number, cloud: number, seaY: number) {
  const w = S.weather;
  // wind: a breeze most days, gusty in rain, wild in a storm
  const wind = w.storm && w.raining ? 1 : w.raining ? 0.55 : 0.18 + 0.08 * Math.sin(t * 0.05);
  U.wWind.value += (wind - U.wWind.value) * Math.min(1, dt * 0.5);
  U.wTime.value += dt * (0.7 + U.wWind.value);
  // wet: soaks in over half an hour of rain, dries over a couple of hours (on the game's clock)
  const dm = lastMin < 0 ? 0 : Math.max(0, Math.min(60, S.min - lastMin)); lastMin = S.min;
  wet = w.raining ? Math.min(1, wet + dm / 30) : Math.max(0, wet - dm / 150);
  U.wWet.value = wet;
  // cloud shadows drift with the wind
  U.cloudAmt.value = cloud; U.wDay.value = day; U.seaY.value = seaY;
  U.cloudOff.value[0] += dt * (0.6 + 2.5 * U.wWind.value); U.cloudOff.value[1] += dt * (0.25 + U.wWind.value);
}
