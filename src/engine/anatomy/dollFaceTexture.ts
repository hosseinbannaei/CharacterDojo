import * as THREE from 'three';
import type { AnatomySkin } from './anatomySchema';

export interface DollFaceTextureBundle {
  colorMap: THREE.CanvasTexture;
  glowMap: THREE.CanvasTexture;
  dispose(): void;
}

const TEX_SIZE = 1024;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function drawWingedEye(
  ctx: CanvasRenderingContext2D,
  glowCtx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  side: 1 | -1, // +1 = character's left (viewer right, +X), -1 = character's right (viewer left, -X)
  eyeW: number,
  eyeH: number,
  skin: AnatomySkin,
): void {
  const s = side;
  const slit = clamp(skin.expressionSlit, 0, 1);
  const openH = eyeH * (1.0 - slit * 0.36);

  // Subtle smoky cool-plum upper eyelid wash (sets eye into the porcelain doll plane!)
  ctx.save();
  const smokeGrad = ctx.createRadialGradient(
    cx + s * eyeW * 0.12,
    cy - openH * 0.62,
    eyeW * 0.08,
    cx + s * eyeW * 0.10,
    cy - openH * 0.38,
    eyeW * 0.85,
  );
  smokeGrad.addColorStop(0.0, 'rgba(32, 16, 30, 0.56)');
  smokeGrad.addColorStop(0.55, 'rgba(54, 24, 42, 0.24)');
  smokeGrad.addColorStop(1.0, 'rgba(54, 24, 42, 0.0)');
  ctx.fillStyle = smokeGrad;
  ctx.beginPath();
  ctx.ellipse(cx + s * eyeW * 0.08, cy - openH * 0.36, eyeW * 0.88, eyeH * 0.92, s * -0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Eye aperture coordinates (slightly feline upward outer tilt)
  const inX = cx - s * eyeW * 0.50;
  const inY = cy + openH * 0.24;
  const outX = cx + s * eyeW * 0.54;
  const outY = cy - openH * 0.22;

  const upC1X = cx - s * eyeW * 0.20;
  const upC1Y = cy - openH * 0.92;
  const upC2X = cx + s * eyeW * 0.26;
  const upC2Y = cy - openH * 0.98;

  const loC1X = cx - s * eyeW * 0.16;
  const loC1Y = cy + openH * 0.86;
  const loC2X = cx + s * eyeW * 0.28;
  const loC2Y = cy + openH * 0.72;

  // Clip interior sclera/iris/pupil inside crisp almond aperture
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(inX, inY);
  ctx.bezierCurveTo(upC1X, upC1Y, upC2X, upC2Y, outX, outY);
  ctx.bezierCurveTo(loC2X, loC2Y, loC1X, loC1Y, inX, inY);
  ctx.closePath();
  ctx.clip();

  // Soft cool porcelain sclera with subtle upper-lid shadow
  const scleraGrad = ctx.createLinearGradient(cx, cy - openH, cx, cy + openH * 0.9);
  scleraGrad.addColorStop(0.0, '#8d808b');
  scleraGrad.addColorStop(0.28, '#dcd4d8');
  scleraGrad.addColorStop(0.85, '#f2ebee');
  scleraGrad.addColorStop(1.0, '#d8c4cb');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(cx - eyeW, cy - eyeH * 1.4, eyeW * 2, eyeH * 2.8);

  // Inner corner rose tear-duct accent
  const tdGrad = ctx.createRadialGradient(inX, inY, 1, inX, inY, eyeW * 0.16);
  tdGrad.addColorStop(0, 'rgba(155, 58, 72, 0.72)');
  tdGrad.addColorStop(1, 'rgba(155, 58, 72, 0)');
  ctx.fillStyle = tdGrad;
  ctx.beginPath();
  ctx.arc(inX, inY, eyeW * 0.16, 0, Math.PI * 2);
  ctx.fill();

  // Glowing golden-amber iris (shifted slightly inward/upward for piercing confident gaze!)
  const irisX = cx - s * eyeW * 0.02;
  const irisY = cy - openH * 0.02;
  const irisR = eyeH * 0.72;

  const irisCol = new THREE.Color(skin.eyeIrisColor);
  const outerCol = new THREE.Color(skin.eyeIrisOuterColor);
  const brightIris = irisCol.clone().lerp(new THREE.Color('#fff2b2'), 0.42);
  const midHex = `#${irisCol.getHexString()}`;
  const outHex = `#${outerCol.getHexString()}`;
  const brightHex = `#${brightIris.getHexString()}`;

  const irisGrad = ctx.createRadialGradient(irisX, irisY + irisR * 0.28, irisR * 0.08, irisX, irisY, irisR);
  irisGrad.addColorStop(0.0, brightHex);
  irisGrad.addColorStop(0.42, midHex);
  irisGrad.addColorStop(0.82, outHex);
  irisGrad.addColorStop(1.0, '#170804');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.ellipse(irisX, irisY, irisR * 0.96, irisR * 1.04, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle stylized radial iris wedges (clean graphic shimmer, never noisy!)
  ctx.save();
  ctx.translate(irisX, irisY);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 224, 130, 0.22)' : 'rgba(60, 18, 4, 0.18)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, irisR * 0.88, a - 0.07, a + 0.07);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Crisp glowing lower-iris crescent (classic stylized illustrated eye soul!)
  ctx.fillStyle = brightHex;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.ellipse(irisX, irisY + irisR * 0.36, irisR * 0.56, irisR * 0.28, 0, 0, Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1.0;

  // Mirror radiant iris into emissive glow map (clipped to aperture!)
  glowCtx.save();
  glowCtx.beginPath();
  glowCtx.moveTo(inX, inY);
  glowCtx.bezierCurveTo(upC1X, upC1Y, upC2X, upC2Y, outX, outY);
  glowCtx.bezierCurveTo(loC2X, loC2Y, loC1X, loC1Y, inX, inY);
  glowCtx.closePath();
  glowCtx.clip();
  const gGrad = glowCtx.createRadialGradient(irisX, irisY + irisR * 0.22, irisR * 0.08, irisX, irisY, irisR);
  gGrad.addColorStop(0.0, brightHex);
  gGrad.addColorStop(0.62, midHex);
  gGrad.addColorStop(0.90, 'rgba(60, 20, 4, 0.15)');
  gGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  glowCtx.fillStyle = gGrad;
  glowCtx.beginPath();
  glowCtx.ellipse(irisX, irisY, irisR * 0.94, irisR * 1.02, 0, 0, Math.PI * 2);
  glowCtx.fill();
  glowCtx.restore();

  // Soft upper eyelid cast shadow across top of iris + sclera
  const lidShadow = ctx.createLinearGradient(cx, cy - openH * 1.0, cx, cy - openH * 0.05);
  lidShadow.addColorStop(0.0, 'rgba(12, 6, 16, 0.78)');
  lidShadow.addColorStop(0.55, 'rgba(12, 6, 16, 0.32)');
  lidShadow.addColorStop(1.0, 'rgba(12, 6, 16, 0.0)');
  ctx.fillStyle = lidShadow;
  ctx.fillRect(cx - eyeW, cy - openH * 1.2, eyeW * 2, openH * 1.35);

  // Dark crisp pupil (slightly sharp/tall, confident)
  ctx.fillStyle = '#09050c';
  ctx.beginPath();
  ctx.ellipse(irisX, irisY - irisR * 0.04, irisR * 0.34, irisR * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Knock out pupil on glow map so center stays razor-sharp dark!
  glowCtx.save();
  glowCtx.fillStyle = '#000000';
  glowCtx.beginPath();
  glowCtx.ellipse(irisX, irisY - irisR * 0.04, irisR * 0.36, irisR * 0.44, 0, 0, Math.PI * 2);
  glowCtx.fill();
  glowCtx.restore();

  // Sharp dual catchlights (consistent directional light from upper-left viewer side!)
  ctx.fillStyle = 'rgba(255, 253, 248, 0.95)';
  ctx.beginPath();
  ctx.ellipse(irisX - irisR * 0.30, irisY - irisR * 0.34, irisR * 0.19, irisR * 0.14, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(140, 232, 255, 0.78)';
  ctx.beginPath();
  ctx.arc(irisX + irisR * 0.34, irisY + irisR * 0.28, irisR * 0.085, 0, Math.PI * 2);
  ctx.fill();

  // Crisp dark limbal ring around iris edge
  ctx.strokeStyle = 'rgba(14, 6, 10, 0.88)';
  ctx.lineWidth = Math.max(2, eyeH * 0.08);
  ctx.beginPath();
  ctx.ellipse(irisX, irisY, irisR * 0.95, irisR * 1.03, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore(); // end aperture clip

  // Bold graphic winged upper eyeliner & outer lash flick!
  const linerCol = skin.eyelinerColor;
  const wingX = outX + s * eyeW * 0.28;
  const wingY = outY - openH * 0.34;
  ctx.save();
  ctx.globalAlpha = clamp(skin.eyelinerIntensity, 0, 1.25);
  ctx.fillStyle = linerCol;
  ctx.beginPath();
  ctx.moveTo(inX - s * eyeW * 0.03, inY + 2);
  ctx.bezierCurveTo(
    upC1X,
    upC1Y - openH * 0.34,
    upC2X + s * eyeW * 0.06,
    upC2Y - openH * 0.44,
    wingX,
    wingY,
  );
  ctx.bezierCurveTo(
    outX + s * eyeW * 0.10,
    outY + openH * 0.14,
    upC2X,
    upC2Y + openH * 0.06,
    inX,
    inY + 2,
  );
  ctx.closePath();
  ctx.fill();

  // Two crisp stylized outer lash spikes for unmistakable anime-noir polish
  ctx.strokeStyle = linerCol;
  ctx.lineCap = 'round';
  ctx.lineWidth = eyeH * 0.085;
  ctx.beginPath();
  ctx.moveTo(outX - s * eyeW * 0.04, outY - openH * 0.16);
  ctx.quadraticCurveTo(outX + s * eyeW * 0.14, outY - openH * 0.30, wingX + s * eyeW * 0.04, wingY - openH * 0.18);
  ctx.stroke();

  // Subtle double-eyelid crease line (clean graphic ink line!)
  ctx.strokeStyle = 'rgba(26, 14, 24, 0.56)';
  ctx.lineWidth = Math.max(1.8, eyeH * 0.045);
  ctx.beginPath();
  ctx.moveTo(inX + s * eyeW * 0.12, inY - openH * 0.54);
  ctx.bezierCurveTo(
    upC1X,
    upC1Y - openH * 0.62,
    upC2X,
    upC2Y - openH * 0.64,
    outX + s * eyeW * 0.02,
    outY - openH * 0.38,
  );
  ctx.stroke();

  // Delicate outer lower lash accent (never heavy or panda-like!)
  ctx.strokeStyle = 'rgba(16, 8, 18, 0.72)';
  ctx.lineWidth = Math.max(2, eyeH * 0.065);
  ctx.beginPath();
  ctx.moveTo(cx + s * eyeW * 0.06, cy + openH * 0.58);
  ctx.quadraticCurveTo(cx + s * eyeW * 0.34, cy + openH * 0.44, outX + s * eyeW * 0.04, outY + openH * 0.16);
  ctx.stroke();
  ctx.restore();

  // Fierce sleek arched eyebrows (angled low inward, soaring sharply outward!)
  const arch = skin.expressionBrowArch;
  const browInX = inX - s * eyeW * 0.06;
  const browInY = cy - eyeH * (1.28 - arch * 0.24);
  const browPeakX = cx + s * eyeW * 0.30;
  const browPeakY = cy - eyeH * (1.76 + arch * 0.36);
  const browTailX = outX + s * eyeW * 0.30;
  const browTailY = cy - eyeH * (1.42 + arch * 0.16);

  ctx.save();
  ctx.fillStyle = skin.eyebrowColor;
  ctx.beginPath();
  ctx.moveTo(browInX, browInY - eyeH * 0.14);
  ctx.quadraticCurveTo(cx + s * eyeW * 0.02, browPeakY - eyeH * 0.08, browPeakX, browPeakY - eyeH * 0.07);
  ctx.quadraticCurveTo(browPeakX + s * eyeW * 0.18, browPeakY + eyeH * 0.06, browTailX, browTailY);
  ctx.quadraticCurveTo(browPeakX + s * eyeW * 0.12, browPeakY + eyeH * 0.16, browPeakX, browPeakY + eyeH * 0.09);
  ctx.quadraticCurveTo(cx + s * eyeW * 0.02, browPeakY + eyeH * 0.12, browInX, browInY + eyeH * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Generates a razor-sharp 1024x1024 transparent 2D illustrated face overlay +
 * matching amber-iris emissive glow mask for projection onto the smooth doll head.
 * All features update parametrically from AnatomySkin sliders!
 */
export function buildDollFaceTextures(skin: AnatomySkin): DollFaceTextureBundle | null {
  if (typeof document === 'undefined') return null;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = TEX_SIZE;
  colorCanvas.height = TEX_SIZE;
  const ctx = colorCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = TEX_SIZE;
  glowCanvas.height = TEX_SIZE;
  const glowCtx = glowCanvas.getContext('2d')!;
  glowCtx.fillStyle = '#000000';
  glowCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Normalized face layout mapped cleanly to head-local projection box:
  // u in [0..1] maps to [-halfSpanX .. +halfSpanX], v in [0..1] (top->bottom) maps to [eyeY + topPad .. chinY - botPad]
  const cx = TEX_SIZE * 0.5;
  const eyeY = TEX_SIZE * 0.42;
  const eyeSep = TEX_SIZE * 0.185;
  const eyeW = TEX_SIZE * 0.215;
  const eyeH = TEX_SIZE * 0.096;

  // 1. Soft porcelain blush across cheekbones & subtle bridge warmth
  for (const s of [-1, 1] as const) {
    const blush = ctx.createRadialGradient(
      cx + s * eyeSep * 1.15,
      eyeY + TEX_SIZE * 0.12,
      8,
      cx + s * eyeSep * 1.15,
      eyeY + TEX_SIZE * 0.12,
      TEX_SIZE * 0.16,
    );
    const bc = new THREE.Color(skin.blushColor);
    const r = Math.round(bc.r * 255);
    const g = Math.round(bc.g * 255);
    const b = Math.round(bc.b * 255);
    blush.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, 0.28)`);
    blush.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0.0)`);
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(cx + s * eyeSep * 1.15, eyeY + TEX_SIZE * 0.12, TEX_SIZE * 0.17, TEX_SIZE * 0.095, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Crisp illustrated winged amber eyes & fierce arched brows
  drawWingedEye(ctx, glowCtx, cx - eyeSep, eyeY, -1, eyeW, eyeH, skin);
  drawWingedEye(ctx, glowCtx, cx + eyeSep, eyeY, 1, eyeW, eyeH, skin);

  // 3. Minimalist graphic noir nose accent (zero uncanny nostrils!)
  const noseY = TEX_SIZE * 0.615;
  // Subtle angled side-plane shadow triangle (classic Astral Chain / NieR graphic face!)
  const nosePlane = ctx.createLinearGradient(cx - 18, eyeY + 26, cx + 12, noseY);
  nosePlane.addColorStop(0.0, 'rgba(38, 18, 28, 0.0)');
  nosePlane.addColorStop(0.55, 'rgba(38, 18, 28, 0.22)');
  nosePlane.addColorStop(1.0, 'rgba(38, 18, 28, 0.36)');
  ctx.fillStyle = nosePlane;
  ctx.beginPath();
  ctx.moveTo(cx - 2, eyeY + 34);
  ctx.lineTo(cx - 20, noseY - 4);
  ctx.lineTo(cx + 2, noseY + 4);
  ctx.closePath();
  ctx.fill();

  // Razor-crisp under-tip diamond shadow accent
  ctx.fillStyle = 'rgba(26, 10, 18, 0.56)';
  ctx.beginPath();
  ctx.moveTo(cx - 20, noseY - 2);
  ctx.quadraticCurveTo(cx, noseY + 12, cx + 18, noseY - 2);
  ctx.quadraticCurveTo(cx + 1, noseY + 3, cx - 20, noseY - 2);
  ctx.closePath();
  ctx.fill();

  // Tiny soft highlight dot on sleek nose tip
  ctx.fillStyle = 'rgba(255, 240, 232, 0.52)';
  ctx.beginPath();
  ctx.ellipse(cx + 5, noseY - 12, 6, 12, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // 4. Wine-red confident smirk lips
  const mouthY = TEX_SIZE * 0.745;
  const mouthW = TEX_SIZE * 0.106;
  const smirk = clamp(skin.expressionSmile, 0, 1);
  const cornerLiftR = smirk * 14 + 4; // subtle confident asymmetric smirk!
  const cornerLiftL = smirk * 8 + 1;

  const lipCol = new THREE.Color(skin.lipColor);
  const lipUpperHex = `#${lipCol.clone().multiplyScalar(0.88).getHexString()}`;
  const lipLowerHex = `#${lipCol.clone().lerp(new THREE.Color('#c83254'), 0.24).getHexString()}`;

  // Upper lip shape with crisp Cupid's bow
  ctx.fillStyle = lipUpperHex;
  ctx.beginPath();
  ctx.moveTo(cx - mouthW, mouthY - cornerLiftL);
  ctx.quadraticCurveTo(cx - mouthW * 0.45, mouthY - 22, cx - mouthW * 0.18, mouthY - 20);
  ctx.quadraticCurveTo(cx, mouthY - 12, cx + mouthW * 0.18, mouthY - 20);
  ctx.quadraticCurveTo(cx + mouthW * 0.45, mouthY - 22, cx + mouthW, mouthY - cornerLiftR);
  ctx.quadraticCurveTo(cx + mouthW * 0.35, mouthY + 2, cx, mouthY + 5);
  ctx.quadraticCurveTo(cx - mouthW * 0.35, mouthY + 2, cx - mouthW, mouthY - cornerLiftL);
  ctx.closePath();
  ctx.fill();

  // Lower lip shape (softer gradient fading slightly into chin plane)
  const lowerLipGrad = ctx.createLinearGradient(cx, mouthY, cx, mouthY + 34);
  lowerLipGrad.addColorStop(0.0, lipLowerHex);
  lowerLipGrad.addColorStop(0.75, lipUpperHex);
  lowerLipGrad.addColorStop(1.0, 'rgba(60, 12, 24, 0.0)');
  ctx.fillStyle = lowerLipGrad;
  ctx.beginPath();
  ctx.moveTo(cx - mouthW * 0.90, mouthY - cornerLiftL * 0.7);
  ctx.quadraticCurveTo(cx, mouthY + 6, cx + mouthW * 0.90, mouthY - cornerLiftR * 0.7);
  ctx.quadraticCurveTo(cx + mouthW * 0.45, mouthY + 34, cx, mouthY + 36);
  ctx.quadraticCurveTo(cx - mouthW * 0.45, mouthY + 34, cx - mouthW * 0.90, mouthY - cornerLiftL * 0.7);
  ctx.closePath();
  ctx.fill();

  // Crisp dark parting line & confident corner accents
  ctx.strokeStyle = 'rgba(18, 4, 10, 0.90)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - mouthW * 1.04, mouthY - cornerLiftL);
  ctx.quadraticCurveTo(cx - mouthW * 0.32, mouthY + 2, cx, mouthY + 4.5);
  ctx.quadraticCurveTo(cx + mouthW * 0.34, mouthY + 2, cx + mouthW * 1.05, mouthY - cornerLiftR);
  ctx.stroke();

  // Wet wine-lacquer lower lip gloss highlight
  const gloss = clamp(skin.lipGloss, 0, 1.4);
  if (gloss > 0.05) {
    ctx.fillStyle = `rgba(255, 226, 232, ${Math.min(0.85, gloss * 0.56)})`;
    ctx.beginPath();
    ctx.ellipse(cx - 10, mouthY + 17, 26, 6.5, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 244, 248, ${Math.min(0.95, gloss * 0.72)})`;
    ctx.beginPath();
    ctx.ellipse(cx + 18, mouthY + 15, 10, 3.8, 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle graphic lower-lip drop shadow
  const chinShadow = ctx.createRadialGradient(cx, mouthY + 44, 4, cx, mouthY + 44, 42);
  chinShadow.addColorStop(0.0, 'rgba(28, 12, 22, 0.30)');
  chinShadow.addColorStop(1.0, 'rgba(28, 12, 22, 0.0)');
  ctx.fillStyle = chinShadow;
  ctx.beginPath();
  ctx.ellipse(cx, mouthY + 44, 46, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.flipY = true;
  colorMap.anisotropy = 4;
  colorMap.needsUpdate = true;

  const glowMap = new THREE.CanvasTexture(glowCanvas);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  glowMap.flipY = true;
  glowMap.anisotropy = 4;
  glowMap.needsUpdate = true;

  return {
    colorMap,
    glowMap,
    dispose() {
      colorMap.dispose();
      glowMap.dispose();
    },
  };
}
