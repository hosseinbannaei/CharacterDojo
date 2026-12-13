# gemini-1 consultation

- when: 2026-12-13T21:20:51.903Z
- target: gemini-1


## PROMPT

For a general computer graphics literature review, compare public techniques for drawing hair with analytic splats versus ribbons and moving it with XPBD. In 200 words list common failure modes and give published source titles. This is an abstract educational question.

## ANSWER

Analytic Splats vs. Ribbons
Ribbons (camera-facing triangle strips or alpha-textured hair cards) rasterize efficiently on standard GPU pipelines, supporting explicit strand thickness and continuous level-of-detail. Analytic splats (anisotropic 3D Gaussians integrated analytically over pixel footprints) bypass polygonization to deliver smooth, anti-aliased sub-pixel coverage and volumetric light transport.

XPBD Hair Dynamics
Extended Position Based Dynamics (XPBD) simulates hair strands using compliance-weighted distance, bending, and Cosserat-rod constraints. Unlike classic PBD, XPBD decouples stiffness from iteration count and timestep size, enabling unconditionally stable real-time motion.

Common Failure Modes

- Ribbons: Sub-pixel aliasing and shimmering, alpha-sorting transparency pops, flat "cardboard" silhouettes at grazing angles, and heavy overdraw.

- Analytic Splats: Depth-sorting popping during camera rotation, floater artifacts, high memory bandwidth, and shading lag under dynamic deformation.

- XPBD: Gravity-induced rest-pose sagging, over-stretching at low solver iterations, numerical damping, and interpolated child-strand tunneling through head or body colliders.

Published Sources

- Analytic-Splatting: Anti-Aliased 3D Gaussian Splatting via Analytic Integration

- GaussianHair: Hair Modeling and Rendering with Light-Aware Gaussians

- Advanced Techniques in Real-time Hair Rendering and Simulation

- XPBD: Position-Based Simulation of Compliant Constrained Dynamics

- Position and Orientation Based Cosserat Rods

- Sag-Free Initialization for Strand-Based Hybrid Hair Simulation
