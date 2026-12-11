  // Self-contained procedural star field — no stars.json dependency
  (function () {
    const canvas = document.getElementById('star-canvas');
    const ctx    = canvas.getContext('2d');

    const STAR_COUNT   = 320;
    const NAMED_COUNT  = 5; // a few that twinkle gold
    const FRAME_MS     = 1000 / 30;

    let stars = [];
    let W, H;
    let last_t = 0;

    // Deterministic PRNG (mulberry32) for consistent star placement on resize
    function prng(seed) {
      return function () {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }

    function build_stars() {
      const rand = prng(0xDEADBEEF);
      stars = [];

      for (let i = 0; i < STAR_COUNT; i++) {
        const mag = rand();     // 0 = bright, 1 = dim
        const named = i < NAMED_COUNT;
        stars.push({
          x_frac:  rand(),      // fractional position — rebuilt on resize
          y_frac:  rand(),
          size:    named ? 1.5 + rand() * 1.0 : 0.3 + (1 - mag) * 1.4,
          alpha:   named ? 0.85 : 0.12 + (1 - mag) * 0.6,
          phase:   rand() * Math.PI * 2,
          speed:   0.4 + rand() * 0.8,
          named:   named,
          color:   named ? '#c4a258' : (rand() < 0.12 ? '#78a5d2' : '#e2ddd4'),
        });
      }
    }

    function resize() {
      W = canvas.width  = window.innerWidth;
      H = canvas.height = window.innerHeight;
    }

    // reduced-motion users get one static frame instead of the 30fps twinkle
    // loop (same policy as the homepage star renderer)
    let animate = !(
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    function draw(ts) {
      if (animate && ts - last_t < FRAME_MS) { requestAnimationFrame(draw); return; }
      last_t = ts;

      ctx.clearRect(0, 0, W, H);

      const t = ts / 1000;

      for (const s of stars) {
        const twinkle = animate
          ? 0.55 + 0.45 * Math.sin(t * s.speed + s.phase)
          : 0.8; // static, mid-range brightness when motion is reduced
        const a = s.alpha * (s.named ? twinkle : 0.6 + 0.4 * twinkle);

        ctx.beginPath();
        ctx.arc(s.x_frac * W, s.y_frac * H, s.size, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = a;
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      if (animate) requestAnimationFrame(draw);
    }

    build_stars();
    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(draw); // draws frame 0 even when animate === false
  })();
