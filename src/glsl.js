// GLSL shared by every custom shader in the tank.
//  - ss(): smoothstep that is well defined for reversed edges (edge0 > edge1), which the
//    built-in is not
//  - safeN() / fresnel() / spow(): keep NaNs out of the HDR buffer. One NaN pixel turns the
//    whole bloom-blurred frame black, so pow() bases are clamped and zero normals handled.
export const COMMON_GLSL = /* glsl */ `
float ss(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec3 safeN(vec3 v){ float l = length(v); return l > 1e-6 ? v / l : vec3(0.0, 1.0, 0.0); }
float fresnel(vec3 n, vec3 v, float p){ return pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), p); }
float spow(float b, float p){ return pow(clamp(b, 0.0, 1.0), p); }
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), f.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), f.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;
