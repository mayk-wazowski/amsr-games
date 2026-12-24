/** True inside the streaming page (/stream), where viewers see everything. */
export const ON_STAGE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('stage');
