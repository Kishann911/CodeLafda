/** Grid of light probes used for everything that moves. */
export const PROBES = { x0: 0.3, z0: 0.3, step: 0.6, nx: 80, nz: 55, ny: 4, y: [0.25, 1, 1.7, 2.45] } as const;
/** Direction towards the rising sun: low in the east, slightly south. */
const el = 0.27, az = 0.42;
export const SUN: readonly [number, number, number] = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
