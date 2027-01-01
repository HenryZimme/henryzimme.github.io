    //  u sgr pulsation engine
    // curves and their sources: data/u_sgr_curves.json
    fetch('/data/u_sgr_curves.json')
      .then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(start_usgr)
      .catch(function(err) { console.error('U Sgr curves:', err); });

    function start_usgr(curves) {
      // config
      var NP           = curves.v_mag.length; // phase points
      var P_PULS_D     = 6.745;  // days (kavka & kopacki 2009; confirmed simbad)
      var PULS_SPEED_S = 4.0;    // wall-clock seconds per full pulsation cycle
      var FPS_CAP      = 40;

      // curves over one cycle; sources are listed in the file
      var V_MAG   = curves.v_mag;
      var TEFF    = curves.teff_k;
      var RV_PULS = curves.rv_kms;
      var R_BW    = curves.radius_rsun;

      // phase correct BW radius by phi=0.5 so that maximum radius roughly corresponds to a dimmer star, instead of a brighter one
      var _sh = 100;
      RV_PULS = RV_PULS.slice(NP - _sh).concat(RV_PULS.slice(0, NP - _sh));
      R_BW    = R_BW.slice(NP - _sh).concat(R_BW.slice(0, NP - _sh));

      // per-phase color: 5300 k = warm gold (#ffb95a), 6200 k = pale yellow-white (#ffe6b4)
      // r=255 throughout; g=185+45*norm, b=90+90*norm where norm=(t-5300)/900
      var COLOR1 = [];
      for (var ci = 0; ci < NP; ci++) {
        var n  = Math.max(0, Math.min(1, (TEFF[ci] - 5300) / 900));
        var gg = Math.round(185 + n * 45);
        var bb = Math.round(90  + n * 90);
        COLOR1.push('#ff' + gg.toString(16).padStart(2,'0') + bb.toString(16).padStart(2,'0'));
      }

      // state
      var puls_time  = 0;
      var last_t     = null;
      var last_frame = 0;

      var v_min = Math.min.apply(null, V_MAG);
      var v_max = Math.max.apply(null, V_MAG);
      var r_min = Math.min.apply(null, R_BW);
      var r_max = Math.max.apply(null, R_BW);
      var rv_min = Math.min.apply(null, RV_PULS);
      var rv_max = Math.max.apply(null, RV_PULS);

      // dom refs
      var canvas     = document.getElementById('usgr-canvas');
      var ctx        = canvas ? canvas.getContext('2d') : null;
      var plot_el    = document.getElementById('usgr-plot');
      var hud_mag    = document.getElementById('usgr-hud-mag');
      var hud_teff   = document.getElementById('usgr-hud-teff');
      var hud_rad    = document.getElementById('usgr-hud-rad');
      var hud_rv     = document.getElementById('usgr-hud-rv');
      var hud_phase  = document.getElementById('usgr-hud-phase');
      var hud_swatch = document.getElementById('usgr-hud-swatch');

      // linear interp across data arrays at arbitrary phase
      function get_state(phi) {
        phi = ((phi % 1) + 1) % 1;
        var fp = phi * (NP - 1);
        var i0 = Math.floor(fp) % NP;
        var i1 = (i0 + 1) % NP;
        var t  = fp - i0;
        return {
          mag:  V_MAG[i0] + (V_MAG[i1] - V_MAG[i0]) * t,
          teff: TEFF[i0]  + (TEFF[i1]  - TEFF[i0])  * t,
          r1:   R_BW[i0]  + (R_BW[i1]  - R_BW[i0])  * t,
          rv:   RV_PULS[i0] + (RV_PULS[i1] - RV_PULS[i0]) * t,
          col:  COLOR1[i0],
        };
      }

      function hex_rgba(hex, a) {
        var r = parseInt(hex.slice(1,3), 16);
        var g = parseInt(hex.slice(3,5), 16);
        var b = parseInt(hex.slice(5,7), 16);
        return 'rgba('+r+','+g+','+b+','+a+')';
      }

      // returns plot box in canvas-space pixels
      function get_plot_rect() {
        if (!plot_el || !canvas) return null;
        var pr = plot_el.getBoundingClientRect();
        var cr = canvas.getBoundingClientRect();
        return { px: pr.left-cr.left, py: pr.top-cr.top, pw: pr.width, ph: pr.height };
      }

      // star disc with bloom glow
      function draw_star(sx, sy, pr, col, brightness) {
        ctx.save();
        var b  = Math.max(0, Math.min(1, brightness));
        var br = pr * 3.5;
        var ba = 0.06 + b * 0.14;
        var g  = ctx.createRadialGradient(sx, sy, pr*0.5, sx, sy, br);
        g.addColorStop(0,   hex_rgba(col, ba));
        g.addColorStop(0.5, hex_rgba(col, ba * 0.35));
        g.addColorStop(1,   'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(sx, sy, br, 0, Math.PI*2); ctx.fill();
        ctx.shadowBlur  = pr * (1.8 + b * 1.2);
        ctx.shadowColor = col;
        ctx.fillStyle   = col;
        ctx.beginPath(); ctx.arc(sx, sy, pr, 0, Math.PI*2); ctx.fill();
        ctx.restore();
      }

      // scrolling light curve with RV curve and radius strip, current phase always centered
      function draw_light_curve(phi) {
        var box = get_plot_rect();
        if (!box) return;
        var px = box.px, py = box.py, pw = box.pw, ph = box.ph;

        //  layout: three stacked panels
        var inset   = 20;
        var gap     = 2;       // gap between panels
        var lc_h    = Math.floor(ph * 0.42);  // LC panel height
        var rv_h    = Math.floor(ph * 0.32);  // RV panel height
        var rad_h   = ph - lc_h - rv_h - gap*2;  // radius panel height

        var lc_py   = py;                         // LC panel top
        var rv_py   = py + lc_h + gap;            // RV panel top
        var rad_py  = py + lc_h + rv_h + gap*2;  // Radius panel top

        var n_pts   = 480, n_cyc = 2;
        var step    = (pw - inset*2) / n_pts;

        ctx.save();

        // PANEL 1: V-band LC

        var pad_top_lc = 20, pad_bot_lc = 36;
        var draw_h_lc  = lc_h - pad_top_lc - pad_bot_lc;
        var mid_mag    = (v_min + v_max) / 2;
        var mag_rng    = v_max - v_min;

        var mag_to_y = function(m) {
          return lc_py + pad_top_lc + draw_h_lc/2 - ((m - mid_mag) * (draw_h_lc / mag_rng) * 0.72);
        };

        // y-axis label
        ctx.save();
        ctx.translate(px + 11, lc_py + pad_top_lc + draw_h_lc/2);
        ctx.rotate(-Math.PI/2);
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = tint('gold', 0.38);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('V mag  \u2191 bright', 0, 0);
        ctx.restore();

        // model curve (gold)
        ctx.beginPath();
        ctx.strokeStyle = '#c4a258';
        ctx.lineWidth = 2; ctx.lineJoin = 'round';
        for (var k = -n_pts/2; k <= n_pts/2; k++) {
          var k_ph = ((phi + k * n_cyc / n_pts) % 1 + 1) % 1;
          var fi   = Math.floor(k_ph * NP) % NP;
          var lx   = px + pw/2 + k * step;
          var ly   = mag_to_y(V_MAG[fi]);
          k === -n_pts/2 ? ctx.moveTo(lx, ly) : ctx.lineTo(lx, ly);
        }
        ctx.stroke();

        // vertical cursor
        ctx.save();
        ctx.strokeStyle = tint('gold', 0.4);
        ctx.shadowBlur = 4; ctx.shadowColor = '#c4a258';
        ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(px + pw/2, lc_py + pad_top_lc);
        ctx.lineTo(px + pw/2, lc_py + lc_h - pad_bot_lc);
        ctx.stroke();
        ctx.restore();

        // header
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = tint('gold', 0.5);
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('V-band light curve \u00B7 pulsation phase', px + inset, lc_py + 6);

        ctx.textAlign = 'right';
        ctx.fillStyle = tint('gold', 0.75);
        ctx.fillText('Berdnikov et al. 2014', px + pw - inset, lc_py + pad_top_lc + 10);
        ctx.fillStyle = tint('gold', 0.45);
        ctx.fillText('P = 6.745 d', px + pw - inset, lc_py + pad_top_lc + 22);

        // y-axis ticks
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        for (var tv = 6.4; tv <= 7.1; tv += 0.2) {
          var tly = mag_to_y(tv);
          if (tly > lc_py + pad_top_lc + 4 && tly < lc_py + lc_h - pad_bot_lc - 4)
            ctx.fillText(tv.toFixed(1), px + inset - 5, tly);
        }

        // x-axis phase labels
        ctx.textBaseline = 'top'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        for (var xp = 0; xp <= 1; xp += 0.25)
          ctx.fillText('\u03C6=' + xp.toFixed(2), px + inset + xp*(pw - inset*2), lc_py + lc_h - pad_bot_lc + 5);

        // divider line
        ctx.strokeStyle = tint('gold', 0.1);
        ctx.lineWidth = 1; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(px, lc_py + lc_h);
        ctx.lineTo(px + pw, lc_py + lc_h);
        ctx.stroke();

        // PANEL 2: RV curve (Hocdé 2026, arXiv:2603.11748)

        var pad_top_rv = 18, pad_bot_rv = 12;
        var draw_h_rv  = rv_h - pad_top_rv - pad_bot_rv;
        var rv_rng = rv_max - rv_min;
        var rv_mid = (rv_min + rv_max) / 2;

        var rv_to_y = function(v) {
          return rv_py + pad_top_rv + draw_h_rv/2 - ((v - rv_mid) / rv_rng * draw_h_rv * 0.85);
        };

        // zero-line (sys velocity)
        ctx.save();
        ctx.strokeStyle = tint('blue', 0.2);
        ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        var y0 = rv_to_y(0);
        ctx.beginPath();
        ctx.moveTo(px + inset, y0);
        ctx.lineTo(px + pw - inset, y0);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // RV curve (blue)
        ctx.beginPath();
        ctx.strokeStyle = '#78a5d2';
        ctx.lineWidth = 2; ctx.lineJoin = 'round';
        for (var rk = -n_pts/2; rk <= n_pts/2; rk++) {
          var rk_ph = ((phi + rk * n_cyc / n_pts) % 1 + 1) % 1;
          var rfi   = Math.floor(rk_ph * NP) % NP;
          var rlx   = px + pw/2 + rk * step;
          var rly   = rv_to_y(RV_PULS[rfi]);
          rk === -n_pts/2 ? ctx.moveTo(rlx, rly) : ctx.lineTo(rlx, rly);
        }
        ctx.stroke();

        // cursor on RV
        ctx.save();
        ctx.strokeStyle = tint('blue', 0.4);
        ctx.shadowBlur = 4; ctx.shadowColor = '#78a5d2';
        ctx.lineWidth = 1; ctx.setLineDash([3,4]);
        ctx.beginPath();
        ctx.moveTo(px + pw/2, rv_py + pad_top_rv);
        ctx.lineTo(px + pw/2, rv_py + rv_h - pad_bot_rv);
        ctx.stroke();
        ctx.restore();

        // header
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = tint('blue', 0.55);
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('Radial velocity \u00B7 Hocde\u0301 et al. 2026', px + inset, rv_py + 4);

        ctx.textAlign = 'right';
        ctx.fillStyle = tint('blue', 0.75);
        var cur_rv = RV_PULS[Math.round(phi * NP) % NP];
        ctx.fillText((cur_rv >= 0 ? '+' : '') + cur_rv.toFixed(1) + ' km/s', px + pw - inset, rv_py + 4);

        // y-axis label
        ctx.save();
        ctx.translate(px + 11, rv_py + pad_top_rv + draw_h_rv/2);
        ctx.rotate(-Math.PI/2);
        ctx.fillStyle = tint('blue', 0.38);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('V\u1d63 (km/s)', 0, 0);
        ctx.restore();

        // y-ticks
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        for (var tv2 = -20; tv2 <= 25; tv2 += 10) {
          var tly2 = rv_to_y(tv2);
          if (tly2 > rv_py + pad_top_rv + 4 && tly2 < rv_py + rv_h - pad_bot_rv - 4)
            ctx.fillText((tv2 > 0 ? '+' : '') + tv2, px + inset - 5, tly2);
        }

        // divider line
        ctx.strokeStyle = tint('blue', 0.08);
        ctx.lineWidth = 1; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(px, rv_py + rv_h);
        ctx.lineTo(px + pw, rv_py + rv_h);
        ctx.stroke();

        // PANEL 3: radius (Baade-Wesselink)

        var r_rng = r_max - r_min;
        var ry = rad_py, rh = rad_h;
        var r_to_y = function(r) { return ry + rh - (r - r_min) / r_rng * rh; };

        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect(px + inset, ry, pw - inset*2, rh);

        ctx.beginPath();
        ctx.strokeStyle = 'rgba(134,239,172,0.75)';
        ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
        for (var rk2 = -n_pts/2; rk2 <= n_pts/2; rk2++) {
          var rk2_ph = ((phi + rk2*n_cyc/n_pts) % 1 + 1) % 1;
          var rfi2   = Math.floor(rk2_ph * NP) % NP;
          var rlx2   = px + pw/2 + rk2 * step;
          var rly2   = r_to_y(R_BW[rfi2]);
          rk2 === -n_pts/2 ? ctx.moveTo(rlx2, rly2) : ctx.lineTo(rlx2, rly2);
        }
        ctx.stroke();

        var cur_r = R_BW[Math.round(phi * NP) % NP];
        ctx.beginPath();
        ctx.arc(px + pw/2, r_to_y(cur_r), 3, 0, Math.PI*2);
        ctx.fillStyle = 'rgba(134,239,172,0.9)'; ctx.fill();

        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = 'rgba(134,239,172,0.55)';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('Radius \u00B7 Baade-Wesselink  (p=1.27, Trahin+2021 P-R)', px + inset + 2, ry + 3);
        ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(134,239,172,0.85)';
        ctx.fillText(cur_r.toFixed(1) + ' R\u2609', px + pw - inset - 2, ry + 3);

        // vertical cursor on radius
        ctx.save();
        ctx.strokeStyle = 'rgba(134,239,172,0.3)';
        ctx.lineWidth = 1; ctx.setLineDash([3,4]);
        ctx.beginPath();
        ctx.moveTo(px + pw/2, ry);
        ctx.lineTo(px + pw/2, ry + rh);
        ctx.stroke();
        ctx.restore();

        ctx.restore();
      }

      // viz flags: set by IntersectionObserver and visibilitychange
      var in_viewport = false;
      var tab_visible = !document.hidden;
      // honor prefers-reduced-motion: start paused; user opts into motion via Play
      var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      var paused = reduce;

      function should_run() { return in_viewport && tab_visible; }

      function maybe_start() {
        if (should_run()) {
          last_t = null;
          requestAnimationFrame(animate);
        }
      }

      // main loop : only runs while canvas is in the viewport and tab is visible
      function animate(now) {
        if (!should_run()) return;
        if (!paused) requestAnimationFrame(animate); // paused: draw one frozen frame, don't loop
        if (now - last_frame < 1000 / FPS_CAP) return;
        last_frame = now;
        if (!ctx) return;

        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var cw  = canvas.width / dpr;
        var ch  = canvas.height / dpr;
        ctx.clearRect(0, 0, cw, ch);

        if (last_t === null) last_t = now;
        var dt = Math.min(now - last_t, 100);
        last_t = now;
        if (paused) dt = 0; // freeze pulsation phase while paused / reduced-motion

        puls_time = (puls_time + (dt / 1000) / PULS_SPEED_S * P_PULS_D) % P_PULS_D;
        var phi = puls_time / P_PULS_D;

        var s          = get_state(phi);
        var brightness = 1 - (s.mag - v_min) / (v_max - v_min);

        // star drawing area: above the plot region
        var box    = get_plot_rect();
        var star_h = box ? box.py - 12 : ch * 0.52;
        var zoom   = (Math.min(cw, star_h) * 0.13) / r_max;
        var pr     = Math.max(3, s.r1 * zoom);

        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, cw, star_h); ctx.clip();
        draw_star(cw / 2, star_h * 0.48, pr, s.col, brightness);
        ctx.restore();

        draw_light_curve(phi);

        // hud
        if (hud_mag)    hud_mag.textContent    = s.mag.toFixed(2);
        if (hud_teff)   hud_teff.textContent   = Math.round(s.teff) + ' K';
        if (hud_rad)    hud_rad.textContent    = s.r1.toFixed(1) + ' R\u2609';
        if (hud_rv)     hud_rv.textContent     = (s.rv >= 0 ? '+' : '') + s.rv.toFixed(1) + ' km/s';
        if (hud_phase)  hud_phase.textContent  = phi.toFixed(3);
        if (hud_swatch) hud_swatch.style.background = s.col;
      }

      function resize() {
        if (!canvas || !ctx) return;
        var dpr  = Math.min(window.devicePixelRatio || 1, 2);
        var rect = canvas.getBoundingClientRect();
        // guard against zero-size during hidden/display:none states
        if (rect.width === 0 || rect.height === 0) return;
        canvas.width  = rect.width  * dpr;
        canvas.height = rect.height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // resizing clears the canvas, and nothing else repaints it while paused
        if (paused) { last_frame = 0; maybe_start(); }
      }

      function init() {
        if (!canvas || !ctx) return;

        // wait for page to fully load before first resize to prevent layout shift
        if (document.readyState === 'complete') {
          resize();
        } else {
          window.addEventListener('load', resize);
        }

        window.addEventListener('resize', function() {
          resize();
          last_t = null;
        });
        // only animate while canvas is visible and tab is in front
        var observer = new IntersectionObserver(function(entries) {
          in_viewport = entries[0].isIntersecting;
          maybe_start();
        }, { threshold: 0.05 });
        observer.observe(canvas);

        document.addEventListener('visibilitychange', function() {
          tab_visible = !document.hidden;
          maybe_start();
        });

        // play/pause control (#2). reduced-motion users start paused and opt in here.
        var playBtn = document.getElementById('usgr-play');
        function sync_play_btn() {
          if (!playBtn) return;
          playBtn.textContent = paused ? '\u25B6 Play' : '\u23F8 Pause';
          playBtn.setAttribute('aria-pressed', paused ? 'false' : 'true');
        }
        if (playBtn) {
          playBtn.addEventListener('click', function() {
            paused = !paused;
            sync_play_btn();
            if (!paused) maybe_start();
          });
        }
        sync_play_btn();
      }

      init();
    }
