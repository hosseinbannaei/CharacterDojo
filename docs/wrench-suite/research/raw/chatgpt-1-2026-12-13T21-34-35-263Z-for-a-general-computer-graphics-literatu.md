# chatgpt-1 consultation

- when: 2026-12-13T21:34:35.265Z
- target: chatgpt-1


## PROMPT

For a general computer graphics literature question, what inexpensive tests distinguish stable cloth simulation from an apparently stable demo? Compare position-based and XPBD fixed-step solvers for pinned cloth, body clearance and reset after teleport. Give practical invariants, at most 180 words.

## ANSWER

ChatGPT said:

An apparently stable cloth demo may conceal constraint drift, collision failures, or timestep sensitivity. Test both PBD and XPBD under identical meshes, fixed timesteps, iteration counts, and collision settings.

Test

Practical invariant

Static hanging cloth

Bounded stretch; negligible residual motion after settling.

Pinned vertices

Pin-position error remains below tolerance indefinitely.

Body clearance

Signed distance stays above the prescribed collision thickness, within tolerance.

Sudden body movement

No persistent penetration or unbounded velocity.

Teleport and reset

Positions, previous positions, velocities, and cached constraint state reset consistently.

Timestep variation

Comparable equilibrium shapes at 30, 60, and 120 Hz.

Iteration variation

Material behavior remains reasonably consistent.

Long-duration simulation

No accumulating drift, NaNs, or energy growth at rest.

PBD vs. XPBD: Traditional PBD exhibits stiffness dependence on timestep and iteration count. XPBD introduces compliance and accumulated constraint multipliers, reducing this dependence, but does not guarantee collision robustness.

Cheap validation: Record maximum strain, pin error, penetration depth, residual velocity, and post-reset recovery time. Test extreme poses and repeated teleports, not just visually pleasing motion.
