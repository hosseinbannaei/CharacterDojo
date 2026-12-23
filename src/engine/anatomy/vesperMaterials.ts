import * as THREE from 'three';
import type { AnatomyLandmarks } from './anatomyBuilder';
import type { AnatomyHair, AnatomyOutfit, AnatomySkin } from './anatomySchema';

/**
 * Generates a cinematic procedural studio environment map matching the rainy
 * cyberpunk train station mood (cool cyan/steel-blue sky & side lights, subtle
 * warm magenta/crimson bounce, dark wet floor) with zero external HDR assets.
 */
export function createVesperEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base dark blue-indigo night sky to wet slate ground
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#102038');
  bg.addColorStop(0.32, '#1f3b5c');
  bg.addColorStop(0.50, '#2a4668');
  bg.addColorStop(0.54, '#0f1622');
  bg.addColorStop(0.75, '#191426');
  bg.addColorStop(1.0, '#090910');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Overhead cool softbox strip
  const topBox = ctx.createRadialGradient(w * 0.52, h * 0.14, 6, w * 0.52, h * 0.14, 140);
  topBox.addColorStop(0, 'rgba(215, 240, 255, 0.95)');
  topBox.addColorStop(0.35, 'rgba(120, 195, 255, 0.45)');
  topBox.addColorStop(1, 'rgba(120, 195, 255, 0)');
  ctx.fillStyle = topBox;
  ctx.fillRect(0, 0, w, h);

  // Strong cyan rim billboard (right-back)
  const rimR = ctx.createRadialGradient(w * 0.80, h * 0.36, 4, w * 0.80, h * 0.36, 95);
  rimR.addColorStop(0, 'rgba(155, 232, 255, 0.95)');
  rimR.addColorStop(0.4, 'rgba(56, 189, 248, 0.55)');
  rimR.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = rimR;
  ctx.fillRect(0, 0, w, h);

  // Cool blue-white vertical strip (left)
  const rimL = ctx.createRadialGradient(w * 0.16, h * 0.38, 4, w * 0.16, h * 0.38, 80);
  rimL.addColorStop(0, 'rgba(200, 230, 255, 0.85)');
  rimL.addColorStop(0.45, 'rgba(90, 160, 230, 0.4)');
  rimL.addColorStop(1, 'rgba(90, 160, 230, 0)');
  ctx.fillStyle = rimL;
  ctx.fillRect(0, 0, w, h);

  // Warm key highlight (front-upper-left)
  const key = ctx.createRadialGradient(w * 0.40, h * 0.28, 3, w * 0.40, h * 0.28, 72);
  key.addColorStop(0, 'rgba(255, 242, 228, 0.92)');
  key.addColorStop(0.45, 'rgba(255, 212, 186, 0.32)');
  key.addColorStop(1, 'rgba(255, 212, 186, 0)');
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, w, h);

  // Subtle crimson neon reflection streak on wet platform
  const redBounce = ctx.createRadialGradient(w * 0.28, h * 0.62, 2, w * 0.28, h * 0.62, 65);
  redBounce.addColorStop(0, 'rgba(235, 50, 82, 0.65)');
  redBounce.addColorStop(1, 'rgba(235, 50, 82, 0)');
  ctx.fillStyle = redBounce;
  ctx.fillRect(0, 0, w, h);

  const eqTex = new THREE.CanvasTexture(canvas);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;
  const rt = pmrem.fromEquirectangular(eqTex);
  eqTex.dispose();
  pmrem.dispose();
  return rt.texture;
}

/**
 * Seam-free custom GLSL skin shader with wrapped diffuse, warm subsurface
 * scattering, cool cyan environmental rim light, and 3D-landmark-anchored
 * facial makeup (wine lips, winged eyeliner, smoky lid, blush, collarbone AO).
 */
export function createVesperSkinMaterial(
  skin: AnatomySkin,
  landmarks: AnatomyLandmarks,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(skin.baseColor) },
      uSubsurfaceColor: { value: new THREE.Color(skin.subsurfaceColor) },
      uBlushColor: { value: new THREE.Color(skin.blushColor) },
      uRimColor: { value: new THREE.Color(skin.rimColor) },
      uRimIntensity: { value: skin.rimIntensity },
      uLipColor: { value: new THREE.Color(skin.lipColor) },
      uLipGloss: { value: skin.lipGloss },
      uEyelinerColor: { value: new THREE.Color(skin.eyelinerColor) },
      uEyelinerIntensity: { value: skin.eyelinerIntensity },
      uEyebrowColor: { value: new THREE.Color(skin.eyebrowColor) },
      uRoughness: { value: skin.roughness },
      uStylizedMix: { value: skin.stylizedMix },
      uKeyDir: { value: new THREE.Vector3(0.42, 0.72, 0.68).normalize() },
      uKeyColor: { value: new THREE.Color('#fff1e4') },
      uKeyIntensity: { value: 1.25 },
      uFillDir: { value: new THREE.Vector3(-0.68, 0.32, 0.45).normalize() },
      uFillColor: { value: new THREE.Color('#8ac4f5') },
      uFillIntensity: { value: 0.48 },
      uRimDir: { value: new THREE.Vector3(-0.45, 0.38, -0.82).normalize() },
      uClayMode: { value: 0.0 },
      uEyeL: { value: landmarks.eyeL.clone() },
      uEyeR: { value: landmarks.eyeR.clone() },
      uEyeRadius: { value: landmarks.eyeRadius },
      uMouthCenter: { value: landmarks.mouthCenter.clone() },
      uNoseTip: { value: landmarks.noseTip.clone() },
      uNeckBaseY: { value: landmarks.neckBaseY },
      uShoulderY: { value: landmarks.shoulderY },
      uBustY: { value: landmarks.bustY },
      uCrotchY: { value: landmarks.crotchY },
      uHeadCenterY: { value: landmarks.headCenter.y },
    },
    vertexShader: /* glsl */ `
      #include <skinning_pars_vertex>
      attribute vec3 aRestPos;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vRestPos;

      void main() {
        vRestPos = aRestPos;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * objectNormal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uSubsurfaceColor;
      uniform vec3 uBlushColor;
      uniform vec3 uRimColor;
      uniform float uRimIntensity;
      uniform vec3 uLipColor;
      uniform float uLipGloss;
      uniform vec3 uEyelinerColor;
      uniform float uEyelinerIntensity;
      uniform vec3 uEyebrowColor;
      uniform float uRoughness;
      uniform float uStylizedMix;
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyIntensity;
      uniform vec3 uFillDir;
      uniform vec3 uFillColor;
      uniform float uFillIntensity;
      uniform vec3 uRimDir;
      uniform float uClayMode;
      uniform vec3 uEyeL;
      uniform vec3 uEyeR;
      uniform float uEyeRadius;
      uniform vec3 uMouthCenter;
      uniform vec3 uNoseTip;
      uniform float uNeckBaseY;
      uniform float uShoulderY;
      uniform float uBustY;
      uniform float uCrotchY;
      uniform float uHeadCenterY;

      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vRestPos;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uKeyDir);
        vec3 L2 = normalize(uFillDir);
        vec3 H = normalize(L + V);
        vec3 H2 = normalize(L2 + V);

        vec3 albedo = uBaseColor;
        float localRough = uRoughness;
        float extraSpec = 0.0;

        if (uClayMode < 0.5) {
          float pX = vRestPos.x;
          float pY = vRestPos.y;
          float pZ = vRestPos.z;
          float absX = abs(pX);

          // 1. Subtle anatomical AO & skin tone warmth variation
          float neckShadow = exp(-pow((pY - (uNeckBaseY + 0.025)) / 0.045, 2.0))
            * smoothstep(0.08, 0.0, absX - 0.01) * smoothstep(-0.02, 0.06, pZ);
          albedo *= 1.0 - 0.14 * neckShadow;

          // Warm blush/rose tint on nose tip, cheeks, and shoulders/chest
          float noseWarm = exp(-length((vRestPos - uNoseTip) / vec3(0.018, 0.016, 0.02)) * 1.4);
          albedo = mix(albedo, uBlushColor * 1.05, 0.14 * noseWarm);

          float eyeY = (uEyeL.y + uEyeR.y) * 0.5;
          float cheekL = exp(-length((vRestPos.xy - vec2(uEyeL.x + 0.016, eyeY - 0.028)) / vec2(0.026, 0.020)));
          float cheekR = exp(-length((vRestPos.xy - vec2(uEyeR.x - 0.016, eyeY - 0.028)) / vec2(0.026, 0.020)));
          float cheekFront = smoothstep(uEyeL.z - 0.03, uEyeL.z + 0.01, pZ);
          albedo = mix(albedo, uBlushColor, 0.22 * (cheekL + cheekR) * cheekFront);

          // Subtle glossy shoulder / collarbone skin sheen
          float shoulderGloss = exp(-pow((pY - (uShoulderY + 0.015)) / 0.06, 2.0)) * smoothstep(0.03, 0.18, absX);
          localRough = mix(localRough, 0.28, 0.55 * shoulderGloss);

          // Subtle décolleté / sternum warmth
          float chestV = exp(-pow((pY - (uBustY + 0.035)) / 0.08, 2.0)) * exp(-pow(absX / 0.065, 2.0)) * smoothstep(0.02, 0.10, pZ);
          albedo = mix(albedo, uSubsurfaceColor * 1.15, 0.12 * chestV);

          // Subtle inner-thigh warm shadow
          float thighShadow = smoothstep(0.07, 0.0, absX) * exp(-pow((pY - (uCrotchY - 0.12)) / 0.18, 2.0));
          albedo *= 1.0 - 0.16 * thighShadow;

          // 2. Sculpted Wine-Red Lips (centered cleanly on 3D lip contour with soft rose-wine feather!)
          float mX = pX - uMouthCenter.x;
          float mY = pY - (uMouthCenter.y + 0.0085);
          float mFront = smoothstep(uMouthCenter.z - 0.024, uMouthCenter.z - 0.006, pZ);
          float lipHalfW = 0.0215;
          float uNorm = abs(mX) / lipHalfW;
          float bow = 0.0014 * exp(-pow((uNorm - 0.36) / 0.25, 2.0)) - 0.0009 * exp(-pow(uNorm / 0.14, 2.0));
          float upperEdge = (0.0052 + bow) * pow(max(0.0, 1.0 - uNorm * uNorm), 0.62);
          float lowerEdge = -0.0068 * pow(max(0.0, 1.0 - uNorm * uNorm), 0.56);
          float lipMask = (1.0 - smoothstep(0.84, 1.04, uNorm))
            * smoothstep(lowerEdge - 0.0022, lowerEdge + 0.0014, mY)
            * (1.0 - smoothstep(upperEdge - 0.0016, upperEdge + 0.0020, mY))
            * mFront;
          float lipCrease = exp(-pow(mY / 0.0011, 2.0)) * (1.0 - smoothstep(0.70, 0.98, uNorm));
          float lipShade = mix(1.0, 0.56, lipCrease) * (0.86 + 0.14 * smoothstep(lowerEdge, upperEdge, mY));
          albedo = mix(albedo, uLipColor * lipShade, lipMask * 0.86);
          localRough = mix(localRough, 0.18, lipMask * uLipGloss);
          extraSpec += lipMask * uLipGloss * 0.38;

          // 3. Fierce Confident Arched Dark Eyebrows (low inner edge sloping sleekly up-outward!)
          float browFront = smoothstep(uEyeL.z - 0.015, uEyeL.z + 0.010, pZ);
          for (int side = -1; side <= 1; side += 2) {
            vec3 ec = side > 0 ? uEyeL : uEyeR;
            float bx = (pX - ec.x) * float(side) / uEyeRadius; // -1 inner .. +1.65 outer
            if (bx > -1.05 && bx < 1.75) {
              float t = clamp((bx + 0.90) / 2.45, 0.0, 1.0);
              // Sleek confident upward tilt peaking around 65% outward -> fierce Vesper gaze!
              float slope = mix(0.0, 0.0055, smoothstep(0.0, 0.68, t)) - max(0.0, t - 0.68) * 0.010;
              float browY = ec.y + uEyeRadius * 0.96 + slope;
              float browHalfH = mix(0.0036, 0.0008, pow(t, 1.25));
              float dy = abs(pY - browY);
              float bm = (1.0 - smoothstep(browHalfH * 0.45, browHalfH * 1.45, dy))
                * smoothstep(-0.98, -0.62, bx)
                * (1.0 - smoothstep(1.22, 1.66, bx))
                * browFront;
              albedo = mix(albedo, uEyebrowColor, bm * 0.94);
            }
          }

          // 4. Crisp Dark Upper Lash Line, Smoky Lid & Feline Winged Eyeliner!
          float eyeFront = smoothstep(uEyeL.z - 0.012, uEyeL.z + 0.010, pZ);
          for (int side = -1; side <= 1; side += 2) {
            vec3 ec = side > 0 ? uEyeL : uEyeR;
            float ex = (pX - ec.x) * float(side) / uEyeRadius;
            float ey = (pY - ec.y) / uEyeRadius;
            // Tight crisp upper eyeliner hugging the lid curve + upturned outer wing
            float lidArc = 0.24 + 0.14 * sin(clamp((ex + 0.85) / 1.85, 0.0, 1.0) * 3.14159);
            float wingLift = max(0.0, ex - 0.72) * 0.34;
            float upperDist = abs(ey - (lidArc + wingLift));
            float upperBand = (1.0 - smoothstep(0.09, 0.26, upperDist))
              * smoothstep(-0.92, -0.58, ex)
              * (1.0 - smoothstep(1.18, 1.62, ex));
            // Subtle warm-plum smoky crease shadow right above upper lash line
            float smokey = exp(-pow((ey - (lidArc + 0.18)) / 0.24, 2.0))
              * exp(-pow((ex - 0.15) / 0.95, 2.0));
            // Delicate soft lower outer corner shadow (NO heavy panda bar!)
            float lowerThin = (1.0 - smoothstep(0.05, 0.16, abs(ey + 0.28)))
              * smoothstep(0.10, 0.55, ex)
              * (1.0 - smoothstep(0.85, 1.25, ex));
            float mask = clamp(upperBand * 0.95 + smokey * 0.38 + lowerThin * 0.34, 0.0, 1.0) * eyeFront * uEyelinerIntensity;
            albedo = mix(albedo, uEyelinerColor, mask * 0.88);
          }
        } else {
          albedo = vec3(0.68, 0.67, 0.66);
          localRough = 0.72;
        }

        // Lighting: wrapped diffuse + soft subsurface scattering terminator
        float ndl = dot(N, L);
        float wrap = smoothstep(-0.35, 0.95, ndl);
        float sssBand = exp(-pow((ndl + 0.08) / 0.38, 2.0)) * (1.0 - uClayMode);
        vec3 diffuseKey = uKeyColor * uKeyIntensity * (mix(wrap, smoothstep(-0.15, 0.55, ndl), uStylizedMix * 0.35));

        float ndl2 = dot(N, L2);
        float wrap2 = smoothstep(-0.45, 0.85, ndl2);
        vec3 diffuseFill = uFillColor * uFillIntensity * wrap2;

        vec3 hemi = mix(vec3(0.10, 0.09, 0.14), vec3(0.28, 0.34, 0.44), N.y * 0.5 + 0.5);
        vec3 shadowTint = mix(vec3(0.22, 0.14, 0.18), vec3(0.26, 0.27, 0.30), uClayMode);

        vec3 lit = albedo * (mix(shadowTint, vec3(1.0), clamp(wrap * 0.88 + 0.14, 0.0, 1.0)) * (diffuseKey + diffuseFill + hemi));
        lit += uSubsurfaceColor * sssBand * 0.20 * uKeyIntensity * albedo;

        // Dual-lobe specular (broad satin skin sheen + crisp highlight)
        float specPow = mix(120.0, 10.0, localRough * localRough);
        float ndh = max(dot(N, H), 0.0);
        float ndh2 = max(dot(N, H2), 0.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        float specVis = smoothstep(-0.15, 0.45, ndl);
        vec3 spec = uKeyColor * pow(ndh, specPow) * (0.28 + extraSpec) * specVis;
        spec += uFillColor * pow(ndh2, specPow * 0.45) * 0.14 * (0.35 + 0.65 * wrap2);
        spec += uRimColor * pow(ndh, 24.0) * 0.06 * (1.0 - uClayMode);

        // Cool environmental Fresnel rim light matching rainy night scene
        float rimBack = smoothstep(-0.2, 0.85, dot(-N, L) * 0.4 + dot(N, normalize(uRimDir)) * 0.75 + 0.35);
        float rimMask = pow(1.0 - max(dot(N, V), 0.0), 3.0) * (0.35 + 0.65 * rimBack);
        vec3 rim = uRimColor * rimMask * uRimIntensity * 0.62 * (1.0 - uClayMode * 0.75);

        vec3 finalColor = lit + spec + rim;
        // Gentle cinematic ACES-like shoulder curve (keeps highlights crisp without clipping)
        finalColor = finalColor / (finalColor + vec3(0.45)) * 1.38;
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * High-fidelity glowing amber eye shader (cornea gloss + limbal ring + radial iris fibers + dual catchlights).
 */
export function createVesperEyeMaterial(
  skin: AnatomySkin,
  eyeCenter: THREE.Vector3,
  eyeRadius: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIrisInner: { value: new THREE.Color(skin.eyeIrisColor) },
      uIrisOuter: { value: new THREE.Color(skin.eyeIrisOuterColor) },
      uGlowIntensity: { value: skin.eyeGlowIntensity },
      uEyeCenter: { value: eyeCenter.clone() },
      uEyeRadius: { value: eyeRadius },
      uKeyDir: { value: new THREE.Vector3(0.38, 0.72, 0.74).normalize() },
      uRimColor: { value: new THREE.Color(skin.rimColor) },
      uClayMode: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <skinning_pars_vertex>
      varying vec3 vLocalDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      uniform vec3 uEyeCenter;
      uniform float uEyeRadius;

      void main() {
        vLocalDir = normalize((position - uEyeCenter) / max(0.001, uEyeRadius));
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * objectNormal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uIrisInner;
      uniform vec3 uIrisOuter;
      uniform float uGlowIntensity;
      uniform vec3 uKeyDir;
      uniform vec3 uRimColor;
      uniform float uClayMode;

      varying vec3 vLocalDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      float hash(float n) { return fract(sin(n) * 43758.5453); }

      void main() {
        if (uClayMode > 0.5) {
          vec3 N = normalize(vNormalW);
          float d = max(dot(N, normalize(uKeyDir)), 0.0) * 0.7 + 0.3;
          gl_FragColor = vec4(vec3(0.75) * d, 1.0);
          return;
        }
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 dir = normalize(vLocalDir);
        // Project onto front (+Z) eye axis
        float r = length(dir.xy);
        float angle = atan(dir.y, dir.x);
        float front = smoothstep(0.0, 0.25, dir.z);

        // Sclera with soft upper eyelid shadow & gentle blue-white ambient
        float lidShadow = smoothstep(0.32, 0.85, dir.y);
        vec3 sclera = mix(vec3(0.90, 0.88, 0.90), vec3(0.46, 0.38, 0.44), lidShadow * 0.72);
        sclera *= 0.82 + 0.28 * max(dot(N, normalize(uKeyDir)), 0.0);

        // Iris radial fibers & glowing amber gradient
        float irisR = 0.46;
        float pupilR = 0.20;
        float fibers = 0.5 + 0.5 * sin(angle * 36.0 + hash(floor(angle * 18.0)) * 3.14);
        float fibers2 = 0.5 + 0.5 * cos(angle * 22.0 - r * 14.0);
        float tIris = smoothstep(pupilR, irisR, r);
        vec3 amberGlow = mix(uIrisInner * 1.45, uIrisInner * 0.95, tIris);
        amberGlow = mix(amberGlow, uIrisOuter, smoothstep(irisR * 0.68, irisR, r));
        amberGlow *= 0.78 + 0.38 * fibers * (0.65 + 0.35 * fibers2);
        // Subtle lower-iris internal caustic crescent
        float lowerGlow = smoothstep(0.05, -0.32, dir.y) * (1.0 - tIris * 0.5);
        amberGlow += uIrisInner * lowerGlow * (0.55 + uGlowIntensity * 0.75);
        // Crisp dark limbal ring
        float limbal = exp(-pow((r - irisR) / 0.038, 2.0));
        amberGlow = mix(amberGlow, uIrisOuter * 0.25, limbal * 0.85);
        // Dark crisp pupil
        float pupilMask = 1.0 - smoothstep(pupilR - 0.025, pupilR + 0.02, r);
        vec3 irisColor = mix(amberGlow, vec3(0.02, 0.01, 0.015), pupilMask);
        // Soft lid shadow over top of iris
        irisColor *= mix(1.0, 0.52, lidShadow);

        float irisMask = (1.0 - smoothstep(irisR - 0.025, irisR + 0.025, r)) * front;
        vec3 eyeColor = mix(sclera, irisColor, irisMask);

        // Wet glossy cornea catchlights (main warm studio + cool cyan secondary!)
        vec3 H = normalize(normalize(uKeyDir) + V);
        float catch1 = smoothstep(0.992, 0.9985, dot(N, H));
        vec3 Lc = normalize(vec3(-0.55, 0.35, 0.78));
        vec3 Hc = normalize(Lc + V);
        float catch2 = smoothstep(0.988, 0.996, dot(N, Hc));
        eyeColor += vec3(1.0, 0.97, 0.92) * catch1 * 1.45;
        eyeColor += uRimColor * catch2 * 0.65;

        // Subtle emissive amber radiance
        eyeColor += uIrisInner * irisMask * (1.0 - pupilMask) * uGlowIntensity * 0.42;

        gl_FragColor = vec4(eyeColor, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * Glossy crimson liquid-lacquer clearcoat material for Vesper's bodysuit,
 * sculpted organic ridges, opera gloves, and stiletto boots.
 */
export function createVesperLacquerMaterial(
  outfit: AnatomyOutfit,
  isRidge = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(isRidge ? outfit.ridgeColor : outfit.baseColor) },
      uRidgeColor: { value: new THREE.Color(outfit.ridgeColor) },
      uRimGlintColor: { value: new THREE.Color(outfit.rimGlintColor) },
      uRimLightColor: { value: new THREE.Color('#7dd3fc') },
      uRoughness: { value: isRidge ? Math.max(0.06, outfit.roughness * 0.65) : outfit.roughness },
      uClearcoat: { value: outfit.clearcoat },
      uIsRidge: { value: isRidge ? 1.0 : 0.0 },
      uKeyDir: { value: new THREE.Vector3(0.45, 0.75, 0.62).normalize() },
      uKeyColor: { value: new THREE.Color('#fff2e8') },
      uFillDir: { value: new THREE.Vector3(-0.72, 0.35, 0.48).normalize() },
      uRimDir: { value: new THREE.Vector3(-0.35, 0.38, -0.86).normalize() },
      uClayMode: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <skinning_pars_vertex>
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * objectNormal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRidgeColor;
      uniform vec3 uRimGlintColor;
      uniform vec3 uRimLightColor;
      uniform float uRoughness;
      uniform float uClearcoat;
      uniform float uIsRidge;
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform vec3 uFillDir;
      uniform vec3 uRimDir;
      uniform float uClayMode;

      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uKeyDir);
        vec3 L2 = normalize(uFillDir);
        vec3 H = normalize(L + V);
        vec3 H2 = normalize(L2 + V);
        vec3 R = reflect(-V, N);

        if (uClayMode > 0.5) {
          float d = smoothstep(-0.3, 0.9, dot(N, L));
          vec3 col = mix(vec3(0.46, 0.44, 0.46), vec3(0.62, 0.58, 0.60), uIsRidge);
          gl_FragColor = vec4(col * (0.35 + 0.65 * d), 1.0);
          return;
        }

        float ndl = dot(N, L);
        float ndl2 = dot(N, L2);
        float ndv = max(dot(N, V), 0.0);
        float wrap = smoothstep(-0.42, 0.92, ndl);
        float wrap2 = smoothstep(-0.38, 0.88, ndl2);

        // Deep oxblood/garnet base -> luminous ruby highlights on raised edges
        vec3 deepCore = uBaseColor * vec3(0.45, 0.25, 0.35);
        vec3 litGarnet = mix(uBaseColor, uRidgeColor, 0.35 * uIsRidge + 0.22 * wrap) * (0.52 + 1.15 * wrap);
        vec3 base = mix(deepCore, litGarnet, wrap);
        base += uRidgeColor * wrap2 * 0.22;

        // Subtle curved organic sheen streaks on bodice/limbs
        float flowMod = 0.88 + 0.12 * sin(vUv.y * 42.0 + vUv.x * 18.0);
        base *= flowMod;

        // Vivid ruby-crimson Fresnel sheen on ridges & grazing contours
        float fresnel = pow(1.0 - ndv, 2.8);
        float sharpFresnel = pow(1.0 - ndv, 5.0);
        vec3 crimsonEdge = uRimGlintColor * (fresnel * (0.48 + 0.62 * uIsRidge) + sharpFresnel * 0.65);

        // Dual-lobe liquid lacquer clearcoat reflections!
        float roughPow = mix(180.0, 14.0, uRoughness * uRoughness);
        float specMain = pow(max(dot(N, H), 0.0), roughPow);
        float specCoat = pow(max(dot(N, H), 0.0), 110.0) * uClearcoat;
        float specFill = pow(max(dot(N, H2), 0.0), 34.0) * uClearcoat;

        // Fake crisp studio/neon strip reflections from reflection vector R
        float neonSky = smoothstep(0.05, 0.65, R.y) * smoothstep(-0.2, 0.65, -R.z * 0.5 + abs(R.x) * 0.6);
        float neonStripL = smoothstep(0.72, 0.94, dot(R, normalize(vec3(-0.78, 0.38, 0.50))));
        float neonStripR = smoothstep(0.74, 0.95, dot(R, normalize(vec3(0.75, 0.42, 0.52))));
        vec3 envRefl = (uRimLightColor * neonSky * 0.34
          + vec3(0.72, 0.90, 1.0) * neonStripL * 0.72
          + vec3(1.0, 0.86, 0.88) * neonStripR * 0.45) * (0.28 + 0.72 * fresnel) * uClearcoat;

        vec3 specular = (uKeyColor * specMain * 0.55
          + vec3(0.95, 0.96, 1.0) * specCoat * 1.15
          + uRimLightColor * specFill * 0.55) * (0.35 + 0.65 * smoothstep(-0.25, 0.5, ndl));

        // Cool cyan rain-station backlight rim
        float rimBack = smoothstep(-0.15, 0.82, dot(N, normalize(uRimDir)) * 0.78 + 0.32);
        vec3 coolRim = uRimLightColor * pow(1.0 - ndv, 3.2) * rimBack * 0.58;

        // Ridge edge bright line highlight
        float ridgeCrest = uIsRidge * pow(1.0 - ndv, 1.7) * 0.42;
        vec3 ridgeHighlight = mix(uRimGlintColor, vec3(1.0, 0.65, 0.72), 0.35) * ridgeCrest;

        vec3 finalColor = base + crimsonEdge * 0.65 + ridgeHighlight + specular + envRefl + coolRim;
        // Cinematic shoulder rolloff
        finalColor = finalColor / (finalColor + vec3(0.55)) * 1.48;
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

/**
 * Anisotropic Kajiya-Kay / Marschner-inspired blue-black hair shader
 * with dual specular highlights, root darkening, and feathered strand edges.
 */
export function createVesperHairMaterial(hair: AnatomyHair): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(hair.baseColor) },
      uHighlightColor: { value: new THREE.Color(hair.highlightColor) },
      uSecondaryHighlight: { value: new THREE.Color(hair.secondaryHighlightColor) },
      uGloss: { value: hair.gloss },
      uKeyDir: { value: new THREE.Vector3(0.38, 0.78, 0.52).normalize() },
      uRimDir: { value: new THREE.Vector3(-0.48, 0.42, -0.78).normalize() },
      uSwayTime: { value: 0.0 },
      uSwayAmount: { value: 0.0 },
      uSwayDir: { value: new THREE.Vector2(0, 0) },
      uClayMode: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aTangent;
      attribute float aStrandSeed;
      uniform float uSwayTime;
      uniform float uSwayAmount;
      uniform vec2 uSwayDir;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vTangentW;
      varying vec3 vWorldPos;
      varying float vSeed;

      void main() {
        vUv = uv;
        vSeed = aStrandSeed;
        vec3 pos = position;
        // Soft natural tip sway from head velocity + subtle rainy breeze
        float weight = smoothstep(0.18, 1.0, uv.y);
        float breeze = sin(uSwayTime * 1.9 + aStrandSeed * 6.2831 + uv.y * 2.5) * 0.0028
          + cos(uSwayTime * 3.1 + aStrandSeed * 12.0) * 0.0012;
        pos.x += (breeze + uSwayDir.x * uSwayAmount) * weight * weight;
        pos.z += (breeze * 0.65 + uSwayDir.y * uSwayAmount) * weight * weight;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vTangentW = normalize(mat3(modelMatrix) * aTangent);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uHighlightColor;
      uniform vec3 uSecondaryHighlight;
      uniform float uGloss;
      uniform vec3 uKeyDir;
      uniform vec3 uRimDir;
      uniform float uClayMode;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vTangentW;
      varying vec3 vWorldPos;
      varying float vSeed;

      float kajiyaKay(vec3 T, vec3 H, float power) {
        float tdh = dot(T, H);
        float sinTH = sqrt(max(0.0, 1.0 - tdh * tdh));
        return pow(sinTH, power);
      }

      void main() {
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        vec3 T = normalize(vTangentW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uKeyDir);
        vec3 Lr = normalize(uRimDir);
        vec3 H = normalize(L + V);
        vec3 Hr = normalize(Lr + V);

        // Individual strand fibers across ribbon width (vUv.x)
        float u = vUv.x;
        float v = vUv.y;
        float fibers = 0.52
          + 0.28 * sin(u * 38.0 + vSeed * 19.0)
          + 0.20 * sin(u * 79.0 - vSeed * 31.0);

        // Tapered soft strand edge silhouette (alpha cutout with smooth fringe)
        float tipTaper = 1.0 - smoothstep(0.68, 1.0, v) * 0.85;
        float edgeDist = abs(u - 0.5) * 2.0;
        float strandMask = 1.0 - smoothstep(tipTaper - 0.16, tipTaper + 0.04, edgeDist);
        if (strandMask < 0.06) discard;

        if (uClayMode > 0.5) {
          float d = smoothstep(-0.3, 0.9, dot(N, L));
          gl_FragColor = vec4(vec3(0.45, 0.45, 0.48) * (0.4 + 0.6 * d), 1.0);
          return;
        }

        // Shift tangent along normal for silky dual Kajiya-Kay specular bands on RICH blue-black base!
        float shift1 = (fibers - 0.5) * 0.18 - 0.06;
        float shift2 = (fibers - 0.5) * 0.22 + 0.14;
        vec3 T1 = normalize(T + N * shift1);
        vec3 T2 = normalize(T + N * shift2);

        float spec1 = kajiyaKay(T1, H, 58.0);
        float spec2 = kajiyaKay(T2, H, 180.0);
        float specRim = kajiyaKay(T1, Hr, 42.0);

        float rootAO = mix(0.42, 1.0, smoothstep(0.0, 0.35, v));
        float tipFade = mix(1.0, 1.10, smoothstep(0.58, 0.98, v));
        float wrap = smoothstep(-0.45, 0.9, dot(N, L));

        vec3 base = uBaseColor * (0.58 + 0.95 * wrap) * rootAO * tipFade * (0.72 + 0.38 * fibers);
        vec3 primaryBand = uHighlightColor * spec1 * 0.42 * uGloss * rootAO * (0.45 + 0.55 * fibers);
        vec3 secondaryGlint = uSecondaryHighlight * spec2 * 0.58 * uGloss * (0.4 + 0.6 * wrap);
        vec3 rimBand = uSecondaryHighlight * (specRim * 0.26 + pow(1.0 - max(dot(N, V), 0.0), 3.8) * 0.28) * uGloss;

        vec3 color = base + primaryBand + secondaryGlint + rimBand;
        color = color / (color + vec3(0.45)) * 1.25;
        gl_FragColor = vec4(color, strandMask);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    alphaTest: 0.28,
    depthWrite: true,
  });
}

export function createVesperLashMaterial(color = '#0b0810'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uClayMode: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <skinning_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uClayMode;
      varying vec2 vUv;
      void main() {
        if (uClayMode > 0.5) {
          gl_FragColor = vec4(0.32, 0.32, 0.34, 1.0);
          return;
        }
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}
