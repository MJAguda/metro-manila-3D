export const { sin, cos, floor, ceil, abs, min, max, hypot, atan2, round, sqrt, exp, PI } = Math;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
