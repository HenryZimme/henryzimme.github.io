// Device capability tier, shared by the home page (js/main.js, js/cepheid-engine.js) and the
// project pages (js/astcadence.js). A classic script: PERF is a global that later
// scripts and modules read; load it before them. It is a window property, not a top-level
// const, so a stale cached main.js that still declares its own `const PERF` can shadow it
// instead of failing with "Identifier 'PERF' has already been declared".
// One-time capability calibration from every device signal available. Each
// signal nudges a score; unknown ones (e.g. deviceMemory on Safari) stay
// neutral rather than penalizing. A runtime FPS guard (below) is the safety
// net for when static specs lie, which they do most on the devices we care
// about (iOS/Safari expose neither memory nor a useful GPU string).
window.PERF = (() => {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 0;            // GB; 0 == unknown
  const conn = navigator.connection || {};
  const saveData = !!conn.saveData;
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);

  // GPU class from  WebGL renderer string. The GPU, **not the CPU**, composites
  // the blurred panels over the animating canvas, so it matters most here.
  let gpuWeak = false, gpuStrong = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl') ||
               document.createElement('canvas').getContext('experimental-webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const r = ((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || '').toString();
    gpuWeak   = /swiftshader|llvmpipe|mali-4|mali-t|adreno [1-4]\d\d|powervr/i.test(r);
    gpuStrong = /apple (m\d|a1[4-9]|a2\d)|rtx|radeon rx|adreno (6[5-9]\d|7\d\d)|mali-g7\d/i.test(r);
  } catch (e) {}

  let s = 0;
  s += cores >= 8 ? 2 : cores >= 6 ? 1 : cores <= 2 ? -2 : cores <= 4 ? -1 : 0;
  if (mem) s += mem >= 8 ? 2 : mem >= 6 ? 1 : mem <= 2 ? -2 : mem <= 4 ? -1 : 0;
  if (gpuStrong) s += 2;
  if (gpuWeak) s -= 3;
  if (coarse) s -= 1;                 // phones/tablets: bias conservative
  if (reduce || saveData) s -= 3;

  const tier = s <= -2 ? 0 : s >= 3 ? 2 : 1;   // 0 lite, 1 balanced, 2 full
  return {
    tier, reduce, dpr,
    renderScale: reduce ? Math.min(dpr, 1.5)
      : tier === 0 ? Math.min(dpr, 1.5)
      : tier === 1 ? Math.min(dpr, 2) : dpr,
    meteors: !reduce && tier >= 1,
    backdrop: tier >= 1,
    fps: tier >= 2 ? 30 : tier === 1 ? 26 : 22,
    _dbg: { cores, mem, gpuWeak, gpuStrong, coarse, saveData, score: s },
  };
})();
