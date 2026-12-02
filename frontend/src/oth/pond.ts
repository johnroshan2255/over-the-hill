/**
 * THE POND WATER — ONE LOOK FOR ALL THE WATER (2026-12-02, the user: "ours are not uniform — some places look good, like
 * the ponds; whenever we have a waterfall we use something different, a different method, and it looks real bad. What
 * I want is the same pond water in all places"). The ponds' surface (Water.ts stillLook — the lake, the ponds, and now
 * the river and the streams) and the falls' sheets (Falls.ts) are shaded by THIS: the body's colour by its depth (clear
 * green-teal → deep teal), the sky by Fresnel (held under white, taking the water's colour), the sun's glint (capped);
 * the ripples — two noise layers drifting — tilt its normal. Needs ATMOS_GLSL before it (uNoise, ambient, skyColor, the
 * sun). Its own file: Water.ts imports Falls.ts (fallLip), so neither can hold it for the other.
 */
export const POND_GLSL = /* glsl */ `
// (2026-11-08: the shallows a deep clear green-teal — they're seen THROUGH, over the bed (stillLook's opacity); the pale
//  0.2 0.55 0.52 at half opacity over the sand read as milk)
const vec3 SHALLOW = vec3(0.06, 0.22, 0.2);
const vec3 DEEP = vec3(0.02, 0.15, 0.18);
// the ripples' slope at p (the surface's own metres), the layers carried by drift (m) — two noise layers drifting
// apart; rk: how much shows (they fade with distance — far water is calm, no moiré; 0: not read at all)
vec2 pondRipple(vec2 p, vec2 drift, float rk) {
  if (rk <= 0.0) return vec2(0.0);
  vec2 n1 = texture(uNoise, p / 9.0 - drift / 9.0 + uTime * vec2(0.012, 0.007)).rg - 0.5;
  vec2 n2 = texture(uNoise, p / 3.1 - drift / 3.1 - uTime * vec2(0.02, -0.015)).gr - 0.5;
  return (n1 * 0.16 + n2 * 0.08) * rk;
}
// the surface lit: N its normal (the ripples in it), V to the eye, k how deep it reads (0 clear … 1 deep), sun 0 … 1;
// F out: the Fresnel (the opacity takes it)
vec3 pondSurface(vec3 N, vec3 V, float k, float sun, out float F) {
  vec3 body = mix(SHALLOW, DEEP, k) * (ambient(vec3(0.0, 1.0, 0.0)) + uSunColor * 0.35 * sun);
  // the sky by Fresnel (art-directed: the reflection never quite whites out the water, and takes its colour)
  F = 0.02 + 0.42 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
#ifdef WC_SKY
  vec3 refl = uSkyHorizon;
#else
  vec3 refl = skyColor(normalize(vec3(R.x, max(R.y, 0.02), R.z))) * vec3(0.72, 0.9, 0.95);
#endif
  vec3 c = mix(body, refl, F);
  // sun glints
  vec3 H = normalize(uSunDir + V);
  // (2026-11-13, round 5: under a LOW sun, looked at down its path, the lobe lay over half the river — and the ripples'
  //  noise, magnified, cut it into white blocks. The glint capped, and weaker the lower the sun: a glitter, not a sheet)
  c += uSunDisc * sun * min(pow(max(dot(N, H), 0.0), 220.0) * 2.5, 0.55) * mix(0.3, 1.0, smoothstep(0.08, 0.45, uSunDir.y)); // (the sun's own colour: its reflection)
  return c;
}
`
