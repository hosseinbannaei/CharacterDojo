import * as THREE from 'three';
import type { FaceMaskConfig } from '../schema/characterSchema';

export interface FaceMaskPreset {
  id: string;
  name: string;
  svg: string;
}

export const FACE_MASK_PRESETS: FaceMaskPreset[] = [
  {
    id: 'glowing_eyes',
    name: 'Warden Eyes',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <polygon points="48,108 106,124 94,142 56,130" fill="#ffffff"/>
      <polygon points="208,108 150,124 162,142 200,130" fill="#ffffff"/>
    </svg>`,
  },
  {
    id: 'visor_slit',
    name: 'Cyber Visor',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <polygon points="36,112 128,122 220,112 206,136 128,140 50,136" fill="#ffffff"/>
    </svg>`,
  },
  {
    id: 'hood_shadow',
    name: 'Hooded Assassin',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <path d="M54,116 Q82,106 108,128 Q80,136 54,116 Z" fill="#ffffff"/>
      <path d="M202,116 Q174,106 148,128 Q176,136 202,116 Z" fill="#ffffff"/>
      <polygon points="128,154 118,176 138,176" fill="#ffffff" opacity="0.65"/>
    </svg>`,
  },
  {
    id: 'oni_mask',
    name: 'Oni / Demon',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <polygon points="46,102 108,124 92,136 54,122" fill="#ffffff"/>
      <polygon points="210,102 148,124 164,136 202,122" fill="#ffffff"/>
      <polygon points="74,178 90,152 104,178" fill="#ffffff"/>
      <polygon points="182,178 166,152 152,178" fill="#ffffff"/>
      <rect x="96" y="170" width="64" height="10" rx="2" fill="#ffffff"/>
    </svg>`,
  },
  {
    id: 'arcane_sigil',
    name: 'Arcane Sigil',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <polygon points="128,62 146,102 128,142 110,102" fill="#ffffff"/>
      <circle cx="80" cy="134" r="14" fill="#ffffff"/>
      <circle cx="176" cy="134" r="14" fill="#ffffff"/>
      <polygon points="128,154 148,176 128,198 108,176" fill="none" stroke="#ffffff" stroke-width="8"/>
    </svg>`,
  },
  {
    id: 'cyclops',
    name: 'Mono-Eye',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <circle cx="128" cy="120" r="28" fill="#ffffff"/>
      <rect x="44" y="114" width="168" height="12" rx="6" fill="#ffffff" opacity="0.55"/>
    </svg>`,
  },
  {
    id: 'skull_symbol',
    name: 'Hollow Skull',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="86" cy="118" rx="24" ry="20" fill="#ffffff"/>
      <ellipse cx="170" cy="118" rx="24" ry="20" fill="#ffffff"/>
      <polygon points="128,136 116,158 140,158" fill="#ffffff"/>
      <rect x="88" y="174" width="12" height="22" rx="3" fill="#ffffff"/>
      <rect x="112" y="174" width="12" height="24" rx="3" fill="#ffffff"/>
      <rect x="136" y="174" width="12" height="24" rx="3" fill="#ffffff"/>
      <rect x="160" y="174" width="12" height="22" rx="3" fill="#ffffff"/>
    </svg>`,
  },
  {
    id: 'blank',
    name: 'Faceless (None)',
    svg: `<svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg"></svg>`,
  },
];

export interface FaceMaskController {
  mesh: THREE.Mesh;
  update: (cfg: FaceMaskConfig) => void;
  dispose: () => void;
}

export function createFaceMaskController(): FaceMaskController {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.NearestFilter; // Crisp stylized edges

  // Curved front-facing mask patch that wraps cleanly around low-poly heads
  const geometry = new THREE.CylinderGeometry(
    0.098,
    0.088,
    0.16,
    12,
    4,
    true,
    -Math.PI * 0.34,
    Math.PI * 0.68,
  );
  // Shift geometry back slightly so pivot is at face surface
  geometry.translate(0, 0, -0.075);

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'svg_face_mask';

  let lastSvgKey = '';

  const renderSvgToCanvas = (svgText: string, colorHex: string, emissive: number) => {
    ctx.clearRect(0, 0, 256, 256);
    if (!svgText.trim()) {
      texture.needsUpdate = true;
      return;
    }

    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, 256, 256);
      ctx.drawImage(img, 0, 0, 256, 256);
      URL.revokeObjectURL(url);

      // Tint non-transparent pixels with mask color & emissive boost
      const c = new THREE.Color(colorHex);
      const boost = Math.min(2.0, 0.75 + emissive * 0.65);
      material.color.setRGB(c.r * boost, c.g * boost, c.b * boost);
      texture.needsUpdate = true;
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const update = (cfg: FaceMaskConfig) => {
    const preset = FACE_MASK_PRESETS.find((p) => p.id === cfg.presetId);
    const svg = cfg.customSvg.trim() ? cfg.customSvg : (preset?.svg ?? FACE_MASK_PRESETS[0].svg);

    mesh.visible = cfg.presetId !== 'blank' || Boolean(cfg.customSvg.trim());
    mesh.scale.setScalar(cfg.scale);
    mesh.position.y = cfg.offsetY * 0.25;
    mesh.rotation.z = THREE.MathUtils.degToRad(cfg.tilt);

    const c = new THREE.Color(cfg.color);
    const boost = Math.min(2.2, 0.75 + cfg.emissiveIntensity * 0.65);
    material.color.setRGB(c.r * boost, c.g * boost, c.b * boost);

    const key = `${svg}|${cfg.color}|${cfg.emissiveIntensity}`;
    if (key !== lastSvgKey) {
      lastSvgKey = key;
      renderSvgToCanvas(svg, cfg.color, cfg.emissiveIntensity);
    }
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
    texture.dispose();
  };

  return { mesh, update, dispose };
}
