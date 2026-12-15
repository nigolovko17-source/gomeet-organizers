function addSurfaceCoordinates(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nvarying vec2 vSurfaceUv;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSurfaceUv = uv;');
}

export function useBrushedMetal(material, { anisotropy, normalStrength, roughnessStrength, angle = 0 }) {
  material.anisotropy = anisotropy;
  material.anisotropyRotation = angle;
  material.customProgramCacheKey = () => 'badge-brushed-metal';
  material.onBeforeCompile = shader => {
    addSurfaceCoordinates(shader);
    shader.uniforms.brushDirection = { value: [Math.sin(angle), Math.cos(angle)] };
    shader.uniforms.brushNormalStrength = { value: normalStrength };
    shader.uniforms.brushRoughnessStrength = { value: roughnessStrength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>
        varying vec2 vSurfaceUv;
        uniform vec2 brushDirection;
        uniform float brushNormalStrength;
        uniform float brushRoughnessStrength;

        // Filter each directional band by its pixel footprint to suppress shimmer.
        vec2 brushWave(float phase) {
          float visible = 1.0 - smoothstep(0.65, 2.75, fwidth(phase));
          return vec2(sin(phase), cos(phase)) * visible;
        }

        vec2 brushedGrain(vec2 st) {
          float drift = sin(st.x * 19.0 + sin(st.x * 43.0) * 0.55);
          return 0.65 * brushWave(st.y * 690.0 + 0.8 * drift)
               + 0.35 * brushWave(st.y * 1180.0 + 1.45 * sin(st.x * 31.0 + st.y * 21.0));
        }
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec2 alongBrush = vec2(brushDirection.y, -brushDirection.x);
        vec2 brushGrain = brushedGrain(vec2(dot(vSurfaceUv, alongBrush), dot(vSurfaceUv, brushDirection)));
        roughnessFactor *= 0.96 + brushRoughnessStrength * brushGrain.x;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 brushAcross = tbn[0] * brushDirection.x + tbn[1] * brushDirection.y;
        normal = normalize(normal + brushAcross * (brushNormalStrength * brushGrain.y));
      `);
  };
}

export function useInsetGradient(material) {
  material.customProgramCacheKey = () => 'badge-inset-gradient';
  material.onBeforeCompile = shader => {
    addSurfaceCoordinates(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>
        varying vec2 vSurfaceUv;

        vec3 insetColor(vec2 uv) {
          // Interpolate between the same two circles as the GLB color gradient.
          vec2 p = vec2(uv.x, 1.0 - uv.y) * 1024.0 - vec2(350.0, 240.0);
          vec2 shift = vec2(175.0, 280.0);
          float radius = 36.0;
          float spread = 649.0;
          float a = spread * spread - dot(shift, shift);
          float b = dot(p, shift) + radius * spread;
          float c = dot(p, p) - radius * radius;
          float t = clamp((sqrt(max(0.0, b * b + a * c)) - b) / a, 0.0, 1.0);
          vec3 high = vec3(83.0, 65.0, 62.0);
          vec3 mid = vec3(54.0, 42.0, 42.0);
          vec3 low = vec3(33.0, 25.0, 28.0);
          vec3 shade = t <= 0.57 ? mix(high, mid, t / 0.57) : mix(mid, low, (t - 0.57) / 0.43);
          return sRGBTransferEOTF(vec4(shade / 255.0, 1.0)).rgb;
        }
      `)
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= insetColor(vSurfaceUv);');
  };
}
