/** A phone (not a tablet or a computer): it gets the light files and does less each frame. */
export const PHONE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600;
