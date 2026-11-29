// Dithered "see-through" for props that sit between the camera and the hero.
// Patches standard materials so fragments inside a capsule around the camera->player
// segment are stochastically discarded (cheap, no sorting, works with instancing).
export const occluderUniforms = {
  uCamPos: { value: null },
  uHeroPos: { value: null },
};

export function makeOccluder(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCamPos = occluderUniforms.uCamPos;
    shader.uniforms.uHeroPos = occluderUniforms.uHeroPos;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOccW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 occW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          occW = instanceMatrix * occW;
        #endif
        vOccW = (modelMatrix * occW).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOccW; uniform vec3 uCamPos; uniform vec3 uHeroPos;')
      .replace('void main() {', `void main() {
        {
          vec3 seg = uHeroPos - uCamPos;
          float len2 = dot(seg, seg);
          float t = clamp(dot(vOccW - uCamPos, seg) / max(len2, 1e-4), 0.0, 1.0);
          float d = length(vOccW - (uCamPos + seg * t));
          float fade = (1.0 - smoothstep(1.2, 2.6, d)) * step(t, 0.93);
          vec2 sp = floor(gl_FragCoord.xy);
          float dither = fract(dot(sp, vec2(0.5, 0.25)) + fract(sp.y * 0.5) * 0.5);
          if (fade * 0.85 > dither) discard;
        }`);
  };
  material.customProgramCacheKey = () => 'occluder';
  return material;
}
