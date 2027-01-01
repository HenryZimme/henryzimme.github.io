/* heliocentric view of 7605 Cindygraber on a canvas: orbit, rotational phase, observability.
   positions come from data/cindygraber_orbit.json; time and phase are computed from the frame number. */
fetch('/data/cindygraber_orbit.json')
  .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  .then(start)
  .catch(function (err) {
    console.error('orbit data:', err);
    document.getElementById('header-title').textContent = 'The orbit data did not load. Reload the page to try again.';
  });

function start(meta) {
  'use strict';

  // ---
  const frm     = meta.frames;
  const orbit   = meta.orbit;
  const e_orbit = meta.earth_orbit;
  const N       = frm.ast_x.length;
  const N_DAYS  = N * meta.frame_stride_h / 24;

  const start_ms = Date.parse(meta.date_start + 'T00:00:00Z');
  function frame_ms(fi) { return start_ms + fi * meta.frame_stride_h * 3600000; }
  function stamp(fi)    { return new Date(frame_ms(fi)).toISOString().slice(0, 16); }
  const date_end = stamp(N - 1).slice(0, 10);

  // rotations since t0, shifted by whole turns so the first frame lies in [0, 1)
  function rotations(fi) { return (frame_ms(fi) / 86400000 + 2440587.5 - meta.t0_jd) * 24 / meta.period_h; }
  const first_turn = Math.floor(rotations(0));
  frm.cum_ph = Array.from({ length: N }, function (_, fi) { return rotations(fi) - first_turn; });
  frm.rot_ph = frm.cum_ph.map(function (p) { return p % 1; });

  // ---
  const C_BG     = '#07091a';
  const C_COVER  = '#00efc0';
  const C_GAP    = '#ff1855';
  const C_AST    = '#ffee00';
  const C_EARTH  = '#3a7fd4';
  const C_TEXT   = '#e2ddd4';
  const C_DIM    = tint('text', 0.45);
  const C_GRID   = '#0d0f20';

  // ---
  // right  = [-sin(az), cos(az), 0]
  // up     = [-sin(el)*cos(az), -sin(el)*sin(az), cos(el)]
  // screen_x =  world · right       (rightward in image)
  // screen_y = -world · up          (downward in image = positive canvas y)
  const AZ = 200 * Math.PI / 180;
  const EL = 28  * Math.PI / 180;
  const _ca = Math.cos(AZ), _sa = Math.sin(AZ);
  const _ce = Math.cos(EL), _se = Math.sin(EL);
  const R_RIGHT = [-_sa,         _ca,          0   ];
  const R_UP    = [-_se * _ca,  -_se * _sa,    _ce ];

  // scale + origin, updated on resize
  let scale = 120;    // px per AU
  let scene_cx = 0;   // canvas pixel coord of heliocentric origin
  let scene_cy = 0;

  function proj_px(x, y, z) {
    let sx = x*R_RIGHT[0] + y*R_RIGHT[1] + z*R_RIGHT[2];
    let sy = -(x*R_UP[0]  + y*R_UP[1]   + z*R_UP[2]);
    return [scene_cx + sx * scale, scene_cy + sy * scale];
  }

  // ---
  // the strips' heights are set in css/asteroid_observer.css
  const HEADER_H  = document.getElementById('header').offsetHeight;
  const CTRL_H    = document.getElementById('controls').offsetHeight;
  let SCENE_W   = 0;   // left panel width (= W on mobile portrait)
  let SCENE_H   = 0;   // scene panel height (< CONTENT_H on mobile portrait)
  let RIGHT_X   = 0;   // start of right panel
  let RIGHT_W   = 0;
  let CONTENT_H = 0;   // total canvas height minus header and controls
  let MOBILE_PORTRAIT = false;

  let DIAL_R    = 0;   // phase dial radius in px
  let DIAL_CX   = 0;   // dial center x
  let DIAL_CY   = 0;   // dial center y (relative to canvas top)
  let HUD_Y     = 0;
  let TIME_Y    = 0;
  let TIME_H_PX = 0;
  let TIME_W_PX = 0;
  let TIME_X0   = 0;   // left edge of timeline drawing area

  // ---
  const sim_wrap = document.getElementById('sim-wrap');
  let canvas = document.getElementById('canvas');
  let ctx    = canvas.getContext('2d');
  let dpr    = Math.min(window.devicePixelRatio || 1, 2);

  function compute_orbit_screen_bounds() {
    // project every orbit point and find the screen-space bounding box.
    // used to auto-fit scale + scene center to the actual orbit geometry.
    let min_sx =  Infinity, max_sx = -Infinity;
    let min_sy =  Infinity, max_sy = -Infinity;
    let n = orbit.x.length;
    for (let i = 0; i < n; i++) {
      let sx =  orbit.x[i]*R_RIGHT[0] + orbit.y[i]*R_RIGHT[1] + orbit.z[i]*R_RIGHT[2];
      let sy = -(orbit.x[i]*R_UP[0]   + orbit.y[i]*R_UP[1]   + orbit.z[i]*R_UP[2]);
      if (sx < min_sx) min_sx = sx;
      if (sx > max_sx) max_sx = sx;
      if (sy < min_sy) min_sy = sy;
      if (sy > max_sy) max_sy = sy;
    }
    // also include earth orbit
    const ne = e_orbit.x.length;
    for (let j = 0; j < ne; j++) {
      const esx =  e_orbit.x[j]*R_RIGHT[0] + e_orbit.y[j]*R_RIGHT[1] + e_orbit.z[j]*R_RIGHT[2];
      const esy = -(e_orbit.x[j]*R_UP[0]   + e_orbit.y[j]*R_UP[1]   + e_orbit.z[j]*R_UP[2]);
      if (esx < min_sx) min_sx = esx;
      if (esx > max_sx) max_sx = esx;
      if (esy < min_sy) min_sy = esy;
      if (esy > max_sy) max_sy = esy;
    }
    return { min_sx: min_sx, max_sx: max_sx, min_sy: min_sy, max_sy: max_sy };
  }

  function resize() {
    const W = sim_wrap.offsetWidth  || window.innerWidth;
    const H = sim_wrap.clientHeight || window.innerHeight;

    // re-read dpr so moves between retina/non-retina screens are handled
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width  = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width  = W + 'px';
    canvas.style.height = H + 'px';
    // setTransform prevents scale from stacking on repeated resize calls
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    CONTENT_H = H - HEADER_H - CTRL_H;
    MOBILE_PORTRAIT = W < 600 && H > W;

    // Fixed pixel budgets so zones never collapse on short screens
    const HUD_FIXED = 58;   // px: always fits 2 readable data rows
    const TIME_MIN  = 110;  // px: minimum usable timeline height

    let dial_area_h, hud_area_h, time_area_h, time_pad, div;

    if (MOBILE_PORTRAIT) {
      // Portrait: scene on top, info panel stacked below
      SCENE_W = W;
      SCENE_H = Math.floor(CONTENT_H * 0.40);
      RIGHT_X = 0;
      RIGHT_W = W;

      const rp_h = CONTENT_H - SCENE_H;
      hud_area_h  = HUD_FIXED;
      time_area_h = Math.max(TIME_MIN, Math.floor(rp_h * 0.30));
      dial_area_h = rp_h - hud_area_h - time_area_h;

      // DIAL_R guaranteed to sit fully inside dial zone (24px clearance each side)
      DIAL_R  = Math.max(0, Math.min(RIGHT_W * 0.30, (dial_area_h - 48) / 2));
      DIAL_CX = RIGHT_X + RIGHT_W / 2;
      DIAL_CY = HEADER_H + SCENE_H + dial_area_h / 2;
      HUD_Y   = HEADER_H + SCENE_H + dial_area_h;
      TIME_Y  = HUD_Y + hud_area_h;
      TIME_H_PX = time_area_h - 8;
      time_pad  = Math.floor(RIGHT_W * 0.05);
      TIME_X0   = RIGHT_X + time_pad;
      TIME_W_PX = RIGHT_W - 2 * time_pad;

      // horizontal divider between scene and info panel
      div = document.getElementById('divider');
      div.style.left   = '0';
      div.style.top    = (HEADER_H + SCENE_H) + 'px';
      div.style.width  = W + 'px';
      div.style.height = '1px';
    } else {
      // Desktop: scene left (60%), info panel right (40%)
      SCENE_W = Math.floor(W * 0.60);
      SCENE_H = CONTENT_H;
      RIGHT_X = SCENE_W + 1;
      RIGHT_W = W - RIGHT_X;

      // Dial gets whatever is left after HUD and timeline floors are met
      hud_area_h  = HUD_FIXED;
      time_area_h = Math.max(TIME_MIN, Math.floor(CONTENT_H * 0.30));
      dial_area_h = CONTENT_H - hud_area_h - time_area_h;

      // DIAL_R guaranteed to sit fully inside dial zone (32px clearance each side)
      DIAL_R  = Math.max(0, Math.min(RIGHT_W * 0.42, (dial_area_h - 64) / 2));
      DIAL_CX = RIGHT_X + RIGHT_W / 2;
      DIAL_CY = HEADER_H + dial_area_h / 2;
      HUD_Y   = HEADER_H + dial_area_h;
      TIME_Y  = HUD_Y + hud_area_h;
      TIME_H_PX = time_area_h - 14;
      time_pad  = Math.floor(RIGHT_W * 0.065);
      TIME_X0   = RIGHT_X + time_pad;
      TIME_W_PX = RIGHT_W - 2 * time_pad;

      // vertical divider between scene and info panel
      div = document.getElementById('divider');
      div.style.left   = SCENE_W + 'px';
      div.style.top    = HEADER_H + 'px';
      div.style.width  = '1px';
      div.style.height = CONTENT_H + 'px';
    }

    // fit orbit scale: use SCENE_H (not CONTENT_H) so it fits within scene bounds
    const PAD   = 0.90;
    const ob    = compute_orbit_screen_bounds();
    const span_x = ob.max_sx - ob.min_sx;
    const span_y = ob.max_sy - ob.min_sy;
    const scale_x = (SCENE_W  * PAD) / span_x;
    const scale_y = (SCENE_H  * PAD) / span_y;
    scale = Math.min(scale_x, scale_y);

    // center orbit in scene panel
    const ctr_sx = (ob.min_sx + ob.max_sx) / 2;
    const ctr_sy = (ob.min_sy + ob.max_sy) / 2;
    scene_cx = SCENE_W  / 2 - ctr_sx * scale;
    scene_cy = HEADER_H + SCENE_H / 2 - ctr_sy * scale;

    // update scrub max
    document.getElementById('scrub').max = N - 1;

    // rebuild precomputed caches (stars, orbit path, timeline)
    build_stars();
    build_orbit_cache();
  }

  // ---
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---
  // stars generated on a sphere of radius 6.8 AU (beyond orbit boundary).
  // positions are precomputed in AU then projected to canvas on resize.
  const RAW_STARS = (function () {
    let r  = mulberry32(7);
    const st = [];
    for (let i = 0; i < 750; i++) {
      const u1 = r(), u2 = r();
      const phi   = Math.acos(2 * u1 - 1);
      let theta = 2 * Math.PI * u2;
      const R_AU  = 6.8;
      st.push({
        x: R_AU * Math.sin(phi) * Math.cos(theta),
        y: R_AU * Math.sin(phi) * Math.sin(theta),
        z: R_AU * Math.cos(phi),
        a: 0.12 + r() * 0.76,
      });
    }
    return st;
  }());

  let star_cache = [];   // [{sx, sy, a}] projected star positions

  function build_stars() {
    star_cache = [];
    const pad = 30;
    for (let i = 0; i < RAW_STARS.length; i++) {
      let s = RAW_STARS[i];
      let p = proj_px(s.x, s.y, s.z);
      if (p[0] > -pad && p[0] < SCENE_W + pad &&
          p[1] > HEADER_H - pad && p[1] < HEADER_H + SCENE_H + pad) {
        star_cache.push({ sx: p[0], sy: p[1], a: s.a });
      }
    }
  }

  // ---
  const GRAD_STOPS = [
    { t: 0.00, r: 32,  g: 8,   b: 128 },
    { t: 0.25, r: 144, g: 24,  b: 8   },
    { t: 0.55, r: 216, g: 96,  b: 8   },
    { t: 1.00, r: 255, g: 234, b: 48  },
  ];
  function orbit_color(t) {
    let s0 = GRAD_STOPS[0], s1 = GRAD_STOPS[1];
    for (let k = 1; k < GRAD_STOPS.length; k++) {
      if (t <= GRAD_STOPS[k].t) { s0 = GRAD_STOPS[k-1]; s1 = GRAD_STOPS[k]; break; }
    }
    let f = (t - s0.t) / (s1.t - s0.t);
    let r = Math.round(s0.r + f * (s1.r - s0.r));
    const g = Math.round(s0.g + f * (s1.g - s0.g));
    let b = Math.round(s0.b + f * (s1.b - s0.b));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // ---
  let orbit_oc    = null;  // asteroid background orbit arc

  function build_orbit_cache() {
    orbit_oc = document.createElement('canvas');
    orbit_oc.width  = canvas.width  / dpr;
    orbit_oc.height = canvas.height / dpr;
    const oc = orbit_oc.getContext('2d');

    let n = orbit.x.length;

    // draw gradient orbit arc as individual segment strokes
    oc.save();
    oc.globalAlpha = 0.72;
    oc.lineWidth = 2;
    oc.lineJoin  = 'round';
    for (let i = 0; i < n - 1; i++) {
      const p0 = proj_px(orbit.x[i],   orbit.y[i],   orbit.z[i]);
      const p1 = proj_px(orbit.x[i+1], orbit.y[i+1], orbit.z[i+1]);
      oc.beginPath();
      oc.moveTo(p0[0], p0[1]);
      oc.lineTo(p1[0], p1[1]);
      oc.strokeStyle = orbit_color(i / (n - 1));
      oc.stroke();
    }
    oc.restore();

    // earth orbit arc (thin blue circle)
    oc.save();
    oc.globalAlpha = 0.30;
    oc.strokeStyle = C_EARTH;
    oc.lineWidth = 1.2;
    const en = e_orbit.x.length;
    oc.beginPath();
    const ep0 = proj_px(e_orbit.x[0], e_orbit.y[0], e_orbit.z[0]);
    oc.moveTo(ep0[0], ep0[1]);
    for (let j = 1; j < en; j++) {
      const ep = proj_px(e_orbit.x[j], e_orbit.y[j], e_orbit.z[j]);
      oc.lineTo(ep[0], ep[1]);
    }
    oc.closePath();
    oc.stroke();
    oc.restore();
  }

  // unit vector to the zenith at the observatory, in the frame of the positions (equatorial J2000)
  function zenith(fi) {
    const days = frame_ms(fi) / 86400000 + 2440587.5 - 2451545.0;
    const gmst = 280.46061837 + 360.98564736629 * days;   // Greenwich sidereal angle, deg
    const lst  = (gmst + meta.observatory.lon_deg) * Math.PI / 180;
    const lat  = meta.observatory.lat_deg * Math.PI / 180;
    return [Math.cos(lat) * Math.cos(lst), Math.cos(lat) * Math.sin(lst), Math.sin(lat)];
  }

  // night: the sun is below the horizon. The sun lies at minus the earth's position.
  function compute_is_night(fi) {
    return v_dot(zenith(fi), [frm.ear_x[fi], frm.ear_y[fi], frm.ear_z[fi]]) > 0;
  }

  // ---
  function v_sub(a, b)   { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
  function v_scale(a, s) { return [a[0]*s, a[1]*s, a[2]*s]; }
  function v_dot(a, b)   { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
  function v_norm(a)     { return Math.sqrt(v_dot(a, a)); }
  function v_unit(a)     { let n = v_norm(a); return n > 1e-12 ? v_scale(a, 1/n) : a; }

  // ---
  function compute_arc(ast, ear) {
    let r   = v_norm(v_sub(ear, ast)) * 0.12;  // arc radius
    const n1  = v_unit(v_sub([0,0,0], ast));     // ast → sun direction
    const n2h = v_unit(v_sub(ear, ast));          // ast → earth direction
    const n2r = v_sub(n2h, v_scale(n1, v_dot(n2h, n1)));  // gram-schmidt
    const nm  = v_norm(n2r);
    if (nm < 1e-10) return null;
    const n2    = v_scale(n2r, 1/nm);
    const cos_a = Math.min(1, Math.max(-1, v_dot(n1, n2h)));
    let alpha = Math.acos(cos_a);
    const pts   = [];
    const NP    = 28;
    for (let i = 0; i <= NP; i++) {
      let t = i / NP * alpha;
      pts.push([
        ast[0] + r * (Math.cos(t)*n1[0] + Math.sin(t)*n2[0]),
        ast[1] + r * (Math.cos(t)*n1[1] + Math.sin(t)*n2[1]),
        ast[2] + r * (Math.cos(t)*n1[2] + Math.sin(t)*n2[2]),
      ]);
    }
    const m = alpha / 2;
    return {
      pts:       pts,
      label:     [
        ast[0] + 1.60*r*(Math.cos(m)*n1[0] + Math.sin(m)*n2[0]),
        ast[1] + 1.60*r*(Math.cos(m)*n1[1] + Math.sin(m)*n2[1]),
        ast[2] + 1.60*r*(Math.cos(m)*n1[2] + Math.sin(m)*n2[2]),
      ],
      alpha_deg: alpha * 180 / Math.PI,
    };
  }

  // ---
  function compute_rings(ast, cum_ph) {
    const R   = 0.24;  // AU
    const off = -cum_ph * 2 * Math.PI;
    const gs  = meta.gap_start_ph, ge = meta.gap_end_ph;
    const gap_span = (ge - gs) * 2 * Math.PI;
    const cov_span = 2 * Math.PI - gap_span;
    const g_st = gs * 2 * Math.PI + off;
    const g_en = ge * 2 * Math.PI + off;

    function arc_pts(start, span, n) {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        let a = start + (i/n) * span;
        pts.push([ast[0] + R*Math.cos(a), ast[1] + R*Math.sin(a), ast[2]]);
      }
      return pts;
    }
    return { cov: arc_pts(g_en, cov_span, 48), gap: arc_pts(g_st, gap_span, 18) };
  }

  // ---
  function draw_line3d(p0, p1, color, width, dash) {
    let a = proj_px(p0[0], p0[1], p0[2]);
    let b = proj_px(p1[0], p1[1], p1[2]);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth   = width;
    if (dash) ctx.setLineDash(dash); else ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.restore();
  }

  function draw_arc3d(pts, color, width) {
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth   = width;
    ctx.lineJoin    = 'round';
    ctx.setLineDash([]);
    ctx.beginPath();
    const p0 = proj_px(pts[0][0], pts[0][1], pts[0][2]);
    ctx.moveTo(p0[0], p0[1]);
    for (let i = 1; i < pts.length; i++) {
      let p = proj_px(pts[i][0], pts[i][1], pts[i][2]);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
    ctx.restore();
  }

  function draw_dot3d(x, y, z, r, fill, stroke_col) {
    let p = proj_px(x, y, z);
    ctx.save();
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 2*Math.PI);
    ctx.fillStyle   = fill;
    ctx.strokeStyle = stroke_col || 'rgba(255,255,255,0.7)';
    ctx.lineWidth   = 1.3;
    ctx.fill(); ctx.stroke();
    ctx.restore();
    return p;
  }

  function draw_text3d(x, y, z, text, color, size, dx, dy) {
    let p = proj_px(x, y, z);
    ctx.save();
    ctx.font      = (size || 11) + 'px JetBrains Mono, monospace';
    ctx.fillStyle = color;
    ctx.fillText(text, p[0] + (dx !== undefined ? dx : 6), p[1] + (dy !== undefined ? dy : -4));
    ctx.restore();
  }

  // ---
  function draw_stars() {
    ctx.save();
    for (let i = 0; i < star_cache.length; i++) {
      let s = star_cache[i];
      ctx.globalAlpha = s.a;
      ctx.fillStyle   = '#c8d8f8';
      ctx.beginPath(); ctx.arc(s.sx, s.sy, 0.9, 0, 2*Math.PI); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function draw_sun() {
    let p = proj_px(0, 0, 0);
    // outer corona glow
    const g1 = ctx.createRadialGradient(p[0], p[1], 6, p[0], p[1], 48);
    g1.addColorStop(0, 'rgba(255,220,60,0.45)');
    g1.addColorStop(0.5, 'rgba(255,100,0,0.15)');
    g1.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = g1; ctx.beginPath(); ctx.arc(p[0], p[1], 48, 0, 2*Math.PI); ctx.fill();
    // core
    const g2 = ctx.createRadialGradient(p[0]-3, p[1]-3, 1, p[0], p[1], 14);
    g2.addColorStop(0, '#ffffff');
    g2.addColorStop(0.4, '#ffe060');
    g2.addColorStop(1, '#ff6600');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(p[0], p[1], 14, 0, 2*Math.PI); ctx.fill();
    // label
    ctx.save(); ctx.fillStyle = 'rgba(255,220,60,0.55)';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText('\u2609', p[0]+16, p[1]-10); ctx.restore();
  }

  function draw_scene(fi) {
    const ast    = [frm.ast_x[fi], frm.ast_y[fi], frm.ast_z[fi]];
    const ear    = [frm.ear_x[fi], frm.ear_y[fi], frm.ear_z[fi]];
    const rot_ph = frm.rot_ph[fi];
    const cum_ph = frm.cum_ph[fi];
    const in_gap = rot_ph >= meta.gap_start_ph && rot_ph < meta.gap_end_ph;

    // clip to scene panel
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HEADER_H, SCENE_W, SCENE_H);
    ctx.clip();

    // background
    ctx.fillStyle = C_BG;
    ctx.fillRect(0, HEADER_H, SCENE_W, SCENE_H);

    // stars
    draw_stars();

    // precomputed orbit arcs (asteroid + earth) from offscreen canvas
    if (orbit_oc) ctx.drawImage(orbit_oc, 0, 0);

    // phase gap segments on orbit path (campaign arc colored by phase)
    draw_campaign_arc(fi);

    // sun
    draw_sun();

    // body-frame ring arcs
    const rings = compute_rings(ast, cum_ph);
    draw_arc3d(rings.cov, C_COVER, 3.5);
    draw_arc3d(rings.gap, C_GAP, 3.5);

    // line of sight
    draw_line3d(ear, ast, 'rgba(180,195,255,0.20)', 1.2, [4, 6]);

    // phase angle geometry
    const arc = compute_arc(ast, ear);
    if (arc) {
      draw_line3d(ast, [0,0,0], 'rgba(255,210,50,0.45)', 1.5, [6,4]);
      draw_line3d(ast, ear,     'rgba(60,127,212,0.45)', 1.5, [6,4]);
      draw_arc3d(arc.pts, 'rgba(255,255,255,0.88)', 1.8);
      ctx.save();
      ctx.font      = '11px JetBrains Mono, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.80)';
      const lp = proj_px(arc.label[0], arc.label[1], arc.label[2]);
      ctx.fillText('\u03b1\u202f' + arc.alpha_deg.toFixed(1) + '\u00b0', lp[0], lp[1]);
      ctx.restore();
    }

    // telescope arm at the observatory
    draw_telescope(fi, ear);

    // earth
    draw_dot3d(ear[0], ear[1], ear[2], 5.5, C_EARTH);
    draw_text3d(ear[0], ear[1], ear[2], 'Earth', 'rgba(58,127,212,0.6)', 9, 8, -5);

    // asteroid (drawn last, on top)
    const ast_col = in_gap ? C_GAP : C_AST;
    if (in_gap) {
      // soft glow when in gap
      const p_a = proj_px(ast[0], ast[1], ast[2]);
      const glow = ctx.createRadialGradient(p_a[0], p_a[1], 4, p_a[0], p_a[1], 22);
      glow.addColorStop(0, 'rgba(255,24,85,0.45)');
      glow.addColorStop(1, 'rgba(255,24,85,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p_a[0], p_a[1], 22, 0, 2*Math.PI); ctx.fill();
    }
    draw_dot3d(ast[0], ast[1], ast[2], 7, ast_col, 'rgba(255,255,255,0.75)');
    // name below dot, α label handled separately above the arc midpoint
    draw_text3d(ast[0], ast[1], ast[2], meta.asteroid_name, 'rgba(255,238,0,0.65)', 9, 10, 14);

    ctx.restore();
  }

  function draw_campaign_arc(fi) {
    // draws the 90-day asteroid path colored by in_gap status.
    // thin scan so we only draw the campaign subset.
    const step = 6;  // subsample: every 6 frames for performance
    ctx.save();
    ctx.lineWidth = 4.5;
    ctx.lineJoin  = 'round';
    for (let k = 0; k < N - step; k += step) {
      const rot = frm.rot_ph[k];
      let gap = rot >= meta.gap_start_ph && rot < meta.gap_end_ph;
      ctx.strokeStyle = gap ? 'rgba(255,24,85,0.85)' : 'rgba(0,239,192,0.75)';
      ctx.beginPath();
      const p0 = proj_px(frm.ast_x[k],      frm.ast_y[k],      frm.ast_z[k]);
      const p1 = proj_px(frm.ast_x[k+step], frm.ast_y[k+step], frm.ast_z[k+step]);
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    }
    ctx.restore();
  }

  function draw_telescope(fi, ear) {
    const r_arm = 0.18;
    const up    = zenith(fi);
    const tip   = [ear[0] + r_arm*up[0], ear[1] + r_arm*up[1], ear[2] + r_arm*up[2]];
    const night = night_cache[fi] === 1;
    let col   = night ? '#00ff88' : '#ff8800';

    draw_line3d(ear, tip, col, 3, []);
    // diamond tip
    let p = proj_px(tip[0], tip[1], tip[2]);
    ctx.save(); ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]-5); ctx.lineTo(p[0]+4, p[1]);
    ctx.lineTo(p[0], p[1]+5); ctx.lineTo(p[0]-4, p[1]);
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // ---
  function draw_dial(fi) {
    const cx     = DIAL_CX;
    const cy     = DIAL_CY;
    const R      = DIAL_R;
    const rot_ph = frm.rot_ph[fi];
    const in_gap = rot_ph >= meta.gap_start_ph && rot_ph < meta.gap_end_ph;
    const gs     = meta.gap_start_ph, ge = meta.gap_end_ph;
    // on mobile portrait the right panel is below the scene, not beside it
    const dial_panel_top = MOBILE_PORTRAIT ? HEADER_H + SCENE_H : HEADER_H;

    // panel background, fill exactly the dial zone, never into HUD
    ctx.save();
    ctx.beginPath(); ctx.rect(RIGHT_X, dial_panel_top, RIGHT_W, HUD_Y - dial_panel_top);
    ctx.fillStyle = C_BG; ctx.fill();
    ctx.restore();
    if (R === 0) return; // no room for the dial on short portrait screens

    // outer ring fill
    ctx.save();
    const bg_grd = ctx.createRadialGradient(cx, cy, R*0.5, cx, cy, R*1.15);
    bg_grd.addColorStop(0, 'rgba(8,8,28,0.95)');
    bg_grd.addColorStop(1, 'rgba(5,5,16,0)');
    ctx.fillStyle = bg_grd; ctx.beginPath(); ctx.arc(cx, cy, R*1.15, 0, 2*Math.PI); ctx.fill();
    ctx.restore();

    // reference ring (hairline)
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R*0.72, 0, 2*Math.PI);
    ctx.strokeStyle = '#1a1a42'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();

    // covered arc: phase 0 → gap_start (teal)
    const a_cov_st = -Math.PI/2;
    const a_cov_en = -Math.PI/2 + gs * 2 * Math.PI;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R*0.72, a_cov_st, a_cov_en, false);
    ctx.strokeStyle = C_COVER; ctx.lineWidth = Math.max(5, R*0.07);
    ctx.lineCap = 'butt'; ctx.stroke();
    ctx.restore();

    // gap arc: phase gap_start → gap_end (red)
    const a_gap_st = -Math.PI/2 + gs * 2 * Math.PI;
    const a_gap_en = -Math.PI/2 + ge * 2 * Math.PI;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R*0.72, a_gap_st, a_gap_en, false);
    ctx.strokeStyle = C_GAP; ctx.lineWidth = Math.max(5, R*0.07);
    ctx.lineCap = 'butt'; ctx.stroke();
    ctx.restore();

    // tick marks at phase 0, 0.25, 0.5, 0.75, gap_start
    ctx.save();
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    [[0,'0'],[0.25,'0.25'],[0.5,'0.50'],[0.75,'0.75'],[gs, gs.toFixed(2)]].forEach(function(pair) {
      let ph = pair[0], lbl = pair[1];
      const th = -Math.PI/2 + ph * 2 * Math.PI;
      const cos_t = Math.cos(th), sin_t = Math.sin(th);
      // tick
      ctx.strokeStyle = '#2a2a5a'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + cos_t * R*0.80, cy + sin_t * R*0.80);
      ctx.lineTo(cx + cos_t * R*0.64, cy + sin_t * R*0.64);
      ctx.stroke();
      // label
      ctx.fillStyle = C_DIM;
      ctx.fillText(lbl, cx + cos_t * R*0.92, cy + sin_t * R*0.92);
    });
    ctx.restore();

    // center dot
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, 2*Math.PI);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();

    // dial hand, tweened angle
    let theta = hand_angle;
    const hx = cx + Math.cos(theta) * R * 0.78;
    const hy = cy + Math.sin(theta) * R * 0.78;
    ctx.save();
    ctx.strokeStyle = in_gap ? C_GAP : C_AST;
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
    // tip dot
    ctx.fillStyle = in_gap ? C_GAP : C_AST;
    ctx.beginPath(); ctx.arc(hx, hy, 4, 0, 2*Math.PI); ctx.fill();
    ctx.restore();

    // phase label inside dial
    ctx.save();
    ctx.font      = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'center'; ctx.fillStyle = C_DIM;
    ctx.fillText('P = ' + meta.period_h + ' h', cx, cy + R * 0.22);
    ctx.fillStyle = in_gap ? C_GAP : C_COVER;
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText('\u03c6 = ' + rot_ph.toFixed(3), cx, cy + R * 0.39);
    ctx.fillStyle = C_DIM; ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText(in_gap ? '[ gap ]' : '[ covered ]', cx, cy + R * 0.56);
    ctx.restore();

    // title above dial
    ctx.save();
    ctx.font      = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'center'; ctx.fillStyle = C_DIM;
    ctx.fillText('Rotational phase', cx, dial_panel_top + 18);
    ctx.restore();
  }

  // ---
  function draw_hud(fi) {
    const ast     = [frm.ast_x[fi], frm.ast_y[fi], frm.ast_z[fi]];
    const ear     = [frm.ear_x[fi], frm.ear_y[fi], frm.ear_z[fi]];
    const delta   = v_norm(v_sub(ast, ear));
    const arc     = compute_arc(ast, ear);
    const alpha_s = arc ? arc.alpha_deg.toFixed(1) + '\u00b0' : '—';
    const y0    = HUD_Y;
    const line  = 16;

    // HUD zone background
    ctx.save();
    ctx.fillStyle = C_BG;
    ctx.fillRect(RIGHT_X, y0, RIGHT_W, TIME_Y - y0);
    ctx.restore();

    const entries = [
      ['\u03b1', alpha_s,        arc ? phase_quality(arc.alpha_deg) : ''],
      ['\u0394', delta.toFixed(3) + ' AU', ''],
    ];

    ctx.save();
    ctx.font      = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    // vertically center the two rows within the HUD zone
    const block_h = entries.length * line;
    let y = y0 + Math.floor((TIME_Y - y0 - block_h) / 2) + 11;
    entries.forEach(function (e) {
      ctx.fillStyle = C_DIM;   ctx.fillText(e[0] + ' = ', RIGHT_X + 14, y);
      ctx.fillStyle = C_TEXT;  ctx.fillText(e[1], RIGHT_X + 42, y);
      if (e[2]) {
        ctx.fillStyle = C_DIM; ctx.font = '11px JetBrains Mono, monospace';
        ctx.fillText(e[2], RIGHT_X + 42 + ctx.measureText(e[1]).width + 6, y);
        ctx.font = '11px JetBrains Mono, monospace';
      }
      y += line;
    });
    ctx.restore();
  }

  function phase_quality(alpha) {
    if (alpha < 15)  return 'opposition surge';
    if (alpha < 40)  return 'excellent';
    if (alpha < 65)  return 'good';
    if (alpha < 90)  return 'fair';
    if (alpha < 120) return 'poor';
    return 'near conjunction';
  }

  // ---
  function draw_timeline(fi) {
    const x0 = TIME_X0;
    const y0 = TIME_Y + 18;
    const W  = TIME_W_PX;
    const H  = TIME_H_PX - 18;

    // panel background
    ctx.save();
    ctx.fillStyle = C_BG;
    ctx.fillRect(RIGHT_X, TIME_Y, RIGHT_W, H + 30);
    ctx.restore();

    // title
    ctx.save();
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillStyle = C_DIM; ctx.textAlign = 'left';
    ctx.fillText('Observability \u00b7 \u00b17 days', x0, TIME_Y + 12);
    ctx.restore();

    // rolling window: ±7 days in frames (frame_stride_h hours/frame)
    const W_FRAMES = Math.round(7 * 24 / meta.frame_stride_h);
    const fi_min   = fi - W_FRAMES;
    const fi_max   = fi + W_FRAMES;

    const gs = meta.gap_start_ph;
    const ge = meta.gap_end_ph;

    const PHASE_H = Math.floor(H * 0.38);
    const NIGHT_H = Math.floor(H * 0.14);
    const PHASE_Y = y0 + Math.floor(H * 0.18);
    const NIGHT_Y = y0 + Math.floor(H * 0.66);

    // draw pixel columns
    ctx.save();
    for (let px = 0; px < W; px++) {
      const fi_f   = fi_min + px * (fi_max - fi_min) / Math.max(W - 1, 1);
      const fi_i   = Math.round(fi_f);
      if (fi_i < 0 || fi_i >= N) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect(x0 + px, PHASE_Y, 1, PHASE_H);
        continue;
      }
      const rot_ph  = frm.rot_ph[fi_i];
      const in_gap  = rot_ph >= gs && rot_ph < ge;
      const night   = night_cache[fi_i];
      const a_phase = night ? (in_gap ? 0.88 : 0.60) : (in_gap ? 0.30 : 0.22);
      ctx.fillStyle = in_gap ? 'rgba(255,24,85,' + a_phase + ')' : 'rgba(0,239,192,' + a_phase + ')';
      ctx.fillRect(x0 + px, PHASE_Y, 1, PHASE_H);
      if (night) {
        ctx.fillStyle = 'rgba(0,255,136,0.35)';
        ctx.fillRect(x0 + px, NIGHT_Y, 1, NIGHT_H);
      }
    }
    ctx.restore();

    // date ticks: mark day boundaries that fall in the window
    ctx.save();
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillStyle = C_DIM;
    ctx.strokeStyle = 'rgba(96,96,144,0.4)';
    ctx.lineWidth = 0.7;
    ctx.textAlign = 'center';
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const date_start = new Date(meta.date_start + 'T00:00:00Z');
    const frames_per_day = 24 / meta.frame_stride_h;
    let last_label_x = -999;
    const min_label_gap = MOBILE_PORTRAIT ? 60 : 48;
    for (let d = 0; d <= N_DAYS; d++) {
      const fi_d = Math.round(d * frames_per_day);
      if (fi_d < fi_min || fi_d > fi_max) continue;
      const tx = Math.round(x0 + (fi_d - fi_min) / (fi_max - fi_min) * (W - 1));
      ctx.beginPath(); ctx.moveTo(tx, PHASE_Y - 3); ctx.lineTo(tx, PHASE_Y + PHASE_H + 3); ctx.stroke();
      if (Math.abs(tx - last_label_x) >= min_label_gap) {
        let dt = new Date(date_start.getTime() + d * 86400000);
        const lbl = months[dt.getUTCMonth()] + ' ' + dt.getUTCDate();
        ctx.fillText(lbl, tx, y0 + H - 3);
        last_label_x = tx;
      }
    }
    ctx.restore();

    // legend
    ctx.save();
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = C_COVER;
    ctx.fillText('coverage', x0 + 2, PHASE_Y + PHASE_H + 9);
    ctx.fillStyle = 'rgba(0,255,136,0.7)';
    ctx.fillText('night', x0 + 2, NIGHT_Y + NIGHT_H + 9);
    ctx.restore();

    // cursor always at center
    const cx_t = x0 + Math.floor(W / 2);
    ctx.save();
    ctx.strokeStyle = C_AST; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(cx_t, y0); ctx.lineTo(cx_t, y0 + H); ctx.stroke();
    ctx.restore();
  }

  // ---
  let cur_fi      = 0;
  let frame_dur   = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? -1 : 100;
  let last_t      = null;
  let accum_t     = 0;
  let raf_id      = null;
  let hand_angle  = -Math.PI / 2;   // current rendered dial hand angle
  let in_viewport = false;           // set by IntersectionObserver
  let tab_visible = !document.hidden; // set by visibilitychange

  function should_run() { return in_viewport && tab_visible; }

  function maybe_start() {
    if (should_run() && !raf_id) {
      last_t = null;
      raf_id = requestAnimationFrame(loop);
    }
  }

  // ---
  let tween_from  = 0;
  let tween_delta = 0;
  let tween_t     = 1;     // 0-1 progress; 1 = complete
  let tween_dur   = 80;    // ms

  function sin_ease(t) { return 0.5 - 0.5 * Math.cos(Math.PI * t); }

  function start_hand_tween(target_cum_ph) {
    const target = -Math.PI/2 + target_cum_ph * 2 * Math.PI;
    tween_from  = hand_angle;
    tween_delta = target - hand_angle;
    tween_t     = 0;
    tween_dur   = Math.max(30, frame_dur * 0.9);
  }

  function tick_tween(dt_ms) {
    if (tween_t >= 1) return;
    tween_t = Math.min(1, tween_t + dt_ms / tween_dur);
    hand_angle = tween_from + tween_delta * sin_ease(tween_t);
  }

  // ---
  function draw_frame(fi) {
    // clear everything
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    draw_scene(fi);
    draw_dial(fi);
    draw_hud(fi);
    draw_timeline(fi);

    // right panel top/bottom separators
    ctx.save();
    ctx.strokeStyle = C_GRID; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(RIGHT_X, HUD_Y); ctx.lineTo(RIGHT_X + RIGHT_W, HUD_Y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(RIGHT_X, TIME_Y); ctx.lineTo(RIGHT_X + RIGHT_W, TIME_Y); ctx.stroke();
    ctx.restore();

    // update date label
    document.getElementById('date-label').textContent = stamp(fi);
    document.getElementById('scrub').value = fi;
  }

  // ---
  function loop(ts) {
    if (!should_run()) { raf_id = null; return; }
    raf_id = requestAnimationFrame(loop);

    let dt = last_t ? ts - last_t : 0;
    last_t = ts;
    dt = Math.min(dt, 200);  // clamp: tab-switch guard

    tick_tween(dt);

    if (frame_dur >= 0) {
      accum_t += dt;
      const steps = frame_dur > 0 ? Math.floor(accum_t / frame_dur) : Math.max(1, Math.floor(dt));
      if (steps > 0) {
        accum_t = frame_dur > 0 ? accum_t % frame_dur : 0;
        const prev_fi = cur_fi;
        cur_fi = (cur_fi + steps) % N;
        if (cur_fi !== prev_fi) start_hand_tween(frm.cum_ph[cur_fi]);
      }
    }

    draw_frame(cur_fi);
  }

  // ---
  const btns = document.querySelectorAll('.spd-btn[data-dur]');
  btns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const dur = parseInt(btn.dataset.dur);
      frame_dur = dur;
      accum_t   = 0;
      btns.forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
    });
  });

  // step buttons: advance/rewind by 1h or 1d without affecting play state
  function step_by(delta_frames) {
    cur_fi = Math.max(0, Math.min(N - 1, cur_fi + delta_frames));
    hand_angle = -Math.PI/2 + frm.cum_ph[cur_fi] * 2 * Math.PI;
    draw_frame(cur_fi);
  }
  const frames_per_hour = Math.round(1 / meta.frame_stride_h);
  const frames_per_day  = Math.round(24 / meta.frame_stride_h);
  document.getElementById('btn-minus-1d').addEventListener('click', function () { step_by(-frames_per_day); });
  document.getElementById('btn-minus-1h').addEventListener('click', function () { step_by(-frames_per_hour); });
  document.getElementById('btn-plus-1h').addEventListener('click',  function () { step_by(frames_per_hour); });
  document.getElementById('btn-plus-1d').addEventListener('click',  function () { step_by(frames_per_day); });

  const scrub = document.getElementById('scrub');
  scrub.addEventListener('input', function () {
    const fi = parseInt(scrub.value);
    cur_fi = fi;
    hand_angle = -Math.PI/2 + frm.cum_ph[fi] * 2 * Math.PI;
    draw_frame(fi);
  });

  // precomputed night flag per frame (avoids trig in the hot draw_timeline path)
  const night_cache = new Uint8Array(N);
  for (let _ni = 0; _ni < N; _ni++) night_cache[_ni] = compute_is_night(_ni) ? 1 : 0;

  // ---
  function init() {
    document.getElementById('header-title').textContent =
      meta.asteroid_id + '\u202f' + meta.asteroid_name.toUpperCase() +
      '\u202f\u00b7\u202f' +
      meta.date_start + '\u202f\u2013\u202f' + date_end;

    // update info panel subtitle with actual date range
    const sub = document.getElementById('info-subtitle');
    if (sub) sub.textContent = 'Phase Angle \u00b7 Illumination Geometry \u00b7 ' + meta.date_start + ' \u2013 ' + date_end;

    // init hand angle from first frame
    hand_angle = -Math.PI/2 + frm.cum_ph[0] * 2 * Math.PI;

    // layout + precompute
    resize();

    // pause when scrolled out of view or tab is hidden
    const observer = new IntersectionObserver(function (entries) {
      in_viewport = entries[0].isIntersecting;
      maybe_start();
    }, { threshold: 0.05 });
    observer.observe(document.getElementById('sim-wrap'));

    document.addEventListener('visibilitychange', function () {
      tab_visible = !document.hidden;
      maybe_start();
    });
  }

  window.addEventListener('resize', function () {
    resize();
    hand_angle = -Math.PI/2 + frm.cum_ph[cur_fi] * 2 * Math.PI;
  });

  // defer until fonts are likely loaded
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(init);
  } else {
    setTimeout(init, 400);
  }
}
