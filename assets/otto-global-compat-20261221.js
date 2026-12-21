// OTTO market compatibility alias for embedded browsers.
if (typeof window !== 'undefined' && typeof window.globalThis === 'undefined') {
  window.globalThis = window;
}
