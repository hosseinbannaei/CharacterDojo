# gemini-1 consultation

- when: 2026-12-13T21:30:00.536Z
- target: gemini-1


## PROMPT

For a general computer graphics question, compare implicit capsule union meshing via marching tetrahedra against a stitched indexed ring cage for animated humanoids. Give concise suggestions for edge cache keys, consistent triangle orientation, skinning interpolation, and inexpensive topology tests. Answer in 200 words.

## ANSWER

MT Capsule Union vs. Stitched Ring Cage
Marching Tetrahedra (MT) on implicit capsule unions guarantees watertight, smooth-blended meshes without manual branching logic, but generates dense, irregular triangles that pinch at joints. Stitched indexed ring cages yield low-poly, animation-ready edge loops aligned to joint axes with clean UVs, though junctions require explicit stitching.

Implementation Suggestions

- Edge cache keys: For MT, bit-pack sorted grid-vertex indices (min(a,b) << 32) | max(a,b)—or (x, y, z, edge_dir)—into a 64-bit key to weld shared vertices. For ring cages, key by sorted endpoint pairs (min(u,v), max(u,v)).

- Consistent triangle orientation: In MT, orient emitted triangles so (v1 - v0) × (v2 - v0) has a positive dot product with the analytic implicit gradient ∇f\nabla f. In ring cages, propagate parallel-transport frames along limbs and wind faces outward from the bone axis.

- Skinning interpolation: Compute smooth-min or inverse-distance weights to the 2–4 nearest capsule segments, normalize them, and use Dual Quaternion Skinning (or LBS with joint-aligned loops) to avoid volume collapse.

- Inexpensive topology tests: Check the Euler characteristic (V−E+F=2V - E + F = 2 for closed genus-0 meshes), verify every undirected edge has exactly two opposite-winding half-edges (manifoldness), and reject degenerate zero-area triangles.
