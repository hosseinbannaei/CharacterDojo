import * as THREE from 'three';
import type { AnatomyLandmarks } from './anatomyBuilder';
import { portraitPins } from './portraitSurface';

export function portraitUniforms(landmarks: AnatomyLandmarks, mask: boolean) {
  const point = (id: number) => new THREE.Vector3().fromArray(landmarks.bodyRestPositions, 3 * id);
  const p = portraitPins;
  return {
    uMask: { value: mask },
    uCorners: { value: new THREE.Vector4(point(p.inner).x, point(p.inner).y, point(p.outer).x, point(p.outer).y) },
    uLids: { value: new THREE.Vector2(point(p.upper).y, point(p.lower).y) },
    uLips: { value: new THREE.Vector3(point(p.mouth).y, point(p.corner).x, point(p.corner).y) },
  };
}

// Evaluate in rest space so makeup, orbital shading, and lid accents follow the skin on a turn.
export const portraitShader = /* glsl */ `
uniform bool uMask;
uniform vec4 uCorners;
uniform vec2 uLids;
uniform vec3 uLips;
vec3 shadePortrait(vec3 color, vec3 p) {
  if (uMask || p.z < uHeadCenter.z + .025) return color;
  // Warm fill softens harsh shadow inside the nasal fold while keeping orbital depth readable.
  vec3 distNose = (p - uNoseTip) / vec3(.019, .018, .024);
  float warm = exp(-dot(distNose, distNose));
  color = mix(color, uBaseColor, .24 * warm);

  float x = abs(p.x);
  float width = max(.01, uCorners.z - uCorners.x);
  float w = (x - uCorners.x) / width;
  float eye = (uLids.x + uLids.y) * .5;
  float b = (p.y - eye) / width;

  // Soft malar cheek blush matching the offline portrait study
  float blush = exp(-dot(vec2((w - .78) * 1.65, (b + .62) * 2.7), vec2((w - .78) * 1.65, (b + .62) * 2.7)));
  color = mix(color, uBlushColor, .26 * blush);

  if (w > -.18 && w < 1.36 && abs(b) < 1.0) {
    float chord = mix(uCorners.y, uCorners.w, clamp(w, 0., 1.));
    float dome = pow(max(0., 4. * clamp(w, 0., 1.) * (1. - clamp(w, 0., 1.))), .62);
    float top = (chord + dome * (uLids.x - .5 * (uCorners.y + uCorners.w)) - eye) / width;
    float lower = (chord + dome * (uLids.y - .5 * (uCorners.y + uCorners.w)) - eye) / width;

    // 1. Eye socket shading: soft warm-taupe orbital hollow + upper-lid fold crease
    vec3 socketTint = mix(uSubsurfaceColor * .58, vec3(.24, .16, .20), .38);
    float socketHollow = exp(-pow((w - .42) / .68, 2.0)) * exp(-pow((b - (top + .17)) / .22, 2.0));
    color = mix(color, socketTint, .18 * socketHollow);

    float creaseY = top + .115 + .032 * dome;
    float crease = (1. - smoothstep(.010, .052, abs(b - creaseY)))
      * smoothstep(.04, .22, w) * (1. - smoothstep(.84, 1.06, w));
    color = mix(color, socketTint * .85, .24 * crease);

    // 2. Lower eyelid definition: subtle lid-rim highlight + soft warm crease underneath
    float lowerRimY = lower - .040;
    float lowerRim = (1. - smoothstep(.008, .042, abs(b - lowerRimY)))
      * smoothstep(.10, .32, w) * (1. - smoothstep(.78, 1.02, w));
    color = mix(color, uBaseColor * 1.08, .22 * lowerRim);

    float lowerBagY = lower - .122;
    float lowerBag = (1. - smoothstep(.014, .082, abs(b - lowerBagY)))
      * smoothstep(.08, .28, w) * (1. - smoothstep(.80, 1.06, w));
    color = mix(color, mix(uSubsurfaceColor * .72, socketTint, .38), .14 * lowerBag);

    // 3. Softly groomed eyebrow
    float browT = (w + .08) / 1.24;
    float browY = .43 + .155 * sin(2.92 * browT) - .065 * smoothstep(.68, 1., browT);
    float browW = .056 * smoothstep(0., .14, browT) * (1. - smoothstep(.54, 1., browT));
    float browMask = (1. - smoothstep(browW * .82, browW + .024, abs(b - browY) + .004))
      * smoothstep(0., .08, browT) * (1. - smoothstep(.94, 1.04, browT));
    color = mix(color, uEyebrowColor, browMask * .86);

    // 4. Physical-eyelid-integrated upper eyeliner + delicate tapered wing & soft outer lower liner
    float wing = (uCorners.w - eye) / width + .30 * (w - .98);
    float topLine = mix(top, wing, smoothstep(.80, 1.02, w));
    float pen = (.028 + .048 * smoothstep(.06, .84, w)) * (1. - smoothstep(.95, 1.22, w));
    float lash = (1. - smoothstep(pen * .82, pen + .018, abs(b - topLine + .004)))
      * smoothstep(.01, .16, w) * (1. - smoothstep(1.14, 1.22, w));
    float lowerLiner = (1. - smoothstep(.004, .026, abs(b - (lower - .006))))
      * smoothstep(.36, .84, w) * (1. - smoothstep(.94, 1.02, w));
    color = mix(color, uEyelinerColor, max(lash, lowerLiner * .48) * min(1., uEyelinerIntensity * 1.45));
  }

  // 5. Natural rose-terracotta lips with soft parting seam & subtle satin sheen
  float m = x / max(.008, uLips.y);
  if (m < 1.05) {
    float seam = mix(uLips.x, uLips.z, m * m * m) - .0005;
    float t = (p.y - seam) / uLips.y;
    float bow = .21 + .080 * exp(-pow(abs(m - .27) * 5., 2.));
    float edge = (t > 0. ? bow : .28) * max(0., 1. - m * m);
    float fill = (1. - smoothstep(edge - .038, edge + .052, abs(t))) * (1. - smoothstep(.90, 1.04, m));
    vec3 lipBase = mix(uLipColor, uSubsurfaceColor * .88, .22);
    vec3 lips = lipBase * mix(1.06, .74, smoothstep(-.16, .10, t));
    lips += vec3(.12, .06, .06) * exp(-m * m * 9. - pow(abs(t + .17) * 24., 2.));
    lips += vec3(.20, .10, .11) * uLipGloss * exp(-m * m * 9. - pow(abs(t + .17) * 26., 2.));
    color = mix(color, lips, fill * .78);
    color = mix(color, lipBase * .26, (1. - smoothstep(.022, .058, abs(t))) * (1. - smoothstep(.85, 1.02, m)) * .74);
  }
  return color;
}
`;
