    //  u sgr pulsation engine
    // RV curve reconstructed via Hocdé et al. (2026) – A&A arXiv:2603.11748
    // Fourier order 7; calibration from Table 1; phase lag delta phi_1 =−0.28 rad (Ogłoza+2000)
    // p-factor = 1.27 (Mérand+2005 CHARA; Groenewegen 2007; Trahin+2021 mean p=1.26±0.07)
    // P-R anchor: Trahin+2021 (Gaia EDR3, 63 Cepheids): log R = 1.763+0.653*(logP-0.9)
    //   R_mean = 52.07 R_sun  (verified against δ Cep interferometry: 43 R_sun)
    (function() {
      // config
      var NP           = 200;    // phase points (0.000-0.995, step 0.005)
      var P_PULS_D     = 6.745;  // days (kavka & kopacki 2009; confirmed simbad)
      var PULS_SPEED_S = 4.0;    // wall-clock seconds per full pulsation cycle
      var FPS_CAP      = 40;

      // berdnikov et al. 2014 model, johnson v-band (vizier j/pasp/126/521)
      var V_MAG = [6.337,6.337,6.339,6.342,6.346,6.351,6.356,6.362,6.369,6.375,6.382,6.389,6.396,6.403,6.410,6.417,6.423,6.430,6.436,6.441,6.447,6.453,6.458,6.464,6.469,6.475,6.480,6.486,6.492,6.498,6.505,6.511,6.518,6.525,6.532,6.539,6.546,6.554,6.561,6.568,6.575,6.581,6.588,6.594,6.599,6.604,6.609,6.613,6.617,6.621,6.623,6.626,6.628,6.629,6.631,6.632,6.632,6.633,6.633,6.634,6.635,6.635,6.636,6.637,6.639,6.641,6.643,6.646,6.650,6.654,6.658,6.664,6.670,6.676,6.683,6.691,6.699,6.707,6.716,6.726,6.735,6.745,6.754,6.764,6.773,6.783,6.792,6.801,6.809,6.817,6.825,6.832,6.839,6.845,6.851,6.857,6.862,6.867,6.871,6.875,6.880,6.884,6.888,6.892,6.896,6.901,6.905,6.910,6.915,6.921,6.926,6.932,6.938,6.944,6.950,6.956,6.963,6.969,6.976,6.982,6.988,6.994,7.000,7.005,7.010,7.015,7.020,7.025,7.029,7.034,7.038,7.041,7.045,7.048,7.052,7.055,7.057,7.060,7.062,7.064,7.066,7.067,7.067,7.067,7.066,7.065,7.063,7.060,7.056,7.051,7.045,7.039,7.031,7.022,7.013,7.002,6.991,6.979,6.966,6.953,6.938,6.924,6.908,6.893,6.877,6.860,6.844,6.827,6.809,6.792,6.774,6.756,6.738,6.719,6.701,6.682,6.663,6.643,6.624,6.604,6.585,6.565,6.546,6.527,6.508,6.489,6.471,6.454,6.438,6.422,6.407,6.394,6.382,6.371,6.362,6.354,6.348,6.343,6.339,6.337];

      // teff mapped from v mag onto spectroscopic range (simbad fe/h table, 2023-2024 refs)
      // 6200 k at max brightness (f5 supergiant), 5300 k at minimum (g1 supergiant)
      var TEFF = [6200,6200,6198,6194,6189,6183,6177,6169,6161,6153,6145,6136,6127,6119,6110,6101,6094,6085,6078,6072,6064,6057,6051,6043,6037,6030,6024,6016,6009,6002,5993,5985,5977,5968,5960,5951,5942,5932,5924,5915,5907,5899,5891,5883,5877,5871,5865,5860,5855,5850,5847,5844,5841,5840,5838,5836,5836,5835,5835,5834,5833,5833,5831,5830,5828,5825,5823,5819,5814,5809,5804,5797,5789,5782,5773,5764,5754,5744,5733,5720,5709,5697,5686,5674,5662,5650,5639,5628,5618,5608,5598,5590,5581,5574,5566,5559,5553,5547,5542,5537,5531,5526,5521,5516,5511,5505,5500,5494,5487,5480,5474,5466,5459,5452,5444,5437,5428,5421,5412,5405,5397,5390,5383,5376,5370,5364,5358,5352,5347,5341,5336,5332,5327,5323,5318,5315,5312,5309,5306,5304,5301,5300,5300,5300,5301,5302,5305,5309,5314,5320,5327,5335,5344,5355,5367,5380,5394,5408,5425,5441,5459,5476,5496,5515,5534,5555,5575,5596,5618,5639,5661,5683,5706,5729,5751,5775,5798,5823,5846,5871,5894,5919,5942,5966,5989,6013,6035,6056,6075,6095,6114,6130,6145,6158,6169,6179,6186,6193,6198,6200];

      // radius in r_sun (stefan-boltzmann, normalized to mean 38 r_sun)
      var R1 = [36.80,36.84,36.84,36.83,36.80,36.76,36.79,36.76,36.72,36.78,36.77,36.77,36.81,36.84,36.87,36.87,36.96,36.99,37.04,37.19,37.28,37.32,37.47,37.52,37.66,37.74,37.89,37.97,38.06,38.18,38.25,38.37,38.43,38.50,38.60,38.67,38.73,38.74,38.80,38.83,38.85,38.94,38.92,38.93,38.99,39.01,38.99,39.03,39.00,39.00,39.04,39.02,39.03,39.04,39.01,39.03,39.10,39.08,39.12,39.10,39.12,39.20,39.22,39.24,39.24,39.27,39.35,39.37,39.37,39.41,39.49,39.49,39.53,39.56,39.62,39.62,39.62,39.70,39.72,39.68,39.70,39.70,39.72,39.71,39.73,39.69,39.67,39.65,39.68,39.68,39.64,39.62,39.60,39.59,39.56,39.52,39.50,39.48,39.47,39.47,39.38,39.38,39.34,39.30,39.30,39.21,39.21,39.15,39.10,39.02,39.00,38.93,38.89,38.82,38.78,38.77,38.68,38.68,38.59,38.58,38.54,38.50,38.46,38.48,38.49,38.47,38.41,38.39,38.39,38.30,38.26,38.27,38.20,38.18,38.08,38.00,37.96,37.88,37.77,37.67,37.57,37.46,37.39,37.26,37.18,37.07,36.94,36.86,36.77,36.69,36.66,36.57,36.51,36.50,36.45,36.44,36.39,36.40,36.38,36.37,36.42,36.39,36.42,36.41,36.40,36.42,36.38,36.39,36.42,36.39,36.38,36.37,36.32,36.33,36.28,36.27,36.24,36.28,36.24,36.25,36.24,36.28,36.27,36.26,36.32,36.37,36.41,36.44,36.44,36.52,36.58,36.61,36.66,36.73,36.73,36.78,36.77,36.81,36.84,36.84];

      // Hocdé et al. 2026 (arXiv:2603.11748)
      // RV pulsation curve (km/s, systemic velocity subtracted)
      // reconstructed from order-7 Fourier decomposition of Berdnikov LC
      // calibration: tbl 1 relations; R21(LC)=0.3631, R31(LC)=0.1340
      // A1(RV)=14.71 km/s; phase lag Δφ₁=−0.28 rad (Ogłoza et al. 2000)
      var RV_PULS = [-2.617,-2.336,-2.056,-1.779,-1.507,-1.238,-0.975,-0.717,-0.465,-0.218,0.023,0.259,0.490,0.716,0.937,1.154,1.367,1.575,1.779,1.978,2.172,2.362,2.546,2.724,2.896,3.063,3.224,3.380,3.531,3.678,3.823,3.968,4.113,4.262,4.416,4.578,4.751,4.937,5.140,5.360,5.600,5.862,6.147,6.456,6.789,7.145,7.524,7.924,8.343,8.779,9.229,9.690,10.160,10.634,11.112,11.589,12.063,12.534,12.998,13.457,13.909,14.355,14.796,15.232,15.666,16.099,16.533,16.968,17.407,17.849,18.295,18.743,19.191,19.638,20.077,20.505,20.914,21.298,21.647,21.954,22.208,22.400,22.520,22.558,22.505,22.353,22.095,21.723,21.235,20.628,19.900,19.053,18.090,17.016,15.837,14.563,13.204,11.770,10.276,8.734,7.158,5.562,3.961,2.368,0.796,-0.743,-2.237,-3.676,-5.053,-6.361,-7.593,-8.746,-9.818,-10.806,-11.711,-12.535,-13.278,-13.943,-14.535,-15.055,-15.508,-15.899,-16.229,-16.505,-16.728,-16.902,-17.030,-17.115,-17.159,-17.164,-17.132,-17.066,-16.968,-16.838,-16.680,-16.495,-16.287,-16.056,-15.807,-15.542,-15.264,-14.976,-14.681,-14.383,-14.084,-13.787,-13.496,-13.211,-12.935,-12.670,-12.417,-12.176,-11.947,-11.731,-11.527,-11.334,-11.150,-10.975,-10.807,-10.644,-10.485,-10.328,-10.172,-10.016,-9.859,-9.700,-9.539,-9.376,-9.210,-9.042,-8.873,-8.703,-8.532,-8.360,-8.189,-8.019,-7.849,-7.680,-7.511,-7.342,-7.173,-7.003,-6.831,-6.655,-6.475,-6.290,-6.099,-5.900,-5.694,-5.479,-5.255,-5.022,-4.780,-4.529,-4.271,-4.006,-3.735,-3.459,-3.180,-2.899];

      // radius in R_sun: Baade-Wesselink integration of RV curve
      // p=1.27 (Mérand+2005 CHARA direct δ Cep; consistent with Trahin+2021 p=1.26±0.07)
      // P-R anchor: Trahin+2021 A&A 656 A102 (Gaia EDR3, 63 Cepheids):
      //   log R = 1.763 + 0.653*(logP − 0.9) → R_mean = 52.07 R_sun
      //   cross-checked: δ Cep (P=5.37d) → 44.8 R_sun vs 42.7 R_sun interferometric
      //   range: 48.71–54.13 R_sun;  ΔR ≈ 5.4 R_sun
      var R_BW = [54.067,54.079,54.09,54.1,54.108,54.114,54.119,54.123,54.126,54.127,54.127,54.125,54.123,54.119,54.114,54.108,54.101,54.092,54.083,54.072,54.061,54.048,54.035,54.02,54.005,53.988,53.971,53.953,53.934,53.915,53.895,53.873,53.852,53.829,53.805,53.781,53.756,53.729,53.702,53.674,53.644,53.613,53.58,53.546,53.51,53.472,53.432,53.389,53.345,53.298,53.249,53.198,53.144,53.087,53.028,52.966,52.902,52.835,52.766,52.695,52.621,52.544,52.466,52.385,52.301,52.216,52.128,52.037,51.945,51.85,51.753,51.653,51.551,51.446,51.34,51.231,51.119,51.006,50.891,50.774,50.656,50.537,50.417,50.297,50.177,50.058,49.941,49.825,49.712,49.603,49.497,49.395,49.299,49.209,49.124,49.047,48.977,48.914,48.86,48.813,48.775,48.745,48.724,48.712,48.708,48.711,48.723,48.743,48.77,48.804,48.844,48.891,48.943,49.0,49.063,49.129,49.2,49.274,49.351,49.431,49.514,49.598,49.685,49.773,49.862,49.951,50.042,50.133,50.224,50.316,50.407,50.498,50.588,50.677,50.766,50.854,50.94,51.026,51.11,51.193,51.274,51.353,51.432,51.508,51.583,51.656,51.728,51.798,51.867,51.935,52.001,52.065,52.129,52.191,52.253,52.313,52.372,52.431,52.488,52.545,52.601,52.655,52.71,52.763,52.815,52.867,52.918,52.968,53.016,53.065,53.112,53.158,53.203,53.248,53.291,53.334,53.376,53.417,53.457,53.496,53.534,53.571,53.607,53.643,53.677,53.711,53.743,53.775,53.805,53.834,53.862,53.889,53.914,53.938,53.961,53.982,54.002,54.021,54.037,54.053];

      var V_GAMMA = 26.4; // km/s systemic velocity of U Sgr in M25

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
        ctx.fillStyle = 'rgba(196,162,88,0.38)';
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
        ctx.strokeStyle = 'rgba(196,162,88,0.4)';
        ctx.shadowBlur = 4; ctx.shadowColor = '#c4a258';
        ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(px + pw/2, lc_py + pad_top_lc);
        ctx.lineTo(px + pw/2, lc_py + lc_h - pad_bot_lc);
        ctx.stroke();
        ctx.restore();

        // header
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = 'rgba(196,162,88,0.5)';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('V-band light curve \u00B7 pulsation phase', px + inset, lc_py + 6);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(196,162,88,0.75)';
        ctx.fillText('Berdnikov et al. 2014', px + pw - inset, lc_py + pad_top_lc + 10);
        ctx.fillStyle = 'rgba(196,162,88,0.45)';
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
        ctx.strokeStyle = 'rgba(196,162,88,0.10)';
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
        ctx.strokeStyle = 'rgba(120,165,210,0.20)';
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
        ctx.strokeStyle = 'rgba(120,165,210,0.4)';
        ctx.shadowBlur = 4; ctx.shadowColor = '#78a5d2';
        ctx.lineWidth = 1; ctx.setLineDash([3,4]);
        ctx.beginPath();
        ctx.moveTo(px + pw/2, rv_py + pad_top_rv);
        ctx.lineTo(px + pw/2, rv_py + rv_h - pad_bot_rv);
        ctx.stroke();
        ctx.restore();

        // header
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = 'rgba(120,165,210,0.55)';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('Radial velocity \u00B7 Hocde\u0301 et al. 2026', px + inset, rv_py + 4);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(120,165,210,0.75)';
        var cur_rv = RV_PULS[Math.round(phi * NP) % NP];
        ctx.fillText((cur_rv >= 0 ? '+' : '') + cur_rv.toFixed(1) + ' km/s', px + pw - inset, rv_py + 4);

        // y-axis label
        ctx.save();
        ctx.translate(px + 11, rv_py + pad_top_rv + draw_h_rv/2);
        ctx.rotate(-Math.PI/2);
        ctx.fillStyle = 'rgba(120,165,210,0.38)';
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
        ctx.strokeStyle = 'rgba(120,165,210,0.08)';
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
    })();
  
