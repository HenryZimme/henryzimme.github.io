    (function() {
      if (window.location.search.indexOf('film') === -1) return;

      // apply film-mode class immediately to suppress layout flash
      document.documentElement.classList.add('film-mode');

      // lock setMode to orbital only
      let _setMode_orig = window.setMode;
      Object.defineProperty(window, 'setMode', {
        set: function(fn) {
          _setMode_orig = fn;
          // wrap: ignore any mode other than orbital
          window._setMode_locked = function(m) { fn('orbital'); };
        },
        get: function() {
          return window._setMode_locked || function() {};
        },
        configurable: true
      });

      // load engine immediately (no IntersectionObserver needed; canvas is visible from frame 1)
      window.addEventListener('DOMContentLoaded', function() {
        let s = document.createElement('script');
        s.src = '/js/cepheid-engine.js?v=81';
        s.dataset.bootJson = '/data/master_data_boot.json';
        s.dataset.fullJson = '/data/master_data.json';
        document.body.appendChild(s);

        // update diag bar: shown only when ?diag is explicitly in the URL
        let diag   = document.getElementById('film-diag');
        let showDiag = window.location.search.indexOf('diag') !== -1;
        let clean  = window.location.search.indexOf('clean')  !== -1;
        if (showDiag && !clean && diag) diag.style.display = 'block';
        if (clean) {
          let wm = document.getElementById('film-watermark');
          if (wm) wm.style.display = 'none';
        }
        function updateDiag() {
          let c = document.getElementById('simCanvas');
          if (!c || !diag || !showDiag || clean) return;
          let dpr = window.devicePixelRatio || 1;
          let w = Math.round(c.width / dpr);
          let h = Math.round(c.height / dpr);
          let onTarget = (Math.round(c.width) === 1920 && Math.round(c.height) === 1080);
          diag.textContent = w + '\u00d7' + h + ' \u00b7 DPR ' + dpr.toFixed(1) + ' \u00b7 ORBITAL \u00b7 ' + (onTarget ? '\u2713 1920\u00d71080' : '1920\u00d71080 target');
          diag.style.color = onTarget ? 'rgba(134,239,172,0.55)' : 'rgba(196,162,88,0.40)';
        }
        setInterval(updateDiag, 500);
        updateDiag();
      });
    })();
  
