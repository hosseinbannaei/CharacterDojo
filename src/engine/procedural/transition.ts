import * as THREE from 'three';

const COVERAGE = /* glsl */ `
  uniform float wrenchCoverage;
  uniform float wrenchReverseCoverage;
  void main() {
    vec2 pixel = floor(gl_FragCoord.xy);
    float sampleValue = fract(dot(pixel, vec2(0.75487766, 0.56984029)));
    if (wrenchReverseCoverage < 0.5 ? sampleValue >= wrenchCoverage : sampleValue < 1.0 - wrenchCoverage) discard;
`;

/** Two complete topologies can share a pose without requiring vertex correspondence. */
export function setProceduralCoverage(group: THREE.Object3D, coverage: number, reverse = false) {
  const materials = new Set<THREE.Material>();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
    else materials.add(object.material);
  });

  for (const material of materials) {
    if (material instanceof THREE.ShaderMaterial) {
      if (!material.uniforms.wrenchCoverage) {
        if (coverage >= 1) continue;
        material.uniforms.wrenchCoverage = { value: 1 };
        material.uniforms.wrenchReverseCoverage = { value: 0 };
        material.fragmentShader = material.fragmentShader.replace(/void main\(\)\s*\{/, COVERAGE);
        material.needsUpdate = true;
      }
      material.uniforms.wrenchCoverage.value = coverage;
      material.uniforms.wrenchReverseCoverage.value = Number(reverse);
    } else {
      if (material.userData.nativeOpacity === undefined) material.userData.nativeOpacity = material.opacity;
      material.opacity = (material.userData.nativeOpacity as number) * coverage;
      const hash = coverage < 1;
      if (material.alphaHash !== hash) {
        material.alphaHash = hash;
        material.needsUpdate = true;
      }
    }
  }
}
