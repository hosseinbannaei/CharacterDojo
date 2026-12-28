import { portraitShader, portraitUniforms } from './portraitShading';
import * as THREE from 'three';
import type { AnatomyLandmarks } from './anatomyBuilder';
import type { AnatomyHair, AnatomyOutfit, AnatomySkin } from './anatomySchema';
import { buildDollFaceTextures } from './dollFaceTexture';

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
 * Lightweight neutral portrait studio PMREM environment map so MeshPhysicalMaterial
 * hair receives soft broad softbox highlights, directional sheen, and cool rim bounce
 * without turning glossy hair pitch black or washing out dark locks.
 */
export function createPortraitStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#2e344b');
  bg.addColorStop(0.38, '#4a5068');
  bg.addColorStop(0.55, '#2b2838');
  bg.addColorStop(1.0, '#181420');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const key = ctx.createRadialGradient(w * 0.36, h * 0.26, 2, w * 0.36, h * 0.26, 54);
  key.addColorStop(0.0, 'rgba(255, 244, 232, 0.96)');
  key.addColorStop(0.42, 'rgba(242, 224, 214, 0.42)');
  key.addColorStop(1.0, 'rgba(242, 224, 214, 0.0)');
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, w, h);

  const topStrip = ctx.createLinearGradient(0, h * 0.06, 0, h * 0.24);
  topStrip.addColorStop(0.0, 'rgba(218, 226, 255, 0.0)');
  topStrip.addColorStop(0.5, 'rgba(218, 226, 255, 0.65)');
  topStrip.addColorStop(1.0, 'rgba(218, 226, 255, 0.0)');
  ctx.fillStyle = topStrip;
  ctx.fillRect(w * 0.12, h * 0.06, w * 0.76, h * 0.18);

  const rim = ctx.createRadialGradient(w * 0.78, h * 0.34, 2, w * 0.78, h * 0.34, 48);
  rim.addColorStop(0.0, 'rgba(182, 200, 255, 0.88)');
  rim.addColorStop(0.45, 'rgba(130, 152, 228, 0.36)');
  rim.addColorStop(1.0, 'rgba(130, 152, 228, 0.0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, w, h);

  const fill = ctx.createRadialGradient(w * 0.14, h * 0.44, 2, w * 0.14, h * 0.44, 44);
  fill.addColorStop(0.0, 'rgba(176, 190, 240, 0.56)');
  fill.addColorStop(1.0, 'rgba(176, 190, 240, 0.0)');
  ctx.fillStyle = fill;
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
 * Stylized Astral Chain-inspired noir skin shader with:
 * - Crushed midnight-indigo shadows & razor-crisp cyan rim lighting
 * - Contact AO (hair-on-forehead, chin-on-neck, collarbone/inner-thigh depth)
 * - Optional razor-sharp 2D illustrated doll face projection (with glowing amber irises!)
 * - Minimal selective dark contour micro-edge (no thick comic outline)
 */
export function createVesperSkinMaterial(
  skin: AnatomySkin,
  landmarks: AnatomyLandmarks,
  options?: { portrait?: { mask: boolean }; faceStyle?: 'doll_2d' | 'sculpted_3d'; noirMood?: number },
): THREE.ShaderMaterial {
  const isDoll2D = (options?.faceStyle ?? 'doll_2d') === 'doll_2d';
  const noirMood = options?.noirMood ?? 0.88;
  const dollBundle = isDoll2D ? buildDollFaceTextures(skin) : null;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...(options?.portrait ? portraitUniforms(landmarks, options.portrait.mask) : {}),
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
      uNoirMood: { value: noirMood },
      uFaceNormalSmooth: { value: 0.42 },
      uCheekBlush: { value: 0.28 },
      uComicShading: { value: 0.38 },
      uIsDoll2D: { value: isDoll2D ? 1.0 : 0.0 },
      uDollFaceTex: { value: dollBundle ? dollBundle.colorMap : null },
      uDollGlowTex: { value: dollBundle ? dollBundle.glowMap : null },
      uEyeGlowIntensity: { value: skin.eyeGlowIntensity },
      uKeyDir: { value: new THREE.Vector3(0.42, 0.72, 0.68).normalize() },
      uKeyColor: { value: new THREE.Color('#fff1e4') },
      uKeyIntensity: { value: 1.22 },
      uFillDir: { value: new THREE.Vector3(-0.68, 0.32, 0.45).normalize() },
      uFillColor: { value: new THREE.Color('#56a8e8') },
      uFillIntensity: { value: 0.36 },
      uRimDir: { value: new THREE.Vector3(-0.48, 0.42, -0.78).normalize() },
      uClayMode: { value: 0.0 },
      uGraphicMode: { value: 0.0 },
      uPainterlySkin: { value: 0.0 },
      uSkinVariant: { value: 1.0 },
      uLitColor: { value: new THREE.Color(skin.baseColor) },
      uShadowColor: { value: new THREE.Color('#c47c72') },
      uBandThreshold: { value: 0.10 },
      uEdgeSharpness: { value: 0.035 },
      uRimAmount: { value: 0.58 },
      uEclipseMode: { value: 0.0 },
      uMonochrome: { value: 0.0 },
      uEyeL: { value: landmarks.eyeL.clone() },
      uEyeR: { value: landmarks.eyeR.clone() },
      uEyeRadius: { value: landmarks.eyeRadius },
      uMouthCenter: { value: landmarks.mouthCenter.clone() },
      uNoseTip: { value: landmarks.noseTip.clone() },
      uChin: { value: landmarks.chin.clone() },
      uHeadCenter: { value: landmarks.headCenter.clone() },
      uNeckBaseY: { value: landmarks.neckBaseY },
      uShoulderY: { value: landmarks.shoulderY },
      uBustY: { value: landmarks.bustY },
      uCrotchY: { value: landmarks.crotchY },
      uHeadCenterY: { value: landmarks.headCenter.y },
    },
    vertexShader: /* glsl */ `
      #include <skinning_pars_vertex>
      attribute vec3 aRestPos;
      attribute vec4 aSkinRegions;
      uniform vec3 uHeadCenter;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vProxyNormalW;
      varying vec3 vRestPos;
      varying vec4 vSkinRegions;

      void main() {
        vRestPos = aRestPos;
        vSkinRegions = aSkinRegions;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * objectNormal);
        vec3 proxyLocal = (aRestPos - uHeadCenter) / vec3(0.088, 0.115, 0.105);
        vProxyNormalW = normalize(mat3(modelMatrix) * normalize(proxyLocal + vec3(0.0, 0.0, 1e-4)));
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
      uniform float uNoirMood;
      uniform float uFaceNormalSmooth;
      uniform float uCheekBlush;
      uniform float uComicShading;
      uniform float uIsDoll2D;
      uniform sampler2D uDollFaceTex;
      uniform sampler2D uDollGlowTex;
      uniform float uEyeGlowIntensity;
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyIntensity;
      uniform vec3 uFillDir;
      uniform vec3 uFillColor;
      uniform float uFillIntensity;
      uniform vec3 uRimDir;
      uniform float uClayMode;
      uniform float uGraphicMode;
      uniform float uPainterlySkin;
      uniform float uSkinVariant;
      uniform vec3 uLitColor;
      uniform vec3 uShadowColor;
      uniform float uBandThreshold;
      uniform float uEdgeSharpness;
      uniform float uRimAmount;
      uniform float uEclipseMode;
      uniform float uMonochrome;
      uniform vec3 uEyeL;
      uniform vec3 uEyeR;
      uniform float uEyeRadius;
      uniform vec3 uMouthCenter;
      uniform vec3 uNoseTip;
      uniform vec3 uChin;
      uniform vec3 uHeadCenter;
      uniform float uNeckBaseY;
      uniform float uShoulderY;
      uniform float uBustY;
      uniform float uCrotchY;
      uniform float uHeadCenterY;

      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vProxyNormalW;
      varying vec3 vRestPos;
      varying vec4 vSkinRegions;

      ${options?.portrait ? portraitShader : ''}
      void main() {
        vec3 Ngeom = normalize(vNormalW);
        vec3 N = Ngeom;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uKeyDir);
        vec3 L2 = normalize(uFillDir);
        vec3 H = normalize(L + V);
        vec3 H2 = normalize(L2 + V);

        vec3 albedo = uBaseColor;
        float localRough = uRoughness;
        float extraSpec = 0.0;
        vec3 faceGlow = vec3(0.0);
        float aoFactor = 1.0;

        if (uClayMode < 0.5) {
          float pX = vRestPos.x;
          float pY = vRestPos.y;
          float pZ = vRestPos.z;
          float absX = abs(pX);
          float eyeY = (uEyeL.y + uEyeR.y) * 0.5;

          // Contact AO: chin-on-neck drop shadow, forehead hair overhang, sternum & inner thigh depth
          float neckShadow = exp(-pow((pY - (uNeckBaseY + 0.025)) / 0.048, 2.0))
            * smoothstep(0.08, 0.0, absX - 0.01) * smoothstep(-0.02, 0.06, pZ);
          float chinDropAO = exp(-pow((pY - (uChin.y - 0.018)) / 0.032, 2.0))
            * exp(-pow(absX / 0.055, 2.0)) * smoothstep(-0.01, 0.05, pZ);
          float hairForeheadAO = smoothstep(eyeY + 0.016, eyeY + 0.058, pY)
            * smoothstep(uHeadCenter.z + 0.01, uHeadCenter.z + 0.065, pZ);
          float thighShadow = smoothstep(0.08, 0.0, absX) * exp(-pow((pY - (uCrotchY - 0.12)) / 0.18, 2.0));
          aoFactor *= (1.0 - 0.24 * neckShadow) * (1.0 - 0.36 * chinDropAO) * (1.0 - 0.32 * hairForeheadAO) * (1.0 - 0.24 * thighShadow);

          // Glossy satin shoulders / collarbones in rainy noir lighting
          float shoulderGloss = exp(-pow((pY - (uShoulderY + 0.015)) / 0.06, 2.0)) * smoothstep(0.03, 0.18, absX);
          localRough = mix(localRough, 0.24, 0.62 * shoulderGloss);

          // Subtle sternum / décolleté warmth
          float chestV = exp(-pow((pY - (uBustY + 0.035)) / 0.08, 2.0)) * exp(-pow(absX / 0.065, 2.0)) * smoothstep(0.02, 0.10, pZ);
          albedo = mix(albedo, uSubsurfaceColor * 1.10, 0.14 * chestV);

          if (uIsDoll2D > 0.5) {
            // Mature anime-doll face proportions: tighter midface, centered eyes, zero edge wrap clipping!
            float halfEyeSep = max(0.022, abs(uEyeL.x - uEyeR.x) * 0.5);
            float faceHalfSpanX = halfEyeSep / 0.185;
            float faceSpanY = max(0.072, (eyeY - uMouthCenter.y) / (0.745 - 0.42) * 0.80);
            float targetEyeY = eyeY - 0.010;
            float faceTopY = targetEyeY + faceSpanY * 0.42;
            float faceBotY = faceTopY - faceSpanY;

            // Gentle angle wrap keeps BOTH eyes crisp, front-facing, and symmetrical across front & 3/4!
            float relZ = pZ - uHeadCenter.z;
            float yaw = atan(pX, max(0.025, relZ));
            float projX = mix(pX, yaw * (uEyeL.z - uHeadCenter.z + 0.015), 0.35);
            float u = 0.5 + projX / (2.0 * faceHalfSpanX);
            float v = (pY - faceBotY) / (faceTopY - faceBotY);

            float frontMask = smoothstep(uHeadCenter.z + 0.016, uHeadCenter.z + 0.052, pZ);
            if (frontMask > 0.01 && u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) {
              vec4 faceSample = texture2D(uDollFaceTex, vec2(u, v));
              float edgeFade = smoothstep(0.02, 0.08, u) * smoothstep(0.98, 0.92, u)
                * smoothstep(0.02, 0.08, v) * smoothstep(0.98, 0.92, v);
              float a = faceSample.a * frontMask * edgeFade;
              albedo = mix(albedo, faceSample.rgb, a);
              // Subtle matte-porcelain contrast with glossy painted lips
              float lipZone = smoothstep(0.32, 0.25, v) * (1.0 - smoothstep(0.18, 0.12, v));
              extraSpec += lipZone * a * uLipGloss * 0.32;
              localRough = mix(localRough, 0.20, lipZone * a * uLipGloss);

              vec3 glowSample = texture2D(uDollGlowTex, vec2(u, v)).rgb;
              faceGlow = glowSample * frontMask * edgeFade * uEyeGlowIntensity * 0.85;
            }
          } else if (${options?.portrait ? 'false' : 'true'}) {
            // Sculpted 3D fallback makeup (when user toggles faceStyle = 'sculpted_3d')
            float noseWarm = exp(-length((vRestPos - uNoseTip) / vec3(0.018, 0.016, 0.02)) * 1.4);
            albedo = mix(albedo, uBlushColor * 1.05, 0.14 * noseWarm);
            float cheekL = exp(-length((vRestPos.xy - vec2(uEyeL.x + 0.016, eyeY - 0.028)) / vec2(0.026, 0.020)));
            float cheekR = exp(-length((vRestPos.xy - vec2(uEyeR.x - 0.016, eyeY - 0.028)) / vec2(0.026, 0.020)));
            float cheekFront = smoothstep(uEyeL.z - 0.03, uEyeL.z + 0.01, pZ);
            albedo = mix(albedo, uBlushColor, 0.22 * (cheekL + cheekR) * cheekFront);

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
            albedo = mix(albedo, uLipColor, lipMask * 0.86);
            localRough = mix(localRough, 0.18, lipMask * uLipGloss);
            extraSpec += lipMask * uLipGloss * 0.38;
          }

          // Landmark-driven malar cheek blush + subtle nose-tip warmth (uCheekBlush)
          float blushAmt = clamp(uCheekBlush, 0.0, 1.0);
          if (blushAmt > 0.001) {
            vec2 malarDiffL = (vRestPos.xy - vec2(uEyeL.x + 0.010, eyeY - 0.026)) / vec2(0.024, 0.016);
            vec2 malarDiffR = (vRestPos.xy - vec2(uEyeR.x - 0.010, eyeY - 0.026)) / vec2(0.024, 0.016);
            float malarL = exp(-dot(malarDiffL, malarDiffL));
            float malarR = exp(-dot(malarDiffR, malarDiffR));
            float malarFront = smoothstep(uEyeL.z - 0.032, uEyeL.z + 0.008, pZ);
            vec3 ntDiff = (vRestPos - uNoseTip) / vec3(0.014, 0.011, 0.016);
            float noseTipWarm = exp(-dot(ntDiff, ntDiff));
            float blushMix = clamp((malarL + malarR) * malarFront * 0.42 + noseTipWarm * 0.22, 0.0, 0.60) * blushAmt;
            albedo = mix(albedo, uBlushColor, blushMix);
          }

          // Delicate crisp crevice darkening strictly at nostril base & lip parting seam
          float nostrilCrevice = exp(-pow((abs(pX - uNoseTip.x) - 0.0065) / 0.0042, 2.0))
            * exp(-pow((pY - (uNoseTip.y - 0.0085)) / 0.0028, 2.0))
            * smoothstep(uNoseTip.z - 0.022, uNoseTip.z - 0.002, pZ);
          float lipSeamCrevice = exp(-pow((pX - uMouthCenter.x) / 0.017, 2.0))
            * exp(-pow((pY - (uMouthCenter.y + 0.0015)) / 0.0022, 2.0))
            * smoothstep(uMouthCenter.z - 0.022, uMouthCenter.z - 0.002, pZ);
          albedo *= (1.0 - 0.16 * nostrilCrevice) * (1.0 - 0.15 * lipSeamCrevice);
        } else {
          albedo = vec3(0.68, 0.67, 0.66);
          localRough = 0.72;
        }

        // Hybrid stylized face normal blend on head region (uFaceNormalSmooth)
        if (uClayMode < 0.5 && uGraphicMode < 0.5 && uPainterlySkin < 0.5) {
          float eyeY_n = (uEyeL.y + uEyeR.y) * 0.5;
          float headMask = smoothstep(uNeckBaseY + 0.015, uNeckBaseY + 0.075, vRestPos.y);
          float relX = abs(vRestPos.x - uHeadCenter.x);
          float relZ = vRestPos.z - uHeadCenter.z;
          float frontFace = smoothstep(0.010, 0.060, relZ) * (1.0 - smoothstep(0.056, 0.088, relX));
          float jawSideKeep = smoothstep(0.042, 0.074, relX)
            * smoothstep(uHeadCenter.y + 0.015, uHeadCenter.y - 0.065, vRestPos.y);
          float noseBridgeSide = exp(-pow((abs(vRestPos.x - uNoseTip.x) - 0.011) / 0.009, 2.0))
            * smoothstep(uNoseTip.y - 0.004, uNoseTip.y + 0.022, vRestPos.y)
            * (1.0 - smoothstep(eyeY_n + 0.004, eyeY_n + 0.020, vRestPos.y))
            * smoothstep(uNoseTip.z - 0.032, uNoseTip.z - 0.004, vRestPos.z);
          float noseUnderKeep = exp(-pow((vRestPos.x - uNoseTip.x) / 0.015, 2.0))
            * exp(-pow((vRestPos.y - (uNoseTip.y - 0.009)) / 0.007, 2.0))
            * smoothstep(uNoseTip.z - 0.030, uNoseTip.z - 0.002, vRestPos.z);
          float noseKeep = clamp(max(noseBridgeSide, noseUnderKeep), 0.0, 1.0);
          float lipLineKeep = exp(-pow((vRestPos.x - uMouthCenter.x) / 0.024, 2.0))
            * exp(-pow((vRestPos.y - (uMouthCenter.y + 0.002)) / 0.0045, 2.0))
            * smoothstep(uMouthCenter.z - 0.026, uMouthCenter.z - 0.002, vRestPos.z);
          float smoothW = clamp(uFaceNormalSmooth, 0.0, 1.0) * headMask * frontFace
            * (1.0 - 0.72 * noseKeep) * (1.0 - 0.78 * jawSideKeep) * (1.0 - 0.68 * lipLineKeep);
          N = normalize(mix(Ngeom, normalize(vProxyNormalW), smoothW));
        }

        // Darker Astral Chain-inspired noir lighting: crisp key, clean hue-shifted shadow!
        float ndl = dot(N, L);
        float ndv = max(dot(Ngeom, V), 0.0);
        if (uClayMode > 0.5) {
          float wrapClay = smoothstep(-0.32, 0.88, ndl);
          float fillClay = smoothstep(-0.42, 0.85, dot(N, L2));
          vec3 clayCol = vec3(0.42, 0.41, 0.40) * (0.22 + 0.78 * wrapClay + 0.14 * fillClay);
          gl_FragColor = vec4(clayCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        if (uPainterlySkin > 0.5) {
          float varB = clamp(uSkinVariant, 0.0, 1.0);
          float warmM = clamp(vSkinRegions.x, 0.0, 1.0);
          float coolM = clamp(vSkinRegions.y, 0.0, 1.0);
          float sheenM = clamp(vSkinRegions.z, 0.0, 1.0);
          float occM = clamp(vSkinRegions.w, 0.0, 1.0);

          vec3 gp = vRestPos * 145.0;
          float gFade = 1.0 - smoothstep(0.45, 1.9, max(length(fwidth(gp)), 1e-4));
          float grain = sin(gp.x + sin(gp.y * 1.13 + gp.z * 0.87))
            * sin(gp.z * 1.07 + cos(gp.x * 0.91 - gp.y)) * mix(0.022, 0.042, varB) * gFade;

          float baseLuma = dot(uLitColor, vec3(0.2126, 0.7152, 0.0722));
          float tintAuth = smoothstep(0.02, 0.18, baseLuma);
          vec3 warmPigment = mix(uLitColor * vec3(1.06, 0.80, 0.80), uSubsurfaceColor, mix(0.24, 0.42, varB));
          vec3 blushTarget = mix(uLitColor * vec3(1.04, 0.56, 0.64), warmPigment, 0.36);
          vec3 coolBounce = mix(uShadowColor, uLitColor * vec3(0.62, 0.58, 0.82), 0.38 + 0.18 * varB);
          vec3 baseTone = mix(uLitColor, blushTarget, warmM * mix(0.22, 0.58, varB) * tintAuth);
          baseTone = mix(baseTone, coolBounce, coolM * mix(0.16, 0.42, varB));
          baseTone *= (1.0 + grain);

          float ndlP = dot(N, L);
          float wrapK = mix(0.28, 0.38, varB);
          float wrapP = clamp((ndlP + wrapK) / (1.0 + wrapK), 0.0, 1.0);
          float litBand = smoothstep(0.0, 1.0, wrapP);
          float wrapFill = clamp((dot(N, L2) + 0.30) / 1.30, 0.0, 1.0);
          float occFactor = 1.0 - occM * mix(0.22, 0.38, varB);

          vec3 shadowAlbedo = mix(baseTone * mix(0.46, 0.32, varB), coolBounce * mix(0.68, 0.54, varB), mix(0.40, 0.72, varB));
          vec3 directKey = uKeyColor * uKeyIntensity * (0.04 + 0.60 * litBand);
          vec3 fillLight = uFillColor * uFillIntensity * wrapFill * mix(0.28, 0.42, varB);
          vec3 hemiP = mix(vec3(0.06, 0.05, 0.10), vec3(0.14, 0.15, 0.22), N.y * 0.5 + 0.5);
          vec3 diffuseP = mix(shadowAlbedo, baseTone, litBand) * occFactor * (directKey + fillLight + hemiP);

          float transP = exp(-pow((ndlP + 0.06) / 0.28, 2.0)) * (0.28 + 0.72 * warmM);
          vec3 sssTint = mix(baseTone * vec3(1.18, 0.48, 0.42), uSubsurfaceColor, 0.44);
          diffuseP += sssTint * transP * mix(0.09, 0.22, varB) * uKeyIntensity * max(baseLuma, 0.10);

          float regionRough = clamp(mix(uRoughness + 0.18, max(0.24, uRoughness - 0.12), sheenM) - grain * 0.5, 0.22, 0.95);
          float specPowP = mix(72.0, 12.0, regionRough * regionRough);
          float specP = pow(max(dot(N, H), 0.0), specPowP) * mix(0.03, 0.16, sheenM) * (0.55 + 0.45 * varB) * smoothstep(-0.08, 0.50, ndlP);
          float rimBackP = smoothstep(-0.12, 0.85, dot(N, normalize(uRimDir)) * 0.78 + 0.22);
          float rimP = pow(1.0 - ndv, 3.6) * rimBackP * uRimAmount * mix(0.16, 0.34, varB);

          vec3 outP = diffuseP + uKeyColor * specP + uRimColor * rimP;
          ${options?.portrait ? 'outP = shadePortrait(outP, vRestPos);' : ''}
          gl_FragColor = vec4(max(outP, vec3(0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        if (uGraphicMode > 0.5) {
          float aa = max(fwidth(ndl) * 1.45, max(0.018, uEdgeSharpness));
          float band = smoothstep(uBandThreshold - aa, uBandThreshold + aa, ndl);
          vec3 col = mix(uShadowColor, uLitColor, band);
          if (uEclipseMode < 0.5 && uMonochrome < 0.01) {
            float warmM = clamp(vSkinRegions.x, 0.0, 1.0);
            float coolM = clamp(vSkinRegions.y, 0.0, 1.0);
            float sheenM = clamp(vSkinRegions.z, 0.0, 1.0);

            vec3 gp = vRestPos * 145.0;
            float gFade = 1.0 - smoothstep(0.45, 1.9, max(length(fwidth(gp)), 1e-4));
            float grain = sin(gp.x + sin(gp.y * 1.13 + gp.z * 0.87))
              * sin(gp.z * 1.07 + cos(gp.x * 0.91 - gp.y)) * 0.018 * gFade;

            vec3 litTint = mix(uLitColor, mix(uLitColor * vec3(1.04, 0.88, 0.86), uSubsurfaceColor, 0.42), warmM * 0.30);
            vec3 shdTint = mix(uShadowColor, uLitColor * vec3(0.62, 0.56, 0.68), 0.34);
            shdTint = mix(shdTint, shdTint * vec3(0.88, 0.90, 1.06), coolM * 0.34);
            col = mix(shdTint, litTint, band) * (1.0 + grain);

            float transG = exp(-pow((ndl - uBandThreshold + 0.04) / 0.16, 2.0)) * (0.28 + 0.72 * warmM);
            col += mix(uSubsurfaceColor, litTint, 0.48) * transG * 0.11;

            float regionRough = clamp(mix(uRoughness + 0.12, max(0.24, uRoughness - 0.12), sheenM), 0.22, 0.95);
            float specPowG = mix(48.0, 14.0, regionRough * regionRough);
            float specG = pow(max(dot(N, H), 0.0), specPowG) * (0.02 + 0.07 * sheenM) * band;
            col += uKeyColor * specG;
          }
          float rimBack = smoothstep(-0.10, 0.72, dot(N, normalize(uRimDir)) * 0.8 + 0.35);
          float rimEdge = smoothstep(0.64, 0.82, 1.0 - ndv) * rimBack;
          col += uRimColor * rimEdge * uRimAmount * (uEclipseMode > 0.5 ? 0.62 : 0.36);
          if (uEclipseMode > 0.5) {
            float edgePop = smoothstep(0.72, 0.90, 1.0 - ndv) * (0.35 + 0.65 * rimBack);
            col = mix(uShadowColor, uLitColor, band * 0.35) + uRimColor * edgePop * uRimAmount * 0.58;
          }
          if (uMonochrome > 0.01) {
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(col, vec3(luma), uMonochrome);
          }
          ${options?.portrait ? 'col = shadePortrait(col, vRestPos);' : ''}
          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float smoothBias = clamp(uFaceNormalSmooth, 0.0, 1.0);
        float comicAmt = clamp(uComicShading, 0.0, 1.0);
        float softWrap = smoothstep(-0.28 - 0.06 * smoothBias, 0.82 - 0.22 * smoothBias, ndl);
        float cleanerTerm = smoothstep(-0.06, 0.28 - 0.10 * smoothBias, ndl);
        float celBand = mix(softWrap, cleanerTerm, clamp(uStylizedMix * 0.45 + uNoirMood * 0.20 + smoothBias * 0.35, 0.0, 0.92));
        float comicTerm = smoothstep(0.06, 0.22 - 0.12 * comicAmt, ndl);
        celBand = mix(celBand, comicTerm, comicAmt * 0.78);
        float sssBand = exp(-pow((ndl + 0.03) / 0.24, 2.0)) * (1.0 - uClayMode);

        // Clean stylized shadow hue shift: subsurface-warm peach/rose in daylight vs cool slate/indigo in Noir
        vec3 warmShadowShift = mix(uSubsurfaceColor * vec3(1.08, 0.76, 0.74), vec3(0.62, 0.38, 0.40), 0.32);
        vec3 coolShadowShift = mix(vec3(0.11, 0.12, 0.24), uFillColor * vec3(0.32, 0.36, 0.54), 0.30);
        vec3 shadowTint = mix(warmShadowShift, coolShadowShift, clamp(uNoirMood, 0.0, 1.0));
        shadowTint = mix(shadowTint, vec3(0.26, 0.27, 0.30), uClayMode);

        vec3 diffuseKey = uKeyColor * uKeyIntensity * mix(0.24, 1.0, celBand);
        float ndl2 = dot(N, L2);
        vec3 diffuseFill = uFillColor * uFillIntensity * smoothstep(-0.35, 0.85, ndl2) * (1.0 - uNoirMood * 0.28);
        vec3 hemi = mix(vec3(0.06, 0.06, 0.12), vec3(0.20, 0.25, 0.36), N.y * 0.5 + 0.5);

        vec3 lit = albedo * aoFactor * (mix(shadowTint, vec3(1.0), celBand) * (diffuseKey + diffuseFill + hemi + vec3(0.16)));
        lit += mix(uSubsurfaceColor, vec3(1.0, 0.62, 0.56), 0.25) * sssBand * (0.22 + 0.08 * smoothBias) * uKeyIntensity * albedo * (1.0 - uNoirMood * 0.22);

        // Specular satin sheen
        float specPow = mix(128.0, 12.0, localRough * localRough);
        float ndh = max(dot(N, H), 0.0);
        float ndh2 = max(dot(N, H2), 0.0);
        vec3 spec = uKeyColor * pow(ndh, specPow) * (0.28 + extraSpec) * smoothstep(-0.10, 0.45, ndl);
        spec += uFillColor * pow(ndh2, specPow * 0.45) * 0.16 * smoothstep(-0.25, 0.75, ndl2);

        // Razor-crisp Astral Chain cyan Fresnel rim carving silhouette from darkness!
        float rimBack = smoothstep(-0.15, 0.85, dot(-N, L) * 0.35 + dot(N, normalize(uRimDir)) * 0.80 + 0.32);
        float rimMask = pow(1.0 - ndv, mix(3.2, 2.5, uNoirMood)) * (0.38 + 0.62 * rimBack);
        vec3 rim = uRimColor * rimMask * uRimIntensity * mix(0.55, 0.92, uNoirMood) * (1.0 - uClayMode * 0.75);

        // Subtle selective dark silhouette contour micro-edge + comic ink edge
        float microEdge = smoothstep(0.24, 0.05, ndv) * uNoirMood * (1.0 - uClayMode) * 0.28;
        float comicInkEdge = smoothstep(0.28, 0.08, ndv) * (1.0 - uClayMode) * 0.22 * comicAmt;
        vec3 finalColor = mix(lit + spec + rim, vec3(0.02, 0.025, 0.045), max(microEdge, comicInkEdge));

        // Piercing glowing amber 2D eyes pierce cleanly right through dark noir shadows!
        finalColor += faceGlow;

        ${options?.portrait ? 'finalColor = shadePortrait(finalColor, vRestPos);' : ''}
          gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.FrontSide,
  });

  if (dollBundle) {
    mat.userData.dollBundle = dollBundle;
    const origDispose = mat.dispose.bind(mat);
    mat.dispose = () => {
      dollBundle.dispose();
      origDispose();
    };
  }
  return mat;
}

/**
 * High-fidelity glowing amber eye shader (cornea gloss + limbal ring + radial iris fibers + dual catchlights).
 */
export function createVesperEyeMaterial(
  skin: AnatomySkin,
  eyeCenter: THREE.Vector3,
  eyeRadius: number,
  nativePortrait = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIrisInner: { value: new THREE.Color(skin.eyeIrisColor) },
      uIrisOuter: { value: new THREE.Color(skin.eyeIrisOuterColor) },
      uGlowIntensity: { value: skin.eyeGlowIntensity },
      uEyeCenter: { value: eyeCenter.clone() },
      uGaze: { value: new THREE.Vector2() },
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
      uniform vec2 uGaze;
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
        dir.xy -= uGaze * vec2(0.32, 0.20);
        // Project onto front (+Z) eye axis
        float r = length(dir.xy);
        float angle = atan(dir.y, dir.x);
        float front = smoothstep(0.0, 0.25, dir.z);

        // Sclera with realistic upper-lid cast shadow, orbital corner AO & subtle warm caruncle tint
        float lidShadow = smoothstep(${nativePortrait ? '0.08' : '0.32'}, ${nativePortrait ? '0.68' : '0.85'}, dir.y);
        float scleraRimAO = smoothstep(0.46, 0.90, r);
        vec3 scleraBase = mix(vec3(0.92, 0.90, 0.91), vec3(0.84, 0.74, 0.74), scleraRimAO * ${nativePortrait ? '0.45' : '0.18'});
        vec3 sclera = mix(scleraBase, vec3(0.42, 0.36, 0.44), lidShadow * ${nativePortrait ? '0.76' : '0.72'});
        sclera *= (1.0 - scleraRimAO * ${nativePortrait ? '0.24' : '0.08'}) * (0.80 + 0.26 * max(dot(N, normalize(uKeyDir)), 0.0));

        // Iris radial fibers, collarette depth, dark limbal ring & lower-iris caustic bounce
        float irisR = ${nativePortrait ? '0.535' : '0.46'};
        float pupilR = ${nativePortrait ? '0.215' : '0.20'};
        float fibers = 0.5 + 0.5 * sin(angle * 38.0 + hash(floor(angle * 20.0)) * 3.14);
        float fibers2 = 0.5 + 0.5 * cos(angle * 24.0 - r * 16.0);
        float fineFibers = 0.5 + 0.5 * sin(angle * 64.0 + r * 22.0);
        float tIris = smoothstep(pupilR, irisR, r);
        ${nativePortrait ? `
          // Deep, natural jewel-like iris: darker upper dome, rich mid-stroma, luminous lower crescent
          vec3 irisMid = mix(uIrisInner * 1.06, uIrisInner * 0.78, tIris);
          vec3 irisDeep = mix(irisMid, uIrisOuter * 0.96, smoothstep(irisR * 0.60, irisR * 0.98, r));
          float collarette = exp(-pow((r - (pupilR + 0.075)) / 0.055, 2.0));
          irisDeep = mix(irisDeep, uIrisInner * 1.22, collarette * 0.34);
          irisDeep *= 0.80 + 0.30 * fibers * (0.62 + 0.38 * fibers2) + 0.08 * fineFibers;
          // Soft internal caustic crescent in lower iris
          float lowerGlow = smoothstep(0.08, -0.34, dir.y) * (1.0 - tIris * 0.44) * smoothstep(pupilR, pupilR + 0.07, r);
          irisDeep += uIrisInner * lowerGlow * (0.48 + uGlowIntensity * 0.55);
          // Crisp dark limbal ring framing the iris cleanly
          float limbal = exp(-pow((r - (irisR - 0.015)) / 0.044, 2.0));
          irisDeep = mix(irisDeep, uIrisOuter * 0.24, limbal * 0.90);
          // Deep readable pupil with soft antialiased edge
          float pupilMask = 1.0 - smoothstep(pupilR - 0.020, pupilR + 0.018, r);
          vec3 irisColor = mix(irisDeep, vec3(0.018, 0.014, 0.022), pupilMask);
          // Soft upper-eyelid shadow cast over the top of the iris
          float irisLidShadow = smoothstep(0.04, 0.56, dir.y);
          irisColor *= mix(1.0, 0.48, irisLidShadow);
        ` : `
          vec3 amberGlow = mix(uIrisInner * 1.45, uIrisInner * 0.95, tIris);
          amberGlow = mix(amberGlow, uIrisOuter, smoothstep(irisR * 0.68, irisR, r));
          amberGlow *= 0.78 + 0.38 * fibers * (0.65 + 0.35 * fibers2);
          float lowerGlow = smoothstep(0.05, -0.32, dir.y) * (1.0 - tIris * 0.5);
          amberGlow += uIrisInner * lowerGlow * (0.55 + uGlowIntensity * 0.75);
          float limbal = exp(-pow((r - irisR) / 0.038, 2.0));
          amberGlow = mix(amberGlow, uIrisOuter * 0.25, limbal * 0.85);
          float pupilMask = 1.0 - smoothstep(pupilR - 0.025, pupilR + 0.02, r);
          vec3 irisColor = mix(amberGlow, vec3(0.02, 0.01, 0.015), pupilMask);
          irisColor *= mix(1.0, 0.52, lidShadow);
        `}

        float irisMask = (1.0 - smoothstep(irisR - 0.022, irisR + 0.022, r)) * front;
        vec3 eyeColor = mix(sclera, irisColor, irisMask);

        // Wet corneal Fresnel & studio specular catchlights
        vec3 H = normalize(normalize(uKeyDir) + V);
        float corneaFresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0) * front;
        eyeColor += vec3(0.75, 0.85, 0.95) * corneaFresnel * ${nativePortrait ? '0.16' : '0.08'};

        ${nativePortrait ? `
          // Crisp primary upper-left corneal catchlight + delicate secondary lower-right rim glint
          float specKey = smoothstep(0.996, 0.9994, dot(N, H));
          eyeColor += vec3(1.0, 0.98, 0.95) * specKey * 0.42;
          float catchPrimary = 1.0 - smoothstep(0.032, 0.052, length((dir.xy - vec2(-0.18, 0.16)) * vec2(1.0, 1.12)));
          float catchSecondary = 1.0 - smoothstep(0.016, 0.030, length(dir.xy - vec2(0.15, -0.14)));
          eyeColor = mix(eyeColor, vec3(1.0, 0.99, 0.97), catchPrimary * 0.95 * front);
          eyeColor += vec3(0.92, 0.97, 1.0) * catchSecondary * 0.38 * front;
        ` : `
          float catch1 = smoothstep(0.992, 0.9985, dot(N, H));
          vec3 Lc = normalize(vec3(-0.55, 0.35, 0.78));
          vec3 Hc = normalize(Lc + V);
          float catch2 = smoothstep(0.988, 0.996, dot(N, Hc));
          eyeColor += vec3(1.0, 0.97, 0.92) * catch1 * 1.45;
          eyeColor += uRimColor * catch2 * 0.65;
        `}
        // Subtle emissive iris radiance (when user raises Eye Glow Intensity)
        eyeColor += uIrisInner * irisMask * (1.0 - pupilMask) * uGlowIntensity * 0.38;

        gl_FragColor = vec4(eyeColor, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * Glossy dark-oxblood liquid-lacquer clearcoat material for Vesper's bodysuit,
 * sculpted organic ridges, opera gloves, and stiletto boots (Astral Chain noir contrast!).
 */
export function createVesperLacquerMaterial(
  outfit: AnatomyOutfit,
  isRidge = false,
  noirMood = 0.88,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(isRidge ? outfit.ridgeColor : outfit.baseColor) },
      uRidgeColor: { value: new THREE.Color(outfit.ridgeColor) },
      uRimGlintColor: { value: new THREE.Color(outfit.rimGlintColor) },
      uRimLightColor: { value: new THREE.Color('#67e8f9') },
      uRoughness: { value: isRidge ? Math.max(0.05, outfit.roughness * 0.62) : outfit.roughness },
      uClearcoat: { value: outfit.clearcoat },
      uIsRidge: { value: isRidge ? 1.0 : 0.0 },
      uNoirMood: { value: noirMood },
      uKeyDir: { value: new THREE.Vector3(0.45, 0.75, 0.62).normalize() },
      uKeyColor: { value: new THREE.Color('#fff2e8') },
      uFillDir: { value: new THREE.Vector3(-0.72, 0.35, 0.48).normalize() },
      uRimDir: { value: new THREE.Vector3(-0.42, 0.42, -0.84).normalize() },
      uClayMode: { value: 0.0 },
      uGraphicMode: { value: 0.0 },
      uFabricHalftone: { value: 0.0 },
      uEclipseMode: { value: 0.0 },
      uMonochrome: { value: 0.0 },
      uBandThreshold: { value: 0.10 },
      uEdgeSharpness: { value: 0.035 },
      uRimAmount: { value: 0.65 },
      uInkDensity: { value: 0.65 },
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
      uniform float uNoirMood;
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform vec3 uFillDir;
      uniform vec3 uRimDir;
      uniform float uClayMode;
      uniform float uGraphicMode;
      uniform float uFabricHalftone;
      uniform float uEclipseMode;
      uniform float uMonochrome;
      uniform float uBandThreshold;
      uniform float uEdgeSharpness;
      uniform float uRimAmount;
      uniform float uInkDensity;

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
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        if (uGraphicMode > 0.5) {
          float ndlG = dot(N, L);
          float ndvG = max(dot(N, V), 0.0);
          float aa = max(fwidth(ndlG) * 1.2, max(0.010, uEdgeSharpness));
          float band = smoothstep(uBandThreshold - aa, uBandThreshold + aa, ndlG);
          float rimG = smoothstep(0.62, 0.84, 1.0 - ndvG) * smoothstep(-0.1, 0.8, dot(N, normalize(uRimDir)) * 0.8 + 0.35);
          float sharpSpec = smoothstep(0.88, 0.95, max(dot(N, H), 0.0)) * uClearcoat;

          vec3 col;
          if (uEclipseMode > 0.5) {
            col = mix(vec3(0.025, 0.025, 0.032), vec3(0.085, 0.085, 0.10), band * 0.55 + uIsRidge * 0.35);
            col += vec3(0.92, 0.92, 0.96) * (rimG * 0.55 + sharpSpec * 0.65) * uRimAmount;
          } else if (uFabricHalftone > 0.5) {
            // R1 Right Cut Ink: bold solid black masses + crisp halftone midtone bands + sharp white specular slashes!
            vec2 hg = (vWorldPos.xy + vec2(vWorldPos.z * 0.4, 0.0)) * vec2(48.0, 48.0);
            float dotCell = length(fract(hg) - 0.5);
            float midTone = smoothstep(0.18, 0.36, ndlG) * (1.0 - smoothstep(0.58, 0.74, ndlG));
            float htDots = step(dotCell, 0.28 * uInkDensity) * midTone;
            float whiteSlash = step(0.82, max(dot(N, H), 0.0)) * uClearcoat;
            float rimSlash = smoothstep(0.68, 0.80, 1.0 - ndvG) * smoothstep(0.0, 0.65, ndlG + 0.3);
            float inkWhite = clamp(htDots * 0.9 + whiteSlash + rimSlash * 0.85 * uRimAmount + step(0.82, ndlG) * 0.85, 0.0, 1.0);
            col = mix(vec3(0.032, 0.032, 0.038), vec3(0.96, 0.95, 0.93), inkWhite);
          } else {
            // Ink Portrait / Crimson Ink / Neon Rain crisp graphic planes
            vec3 core = uBaseColor * 0.32;
            vec3 litC = mix(uBaseColor, uRidgeColor, 0.32 * uIsRidge + 0.35 * band);
            col = mix(core, litC, band);
            col += uRimGlintColor * sharpSpec * 0.72 + uRimLightColor * rimG * uRimAmount * 0.68;
            col += uRimGlintColor * uIsRidge * 0.36 * band;
          }
          if (uMonochrome > 0.01) {
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(col, vec3(luma), uMonochrome);
          }
          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        float ndl = dot(N, L);
        float ndl2 = dot(N, L2);
        float ndv = max(dot(N, V), 0.0);
        float wrap = smoothstep(-0.36, 0.88, ndl);
        float wrap2 = smoothstep(-0.38, 0.86, ndl2);

        // Darker Astral Chain wet oxblood-noir core -> crisp vivid ruby highlights on raised ridges!
        vec3 deepCore = mix(uBaseColor * vec3(0.38, 0.16, 0.28), vec3(0.035, 0.012, 0.032), uNoirMood * 0.72);
        vec3 litGarnet = mix(uBaseColor, uRidgeColor, 0.48 * uIsRidge + 0.16 * wrap) * (0.42 + 1.05 * wrap);
        vec3 base = mix(deepCore, litGarnet, mix(wrap, smoothstep(-0.10, 0.42, ndl), 0.35 * uNoirMood));
        base += uRidgeColor * wrap2 * (0.14 + 0.12 * uIsRidge);

        // Subtle curved organic sheen streaks
        float flowMod = 0.90 + 0.10 * sin(vUv.y * 38.0 + vUv.x * 16.0);
        base *= flowMod;

        // Sharp crimson Fresnel glint on ridges & grazing contours
        float fresnel = pow(1.0 - ndv, mix(2.8, 2.4, uNoirMood));
        float sharpFresnel = pow(1.0 - ndv, 5.2);
        vec3 crimsonEdge = uRimGlintColor * (fresnel * (0.34 + 0.76 * uIsRidge) + sharpFresnel * 0.82);

        // Dual-lobe wet liquid-lacquer clearcoat reflections
        float roughPow = mix(210.0, 16.0, uRoughness * uRoughness);
        float specMain = pow(max(dot(N, H), 0.0), roughPow);
        float specCoat = pow(max(dot(N, H), 0.0), 130.0) * uClearcoat;
        float specFill = pow(max(dot(N, H2), 0.0), 38.0) * uClearcoat;

        // Crisp cool cyan neon strip reflections matching rainy Astral Chain station!
        float neonSky = smoothstep(0.08, 0.65, R.y) * smoothstep(-0.2, 0.65, -R.z * 0.5 + abs(R.x) * 0.6);
        float neonStripL = smoothstep(0.76, 0.95, dot(R, normalize(vec3(-0.78, 0.38, 0.50))));
        float neonStripR = smoothstep(0.78, 0.95, dot(R, normalize(vec3(0.75, 0.42, 0.52))));
        vec3 envRefl = (uRimLightColor * neonSky * 0.28
          + vec3(0.55, 0.88, 1.0) * neonStripL * 0.82
          + vec3(1.0, 0.74, 0.82) * neonStripR * 0.36) * (0.28 + 0.72 * fresnel) * uClearcoat;

        vec3 specular = (uKeyColor * specMain * 0.55
          + vec3(0.95, 0.97, 1.0) * specCoat * 1.25
          + uRimLightColor * specFill * 0.58) * (0.32 + 0.68 * smoothstep(-0.22, 0.48, ndl));

        // Razor-crisp cyan backlight rim sculpting silhouette out of deep indigo shadow
        float rimBack = smoothstep(-0.15, 0.82, dot(N, normalize(uRimDir)) * 0.80 + 0.34);
        vec3 coolRim = uRimLightColor * pow(1.0 - ndv, mix(3.2, 2.5, uNoirMood)) * rimBack * mix(0.52, 0.96, uNoirMood);

        // Ridge crest bright scarlet rim
        float ridgeCrest = uIsRidge * pow(1.0 - ndv, 1.8) * 0.48;
        vec3 ridgeHighlight = mix(uRimGlintColor, vec3(1.0, 0.55, 0.68), 0.32) * ridgeCrest;

        float microEdge = smoothstep(0.20, 0.04, ndv) * uNoirMood * 0.32;
        vec3 finalColor = mix(base + crimsonEdge * 0.68 + ridgeHighlight + specular + envRefl + coolRim, vec3(0.015, 0.012, 0.03), microEdge);
        gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
  });
}

/**
 * Clean stylized Astral Chain / NieR gradient-wave hair shader!
 * Zero high-frequency stripey strand noise — deep midnight blue-black volume
 * with smooth painterly wave/halo highlight bands & crisp cyan Fresnel rim!
 */
export function createVesperHairMaterial(
  hair: AnatomyHair,
  noirMood = 0.88,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(hair.baseColor) },
      uHighlightColor: { value: new THREE.Color(hair.highlightColor) },
      uSecondaryHighlight: { value: new THREE.Color(hair.secondaryHighlightColor) },
      uGloss: { value: hair.gloss },
      uWaveBands: { value: hair.waveBands ?? 0.9 },
      uNoirMood: { value: noirMood },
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
      uniform float uWaveBands;
      uniform float uNoirMood;
      uniform vec3 uKeyDir;
      uniform vec3 uRimDir;
      uniform float uClayMode;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vTangentW;
      varying vec3 vWorldPos;
      varying float vSeed;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uKeyDir);
        vec3 Lr = normalize(uRimDir);
        float ndl = dot(N, L);
        float ndv = max(dot(N, V), 0.0);
        float v = vUv.y; // 0 root -> 1 tip

        if (uClayMode > 0.5) {
          float d = smoothstep(-0.3, 0.9, ndl);
          gl_FragColor = vec4(vec3(0.42, 0.43, 0.46) * (0.35 + 0.65 * d), 1.0);
          return;
        }

        // Smooth rich velvet midnight blue-black volume gradient (ZERO sky-blue wash, ZERO stripe noise!)
        float rootAO = mix(0.32, 1.0, smoothstep(0.0, 0.34, v));
        float tipLift = smoothstep(0.55, 0.98, v);
        float shadeBand = mix(smoothstep(-0.35, 0.85, ndl), smoothstep(-0.12, 0.48, ndl), 0.45 * uNoirMood);

        vec3 deepRoot = uBaseColor * vec3(0.55, 0.62, 0.88);
        vec3 midIndigo = mix(uBaseColor, uHighlightColor * 0.22, 0.28 + 0.18 * tipLift);
        vec3 bodyTone = mix(deepRoot, midIndigo, shadeBand * rootAO);

        // Clean painted wave / angel-ring halo highlight bands following lock curvature!
        float waveShift = sin(vWorldPos.x * 20.0 + vWorldPos.z * 14.0) * 0.04 + (vSeed - 0.5) * 0.05;
        float band1Center = 0.34 + waveShift;
        float band2Center = 0.62 - waveShift * 0.75;
        float haloWide = exp(-pow((v - band1Center) / 0.12, 2.0)) * smoothstep(0.0, 0.72, ndl + 0.28);
        float haloCrisp = exp(-pow((v - band1Center) / 0.036, 2.0)) * smoothstep(0.18, 0.82, ndl + 0.25);
        float tipGlow = exp(-pow((v - band2Center) / 0.09, 2.0)) * 0.22 * smoothstep(0.1, 0.8, ndv);

        vec3 bandColor = (uHighlightColor * haloWide * 0.34 + uSecondaryHighlight * (haloCrisp * 0.42 + tipGlow))
          * uGloss * uWaveBands * rootAO;

        // Sharp thin cyan-ice Fresnel rim lighting carving the chunky black bob from darkness!
        float rimBack = smoothstep(-0.10, 0.85, dot(N, Lr) * 0.75 + 0.32);
        float rimMask = pow(1.0 - ndv, mix(4.0, 3.3, uNoirMood)) * (0.35 + 0.65 * rimBack);
        vec3 rim = uSecondaryHighlight * rimMask * mix(0.42, 0.88, uNoirMood) * uGloss;

        // Subtle crisp dark contour edge between overlapping locks for graphic clarity
        float lockCrease = smoothstep(0.24, 0.05, ndv) * 0.48 * uNoirMood;
        vec3 color = mix(bodyTone + bandColor + rim, vec3(0.012, 0.016, 0.036), lockCrease);
        gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
  });
}

/**
 * Non-skinned noir & graphic-plane skin shader for the standalone procedural HeadMesh.
 * Blends a low-frequency analytic face oval normal over the front face planes while keeping
 * true geometric normals along the jaw, chin, ears and silhouette, eliminating noisy socket shadows!
 */
export function createVesperHeadSkinMaterial(
  skin: AnatomySkin,
  noirMood = 0.88,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(skin.baseColor) },
      uLitColor: { value: new THREE.Color(skin.baseColor) },
      uShadowColor: { value: new THREE.Color('#c47c72') },
      uSubsurfaceColor: { value: new THREE.Color(skin.subsurfaceColor) },
      uBlushColor: { value: new THREE.Color(skin.blushColor) },
      uRimColor: { value: new THREE.Color(skin.rimColor) },
      uRimIntensity: { value: skin.rimIntensity },
      uRoughness: { value: skin.roughness },
      uStylizedMix: { value: skin.stylizedMix },
      uNoirMood: { value: noirMood },
      uKeyDir: { value: new THREE.Vector3(0.56, 0.40, 0.72).normalize() },
      uKeyColor: { value: new THREE.Color('#fff1e4') },
      uKeyIntensity: { value: 1.22 },
      uFillDir: { value: new THREE.Vector3(-0.68, 0.32, 0.45).normalize() },
      uFillColor: { value: new THREE.Color('#56a8e8') },
      uFillIntensity: { value: 0.36 },
      uRimDir: { value: new THREE.Vector3(-0.48, 0.42, -0.78).normalize() },
      uClayMode: { value: 0.0 },
      uGraphicMode: { value: 0.0 },
      uPainterlySkin: { value: 0.0 },
      uSkinVariant: { value: 1.0 },
      uFacePlaneSimplify: { value: 0.84 },
      uFaceNormalSmooth: { value: 0.42 },
      uCheekBlush: { value: 0.28 },
      uComicShading: { value: 0.38 },
      uBandThreshold: { value: 0.10 },
      uEdgeSharpness: { value: 0.035 },
      uRimAmount: { value: 0.58 },
      uEclipseMode: { value: 0.0 },
      uMonochrome: { value: 0.0 },
      // Live evaluated head-local facial landmarks so painterly shadows stay aligned after sculpting!
      uEyeCenterR: { value: new THREE.Vector3(0.033, -0.003, 0.080) },
      uEyeCenterL: { value: new THREE.Vector3(-0.033, -0.003, 0.080) },
      uEyeHalfSize: { value: new THREE.Vector2(0.014, 0.008) },
      uNoseTipPos: { value: new THREE.Vector3(0.0, -0.036, 0.104) },
      uNoseBasePos: { value: new THREE.Vector3(0.0, -0.046, 0.092) },
      uMouthCenterPos: { value: new THREE.Vector3(0.0, -0.065, 0.100) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSkinRegions;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vOvalNormalW;
      varying vec3 vProxyNormalW;
      varying vec3 vLocalPos;
      varying vec3 vLocalNormal;
      varying vec4 vSkinRegions;
      void main() {
        vLocalPos = position;
        vLocalNormal = normalize(normal);
        vSkinRegions = aSkinRegions;
        vec3 localOval = normalize(vec3(position.x * 1.18, (position.y + 0.005) * 0.55, max(0.055, position.z * 0.85 + 0.085)));
        vec3 localProxy = normalize((position - vec3(0.0, 0.0, 0.01)) / vec3(0.088, 0.115, 0.105) + vec3(0.0, 0.0, 1e-4));
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vOvalNormalW = normalize(mat3(modelMatrix) * localOval);
        vProxyNormalW = normalize(mat3(modelMatrix) * localProxy);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uLitColor;
      uniform vec3 uShadowColor;
      uniform vec3 uSubsurfaceColor;
      uniform vec3 uBlushColor;
      uniform vec3 uRimColor;
      uniform float uRimIntensity;
      uniform float uRoughness;
      uniform float uStylizedMix;
      uniform float uNoirMood;
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyIntensity;
      uniform vec3 uFillDir;
      uniform vec3 uFillColor;
      uniform float uFillIntensity;
      uniform vec3 uRimDir;
      uniform float uClayMode;
      uniform float uGraphicMode;
      uniform float uPainterlySkin;
      uniform float uSkinVariant;
      uniform float uFacePlaneSimplify;
      uniform float uFaceNormalSmooth;
      uniform float uCheekBlush;
      uniform float uComicShading;
      uniform float uBandThreshold;
      uniform float uEdgeSharpness;
      uniform float uRimAmount;
      uniform float uEclipseMode;
      uniform float uMonochrome;
      uniform vec3 uEyeCenterR;
      uniform vec3 uEyeCenterL;
      uniform vec2 uEyeHalfSize;
      uniform vec3 uNoseTipPos;
      uniform vec3 uNoseBasePos;
      uniform vec3 uMouthCenterPos;

      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vOvalNormalW;
      varying vec3 vProxyNormalW;
      varying vec3 vLocalPos;
      varying vec3 vLocalNormal;
      varying vec4 vSkinRegions;

      void main() {
        vec3 Ngeom = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uKeyDir);
        vec3 L2 = normalize(uFillDir);
        vec3 H = normalize(L + V);
        vec3 H2 = normalize(L2 + V);

        if (uClayMode > 0.5) {
          float wrapClay = smoothstep(-0.32, 0.88, dot(Ngeom, L));
          float fillClay = smoothstep(-0.42, 0.85, dot(Ngeom, L2));
          vec3 clayCol = vec3(0.42, 0.41, 0.40) * (0.22 + 0.78 * wrapClay + 0.14 * fillClay);
          gl_FragColor = vec4(clayCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        // Low-frequency analytic face-oval normal transformed consistently in world space!
        // Keeps forehead, bridge and upper cheeks broad & quiet as the head turns in any direction.
        float frontZone = smoothstep(0.025, 0.072, vLocalPos.z)
          * (1.0 - smoothstep(0.052, 0.080, abs(vLocalPos.x)))
          * smoothstep(-0.105, -0.068, vLocalPos.y)
          * (1.0 - smoothstep(0.065, 0.105, vLocalPos.y));
        // Smooth nose-tip keep-out so no crisp normal seam line appears beside the nose
        vec2 noseRel = (vLocalPos.xy - uNoseTipPos.xy) / vec2(0.020, 0.026);
        float noseSideKeep = exp(-dot(noseRel, noseRel)) * smoothstep(uNoseTipPos.z - 0.032, uNoseTipPos.z - 0.004, vLocalPos.z);
        float planeMix = clamp(uFacePlaneSimplify * frontZone * (1.0 - 0.52 * noseSideKeep), 0.0, 0.94);

        vec3 N = normalize(mix(Ngeom, normalize(vOvalNormalW), planeMix));
        float ndl = dot(N, L);
        float ndv = max(dot(Ngeom, V), 0.0);

        if (uPainterlySkin > 0.5 && uClayMode < 0.5) {
          float varB = clamp(uSkinVariant, 0.0, 1.0);
          float warmM = clamp(vSkinRegions.x, 0.0, 1.0);
          float coolM = clamp(vSkinRegions.y, 0.0, 1.0);
          float sheenM = clamp(vSkinRegions.z, 0.0, 1.0);
          float occM = clamp(vSkinRegions.w, 0.0, 1.0);

          vec3 gp = vLocalPos * 145.0;
          float gFade = 1.0 - smoothstep(0.45, 1.9, max(length(fwidth(gp)), 1e-4));
          float grain = sin(gp.x + sin(gp.y * 1.13 + gp.z * 0.87))
            * sin(gp.z * 1.07 + cos(gp.x * 0.91 - gp.y)) * mix(0.020, 0.042, varB) * gFade;

          // Removed random hardcoded freckle dots so Porcelain/Comic/Masc faces stay clean
          float freckle = 0.0;

          // Landmark-tracked smoky upper-lid crease shadow (strictly ABOVE each eye aperture — never a below-eye shelf!)
          float eW = max(0.011, uEyeHalfSize.x * 1.05);
          float eH = max(0.006, uEyeHalfSize.y * 0.95);
          float lidY_R = uEyeCenterR.y + eH * 0.92;
          float lidY_L = uEyeCenterL.y + eH * 0.92;
          float lidShadeR = exp(-pow((vLocalPos.x - uEyeCenterR.x) / (eW * 1.15), 2.0))
            * exp(-pow((vLocalPos.y - lidY_R) / (eH * 1.15), 2.0))
            * smoothstep(uEyeCenterR.y - eH * 0.15, lidY_R, vLocalPos.y)
            * smoothstep(uEyeCenterR.z - 0.028, uEyeCenterR.z - 0.002, vLocalPos.z);
          float lidShadeL = exp(-pow((vLocalPos.x - uEyeCenterL.x) / (eW * 1.15), 2.0))
            * exp(-pow((vLocalPos.y - lidY_L) / (eH * 1.15), 2.0))
            * smoothstep(uEyeCenterL.y - eH * 0.15, lidY_L, vLocalPos.y)
            * smoothstep(uEyeCenterL.z - 0.028, uEyeCenterL.z - 0.002, vLocalPos.z);
          float lidShade = clamp(max(lidShadeR, lidShadeL), 0.0, 1.0);

          // Landmark-tracked rosy nose tip, soft under-nose shadow & gentle under-lip hollow (no harsh vertical lines!)
          float noseTipRosy = exp(-pow((vLocalPos.x - uNoseTipPos.x) / 0.015, 2.0))
            * exp(-pow((vLocalPos.y - uNoseTipPos.y) / 0.012, 2.0))
            * smoothstep(uNoseTipPos.z - 0.024, uNoseTipPos.z - 0.002, vLocalPos.z);
          float underNoseAO = exp(-pow((vLocalPos.x - uNoseBasePos.x) / 0.016, 2.0))
            * exp(-pow((vLocalPos.y - (uNoseBasePos.y - 0.002)) / 0.007, 2.0))
            * smoothstep(uNoseBasePos.z - 0.022, uNoseBasePos.z + 0.002, vLocalPos.z);
          float philtrumY = (uNoseBasePos.y + uMouthCenterPos.y) * 0.5;
          float philtrumAO = exp(-pow((vLocalPos.x - uMouthCenterPos.x) / 0.007, 2.0))
            * exp(-pow((vLocalPos.y - philtrumY) / max(0.006, abs(uNoseBasePos.y - uMouthCenterPos.y) * 0.45), 2.0))
            * smoothstep(uMouthCenterPos.z - 0.022, uMouthCenterPos.z - 0.002, vLocalPos.z);
          float underLipAO = exp(-pow((vLocalPos.x - uMouthCenterPos.x) / 0.020, 2.0))
            * exp(-pow((vLocalPos.y - (uMouthCenterPos.y - 0.016)) / 0.009, 2.0))
            * smoothstep(uMouthCenterPos.z - 0.028, uMouthCenterPos.z - 0.004, vLocalPos.z);

          float baseLuma = dot(uLitColor, vec3(0.2126, 0.7152, 0.0722));
          float tintAuth = smoothstep(0.02, 0.18, baseLuma);
          vec3 warmPigment = mix(uLitColor * vec3(1.06, 0.80, 0.80), uSubsurfaceColor, mix(0.24, 0.42, varB));
          vec3 blushTarget = mix(uLitColor * vec3(1.04, 0.56, 0.64), warmPigment, 0.36);
          vec3 coolBounce = mix(uShadowColor, uLitColor * vec3(0.62, 0.58, 0.82), 0.38 + 0.18 * varB);
          vec3 baseTone = mix(uLitColor, blushTarget, warmM * mix(0.20, 0.48, varB) * tintAuth);
          baseTone = mix(baseTone, coolBounce, coolM * mix(0.14, 0.36, varB));
          baseTone = mix(baseTone, uLitColor * vec3(1.04, 0.54, 0.62), noseTipRosy * mix(0.20, 0.42, varB) * tintAuth);
          baseTone = mix(baseTone, uLitColor * vec3(0.56, 0.34, 0.44), lidShade * mix(0.18, 0.38, varB) * tintAuth);
          baseTone *= (1.0 + grain - freckle);

          float fringeShade = smoothstep(0.018, 0.060, vLocalPos.y) * smoothstep(0.015, 0.075, vLocalPos.z);
          float occFactor = (1.0 - occM * mix(0.16, 0.28, varB))
            * (1.0 - fringeShade * mix(0.18, 0.30, varB))
            * (1.0 - underNoseAO * mix(0.10, 0.16, varB))
            * (1.0 - philtrumAO * mix(0.03, 0.06, varB))
            * (1.0 - underLipAO * mix(0.12, 0.22, varB));

          float ndlP = dot(N, L);
          float wrapK = mix(0.28, 0.38, varB);
          float wrapP = clamp((ndlP + wrapK) / (1.0 + wrapK), 0.0, 1.0);
          float litBand = smoothstep(0.0, 1.0, wrapP);
          float wrapFill = clamp((dot(N, L2) + 0.30) / 1.30, 0.0, 1.0);

          vec3 shadowAlbedo = mix(baseTone * mix(0.46, 0.32, varB), coolBounce * mix(0.68, 0.54, varB), mix(0.40, 0.72, varB));
          vec3 directKey = uKeyColor * uKeyIntensity * (0.04 + 0.60 * litBand);
          vec3 fillLight = uFillColor * uFillIntensity * wrapFill * mix(0.28, 0.42, varB);
          vec3 hemiP = mix(vec3(0.06, 0.05, 0.10), vec3(0.14, 0.15, 0.22), N.y * 0.5 + 0.5);
          vec3 diffuseP = mix(shadowAlbedo, baseTone, litBand) * occFactor * (directKey + fillLight + hemiP);

          float transP = exp(-pow((ndlP + 0.06) / 0.28, 2.0)) * (0.28 + 0.72 * warmM);
          vec3 sssTint = mix(baseTone * vec3(1.18, 0.48, 0.42), uSubsurfaceColor, 0.44);
          diffuseP += sssTint * transP * mix(0.09, 0.22, varB) * uKeyIntensity * max(baseLuma, 0.10);

          float regionRough = clamp(mix(uRoughness + 0.18, max(0.24, uRoughness - 0.12), sheenM) - grain * 0.5, 0.22, 0.95);
          float specPowP = mix(72.0, 12.0, regionRough * regionRough);
          float specP = pow(max(dot(N, H), 0.0), specPowP) * mix(0.03, 0.16, sheenM) * (0.55 + 0.45 * varB) * smoothstep(-0.08, 0.50, ndlP);
          float rimBackP = smoothstep(-0.12, 0.85, dot(Ngeom, normalize(uRimDir)) * 0.78 + 0.22);
          float rimP = pow(1.0 - ndv, 3.6) * rimBackP * uRimAmount * mix(0.16, 0.34, varB);

          vec3 outP = diffuseP + uKeyColor * specP + uRimColor * rimP;
          gl_FragColor = vec4(max(outP, vec3(0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        if (uGraphicMode > 0.5) {
          float aa = max(fwidth(ndl) * 1.35, max(0.008, uEdgeSharpness));
          float band = smoothstep(uBandThreshold - aa, uBandThreshold + aa, ndl);

          // R4 Connected hard-edged fringe -> temple -> cheek shadow mass (responds smoothly to key-light X!)
          // Keeps the central eyes, nose bridge & mouth plane quiet and clean.
          float lx = clamp(L.x, -1.0, 1.0);
          float shadowSide = lx >= 0.0 ? -1.0 : 1.0;
          float keySideStrength = smoothstep(0.04, 0.38, abs(lx));
          // Coordinate along the shadow side of the face (+ = deeper toward shadow temple/cheek)
          float sx = vLocalPos.x * shadowSide;
          float sy = vLocalPos.y;
          // 1) Curved swept fringe overhang across upper forehead connecting seamlessly into temple shadow
          float fringeEdgeY = 0.044 - 0.024 * smoothstep(-0.025, 0.072, sx) - 0.008 * sin(vLocalPos.x * 38.0 + 0.5);
          float fringeField = smoothstep(fringeEdgeY - 0.004, fringeEdgeY + 0.008, sy)
            * smoothstep(0.010, 0.044, vLocalPos.z);
          // 2) Connected swept temple -> cheekbone -> jaw shadow crescent clearly visible inside face frame
          float cheekCurveX = 0.029
            + smoothstep(0.022, -0.018, sy) * 0.014
            - smoothstep(-0.026, -0.072, sy) * 0.010;
          float templeCheekField = smoothstep(cheekCurveX - 0.003, cheekCurveX + 0.005, sx)
            * smoothstep(-0.095, -0.072, sy)
            * (1.0 - smoothstep(0.056, 0.088, sy))
            * smoothstep(0.006, 0.042, vLocalPos.z);
          // Quiet central keep-out around the nose bridge, both irises & under-eye plane
          float underEyeKeep = smoothstep(0.012, 0.024, sx) * (1.0 - smoothstep(0.038, 0.050, sx))
            * smoothstep(-0.006, 0.006, sy) * (1.0 - smoothstep(0.018, 0.028, sy));
          float centerKeep = (1.0 - smoothstep(0.008, 0.022, abs(vLocalPos.x)) * (1.0 - smoothstep(0.026, 0.036, sy)))
            * (1.0 - underEyeKeep * 0.92);
          float graphicShadow = max(fringeField * 0.92, templeCheekField * (0.45 + 0.55 * keySideStrength)) * centerKeep;
          float shadowMask = clamp(max(1.0 - band * 0.95, graphicShadow), 0.0, 1.0);
          float litMask = 1.0 - smoothstep(0.48 - aa * 0.45, 0.48 + aa * 0.45, shadowMask);

          // Restrained crisp under-chin accent (never a dark smudge under the nose!)
          float underChin = smoothstep(-0.090, -0.108, vLocalPos.y) * smoothstep(0.02, 0.07, vLocalPos.z) * (1.0 - litMask * 0.35);
          vec3 col = mix(uShadowColor, uLitColor, litMask);
          if (uEclipseMode < 0.5 && uMonochrome < 0.01) {
            float warmM = clamp(vSkinRegions.x, 0.0, 1.0);
            float coolM = clamp(vSkinRegions.y, 0.0, 1.0);
            float sheenM = clamp(vSkinRegions.z, 0.0, 1.0);

            vec3 gp = vLocalPos * 160.0;
            float gFade = 1.0 - smoothstep(0.55, 2.1, max(length(fwidth(gp)), 1e-4));
            float grain = sin(gp.x + sin(gp.y * 1.13 + gp.z * 0.87))
              * sin(gp.z * 1.07 + cos(gp.x * 0.91 - gp.y)) * 0.022 * gFade;

            vec3 litTint = mix(uLitColor, mix(uLitColor, uSubsurfaceColor, 0.50), warmM * 0.36);
            vec3 shdTint = mix(uShadowColor, uLitColor * vec3(0.68, 0.64, 0.72), 0.32);
            shdTint = mix(shdTint, shdTint * vec3(0.90, 0.93, 1.04), coolM * 0.38);
            col = mix(shdTint, litTint, litMask) * (1.0 + grain);

            float transG = exp(-pow((ndl - uBandThreshold + 0.04) / 0.16, 2.0)) * (0.30 + 0.70 * warmM);
            col += mix(uSubsurfaceColor, litTint, 0.48) * transG * 0.14;

            float regionRough = clamp(mix(uRoughness + 0.10, max(0.20, uRoughness - 0.16), sheenM), 0.18, 0.95);
            float specPowG = mix(48.0, 14.0, regionRough * regionRough);
            float specG = pow(max(dot(N, H), 0.0), specPowG) * (0.02 + 0.10 * sheenM) * litMask;
            col += uKeyColor * specG;
          }
          col = mix(col, uShadowColor * 0.88, underChin * 0.42 * (1.0 - uEclipseMode));

          // Selective crisp rim along jaw/temple contour only
          float rimBack = smoothstep(-0.10, 0.72, dot(Ngeom, normalize(uRimDir)) * 0.8 + 0.35);
          float rimEdge = smoothstep(0.62, 0.82, 1.0 - ndv) * rimBack;
          col += uRimColor * rimEdge * uRimAmount * (uEclipseMode > 0.5 ? 0.58 : 0.42);

          if (uEclipseMode > 0.5) {
            // Keep silhouette rich dark charcoal with subtle edge separation — never flat gray wash
            float jawPop = smoothstep(0.72, 0.90, 1.0 - ndv) * (0.35 + 0.65 * rimBack);
            col = mix(uShadowColor, uLitColor, band * 0.35) + uRimColor * jawPop * uRimAmount * 0.55;
          }

          if (uMonochrome > 0.01) {
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(col, vec3(luma), uMonochrome);
          }
          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        float localRough = max(uRoughness, 0.44);
        float smoothBias = clamp(uFaceNormalSmooth, 0.0, 1.0);
        float comicAmt = clamp(uComicShading, 0.0, 1.0);

        // Hybrid stylized face normal blend (uFaceNormalSmooth: 0 sculpted 3D -> 0.42 semi-flat anime -> 1.0 papercraft flat)
        float relX = abs(vLocalPos.x);
        float frontPlane = smoothstep(0.015, 0.068, vLocalPos.z)
          * (1.0 - smoothstep(0.054, 0.084, relX))
          * smoothstep(-0.105, -0.068, vLocalPos.y)
          * (1.0 - smoothstep(0.065, 0.105, vLocalPos.y));
        float jawSideKeep = smoothstep(0.042, 0.072, relX) * smoothstep(0.010, -0.065, vLocalPos.y);
        float noseBridgeSide = exp(-pow((abs(vLocalPos.x - uNoseTipPos.x) - 0.011) / 0.0085, 2.0))
          * smoothstep(uNoseTipPos.y - 0.004, uNoseTipPos.y + 0.024, vLocalPos.y)
          * (1.0 - smoothstep(uEyeCenterR.y + 0.004, uEyeCenterR.y + 0.018, vLocalPos.y))
          * smoothstep(uNoseTipPos.z - 0.032, uNoseTipPos.z - 0.003, vLocalPos.z);
        float noseUnderKeep = exp(-pow((vLocalPos.x - uNoseBasePos.x) / 0.015, 2.0))
          * exp(-pow((vLocalPos.y - (uNoseBasePos.y - 0.002)) / 0.007, 2.0))
          * smoothstep(uNoseBasePos.z - 0.028, uNoseBasePos.z + 0.002, vLocalPos.z);
        float noseKeepH = clamp(max(noseBridgeSide, noseUnderKeep), 0.0, 1.0);
        float lipLineKeep = exp(-pow((vLocalPos.x - uMouthCenterPos.x) / 0.024, 2.0))
          * exp(-pow((vLocalPos.y - uMouthCenterPos.y) / 0.0045, 2.0))
          * smoothstep(uMouthCenterPos.z - 0.026, uMouthCenterPos.z - 0.002, vLocalPos.z);
        float hybridMix = clamp(smoothBias * frontPlane
          * (1.0 - 0.42 * noseKeepH) * (1.0 - 0.50 * jawSideKeep) * (1.0 - 0.58 * lipLineKeep), 0.0, 0.96);
        vec3 Nface = normalize(mix(Ngeom, normalize(vProxyNormalW), hybridMix));
        float ndlFace = dot(Nface, L);

        // Landmark-driven warm rose-peach malar cheek blush + subtle nose-tip warmth (uCheekBlush)
        vec3 headAlbedo = uBaseColor;
        float blushAmt = clamp(uCheekBlush, 0.0, 1.0);
        if (blushAmt > 0.001) {
          vec2 malarL = (vLocalPos.xy - vec2(uEyeCenterL.x - 0.004, uEyeCenterL.y - 0.022)) / vec2(0.032, 0.022);
          vec2 malarR = (vLocalPos.xy - vec2(uEyeCenterR.x + 0.004, uEyeCenterR.y - 0.022)) / vec2(0.032, 0.022);
          float cheekMask = (exp(-dot(malarL, malarL)) + exp(-dot(malarR, malarR)))
            * smoothstep(uEyeCenterR.z - 0.036, uEyeCenterR.z + 0.004, vLocalPos.z);
          vec2 nt = (vLocalPos.xy - uNoseTipPos.xy) / vec2(0.016, 0.012);
          float noseWarm = exp(-dot(nt, nt)) * smoothstep(uNoseTipPos.z - 0.026, uNoseTipPos.z - 0.001, vLocalPos.z);
          vec3 blushTone = mix(uBlushColor, vec3(0.95, 0.52, 0.50), 0.42);
          headAlbedo = mix(headAlbedo, blushTone, clamp(cheekMask * 0.68 + noseWarm * 0.34, 0.0, 0.78) * blushAmt);
        }

        // Delicate crisp crevice darkening strictly at nostril base & lip parting seam
        float nostrilCrevice = exp(-pow((abs(vLocalPos.x - uNoseBasePos.x) - 0.006) / 0.004, 2.0))
          * exp(-pow((vLocalPos.y - uNoseBasePos.y) / 0.0026, 2.0))
          * smoothstep(uNoseBasePos.z - 0.022, uNoseBasePos.z + 0.002, vLocalPos.z);
        float lipSeamCrevice = exp(-pow((vLocalPos.x - uMouthCenterPos.x) / 0.016, 2.0))
          * exp(-pow((vLocalPos.y - uMouthCenterPos.y) / 0.0020, 2.0))
          * smoothstep(uMouthCenterPos.z - 0.022, uMouthCenterPos.z - 0.002, vLocalPos.z);
        headAlbedo *= (1.0 - 0.16 * nostrilCrevice) * (1.0 - 0.15 * lipSeamCrevice);

        // Crisp comic under-nose cast shadow & under-lip mentolabial shadow band
        float underNoseComic = exp(-pow((vLocalPos.x - uNoseBasePos.x) / 0.0115, 2.0))
          * exp(-pow((vLocalPos.y - (uNoseBasePos.y - 0.0025)) / 0.0038, 2.0))
          * smoothstep(uNoseBasePos.z - 0.020, uNoseBasePos.z + 0.004, vLocalPos.z);
        float underLipComic = exp(-pow((vLocalPos.x - uMouthCenterPos.x) / 0.014, 2.0))
          * exp(-pow((vLocalPos.y - (uMouthCenterPos.y - 0.011)) / 0.0032, 2.0))
          * smoothstep(uMouthCenterPos.z - 0.022, uMouthCenterPos.z - 0.002, vLocalPos.z);
        headAlbedo *= (1.0 - 0.14 * comicAmt * underNoseComic) * (1.0 - 0.15 * comicAmt * underLipComic);

        // Clean stylized shadow hue shift (luminous warm rose-peach in daylight vs lifted cool mauve-slate in Noir)
        float softWrap = smoothstep(-0.30 - 0.06 * smoothBias, 0.84 - 0.22 * smoothBias, ndlFace);
        float cleanerTerm = smoothstep(-0.08, 0.28 - 0.10 * smoothBias, ndlFace);
        float celBand = mix(softWrap, cleanerTerm, clamp(uStylizedMix * 0.44 + uNoirMood * 0.18 + smoothBias * 0.36, 0.0, 0.92));
        float comicTerm = smoothstep(0.06, 0.22 - 0.12 * comicAmt, ndlFace);
        celBand = mix(celBand, comicTerm, comicAmt * 0.78);
        float sssBand = exp(-pow((ndlFace + 0.02) / 0.28, 2.0));

        vec3 warmShadowShift = mix(uSubsurfaceColor * vec3(1.16, 0.80, 0.78), vec3(0.84, 0.50, 0.52), 0.38);
        vec3 coolShadowShift = mix(vec3(0.30, 0.24, 0.38), uFillColor * vec3(0.46, 0.44, 0.64), 0.28);
        vec3 shadowTint = mix(warmShadowShift, coolShadowShift, clamp(uNoirMood, 0.0, 1.0));
        vec3 diffuseKey = uKeyColor * uKeyIntensity * mix(0.36, 1.0, celBand);
        float ndl2 = dot(Nface, L2);
        vec3 diffuseFill = uFillColor * uFillIntensity * smoothstep(-0.40, 0.85, ndl2) * (1.0 - uNoirMood * 0.16);
        vec3 hemi = mix(vec3(0.16, 0.14, 0.22), vec3(0.28, 0.32, 0.42), Nface.y * 0.5 + 0.5);

        vec3 lit = headAlbedo * (mix(shadowTint, vec3(1.0), celBand) * (diffuseKey + diffuseFill + hemi + vec3(0.18)));
        lit += mix(uSubsurfaceColor, vec3(1.0, 0.62, 0.58), 0.32) * sssBand * (0.30 + 0.10 * smoothBias) * uKeyIntensity * headAlbedo * (1.0 - uNoirMood * 0.18);

        float specPow = mix(128.0, 12.0, localRough * localRough);
        float ndh = max(dot(Nface, H), 0.0);
        vec3 spec = uKeyColor * pow(ndh, specPow) * 0.12 * smoothstep(-0.10, 0.45, ndlFace);

        float rimBack = smoothstep(-0.10, 0.88, dot(-Ngeom, L) * 0.25 + dot(Ngeom, normalize(uRimDir)) * 0.88 + 0.18);
        float rimMask = pow(1.0 - ndv, mix(3.4, 2.9, uNoirMood)) * (0.20 + 0.80 * rimBack);
        vec3 rim = uRimColor * rimMask * uRimIntensity * mix(0.32, 0.58, uNoirMood);

        float microEdge = smoothstep(0.22, 0.05, ndv) * uNoirMood * 0.22;
        float comicInkEdge = smoothstep(0.28, 0.08, ndv) * 0.22 * comicAmt;
        vec3 finalColor = mix(lit + spec + rim, vec3(0.02, 0.025, 0.045), max(microEdge, comicInkEdge));
        gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * Sync key, fill, and rim lighting uniforms on any Vesper skin/head/outfit/hair ShaderMaterial
 * with the active StudioLightingConfig so studio changes visibly light the character!
 */
export function applyStudioLightingToShaderMaterial(
  mat: THREE.ShaderMaterial,
  lighting: {
    keyDir: [number, number, number];
    keyColor: string;
    keyIntensity: number;
    fillDir: [number, number, number];
    fillColor: string;
    fillIntensity: number;
    rimDir: [number, number, number];
    rimColor: string;
    rimIntensity: number;
  },
  isHead = false,
): void {
  const u = mat.uniforms;
  if (u.uKeyDir) (u.uKeyDir.value as THREE.Vector3).set(...lighting.keyDir).normalize();
  if (u.uKeyColor) (u.uKeyColor.value as THREE.Color).set(lighting.keyColor);
  if (u.uKeyIntensity) u.uKeyIntensity.value = Math.min(1.4, lighting.keyIntensity * (isHead ? 0.88 : 0.92));
  if (u.uFillDir) (u.uFillDir.value as THREE.Vector3).set(...lighting.fillDir).normalize();
  if (u.uFillColor) (u.uFillColor.value as THREE.Color).set(lighting.fillColor);
  if (u.uFillIntensity) u.uFillIntensity.value = lighting.fillIntensity * (isHead ? 0.42 : 0.55);
  if (u.uRimDir) (u.uRimDir.value as THREE.Vector3).set(...lighting.rimDir).normalize();
  if (u.uRimLightColor) (u.uRimLightColor.value as THREE.Color).set(lighting.rimColor);
  if (u.uRimColor && !u.uRimLightColor) {
    (u.uRimColor.value as THREE.Color).set(lighting.rimColor);
  }
  if (u.uRimIntensity && isHead) {
    u.uRimIntensity.value = Math.min(1.2, lighting.rimIntensity * 0.55);
  }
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
