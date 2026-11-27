export const TIERS = {
  high: { name: 'HIGH', prMax: 1.5, prMin: 1.0, shadows: true, shadowSize: 2048, soft: true, bloom: true, msaa: 4, particles: 1, lights: true },
  medium: { name: 'MEDIUM', prMax: 1.25, prMin: 0.85, shadows: true, shadowSize: 1024, soft: false, bloom: true, msaa: 0, particles: 0.6, lights: false },
  low: { name: 'LOW', prMax: 0.9, prMin: 0.6, shadows: false, shadowSize: 512, soft: false, bloom: false, msaa: 0, particles: 0.4, lights: false },
};
export const ORDER = ['high', 'medium', 'low'];

export function isTouchDevice() {
  const coarse = matchMedia && matchMedia('(pointer: coarse)').matches;
  const ua = navigator.userAgent || '';
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  return !!(coarse || /iPhone|iPad|iPod|Android|Mobile/i.test(ua) || iPadOS || (('ontouchstart' in window) && navigator.maxTouchPoints > 0));
}
