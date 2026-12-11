// aliasmass.html: an "Interactive version" toggle under paper Figures 4, 6, 7, 11 and 12.
// Nothing beyond this file loads until a reader opens one; the static figure, its caption and
// the text stay as published. Templates mirror paperfigs-mockup.html; js/aliasmass-figs.js draws them.
const FIGS = { 'S4.F4': 'trade', 'S4.F6': 'half', 'S4.F7': 'mech', 'A0.F11.fig2': 'drop', 'A0.F12': 'noise' };
const HINT = {
  trade: 'Point at a cadence to see its exposures; tap or click to keep it.',
  half: 'Switch cadence or N, then point at or tap an asteroid to see its light curve.',
  mech: 'Drag an exposure, or move it with the arrow keys (Uniform, Log, Recommended), and every row is recomputed.',
  drop: 'Select an exposure or a bar to lose it.',
  noise: 'Move σ along the noise sweep.',
};
const TEMPLATE = {
 "trade": "<div class=\"ctl\">\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Exposures per night\">\n<button type=\"button\" class=\"btn-mode\" data-nt=\"8\">8</button><button type=\"button\" class=\"btn-mode\" data-nt=\"12\">12</button>\n</div>\n</div>\n<div class=\"plot-wrap\">\n<canvas id=\"trade-cloud\" aria-label=\"Held-out alias rate below against above P split for 10,000 random cadences.\"></canvas>\n<svg id=\"trade-axis\" class=\"overlay\" aria-hidden=\"true\"></svg>\n</div>\n<div class=\"row2\">\n<svg id=\"trade-strip\" aria-hidden=\"true\"></svg>\n<div class=\"hud-inner\" aria-live=\"polite\">\n<div class=\"hud-row hud-head\"><span class=\"hud-label\" id=\"trade-name\">Held-out alias rate</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">P &lt; 4.4 h</span><span class=\"hud-val--text\" id=\"trade-lo\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">P ≥ 4.4 h</span><span class=\"hud-val--text\" id=\"trade-hi\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Pareto front</span><span class=\"hud-val--text\" id=\"trade-front\">–</span></div>\n</div>\n</div>",
 "half": "<div class=\"ctl\">\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Cadence\">\n<button type=\"button\" class=\"btn-mode\" data-hc=\"uniform\">Uniform</button>\n<button type=\"button\" class=\"btn-mode\" data-hc=\"log\">Log</button>\n<button type=\"button\" class=\"btn-mode\" data-hc=\"design\">Designed</button>\n</div>\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Exposures per night\">\n<button type=\"button\" class=\"btn-mode\" data-nh=\"0\">All</button><button type=\"button\" class=\"btn-mode\" data-nh=\"8\">8</button><button type=\"button\" class=\"btn-mode\" data-nh=\"12\">12</button>\n</div>\n</div>\n<div class=\"row2\">\n<svg id=\"half-plot\" role=\"img\" aria-label=\"Fraction of trials recovered at P/2 against A1 squared minus A4 squared.\"></svg>\n<div class=\"hud-inner\" aria-live=\"polite\">\n<div class=\"hud-row hud-head\"><span class=\"hud-label\">Selected asteroid</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Asteroid</span><span class=\"hud-val--text\" id=\"hf-name\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Period</span><span class=\"hud-val--text\" id=\"hf-P\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">A₁² − A₄²</span><span class=\"hud-val--text\" id=\"hf-x\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">At P/2</span><span class=\"hud-val--text\" id=\"hf-y\" style=\"color: var(--gold)\">–</span></div>\n<svg id=\"hf-lc\" aria-hidden=\"true\"></svg>\n</div>\n</div>",
 "mech": "<div class=\"ctl\">\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Cadence\">\n<button type=\"button\" class=\"btn-mode\" data-preset=\"uniform\">Uniform</button>\n<button type=\"button\" class=\"btn-mode\" data-preset=\"log\">Log</button>\n<button type=\"button\" class=\"btn-mode\" data-preset=\"design\">Designed</button>\n<button type=\"button\" class=\"btn-mode\" data-preset=\"recommended\">Recommended</button>\n</div>\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Exposures per night\">\n<button type=\"button\" class=\"btn-mode\" data-n=\"8\">8</button><button type=\"button\" class=\"btn-mode\" data-n=\"9\">9</button><button type=\"button\" class=\"btn-mode\" data-n=\"10\">10</button><button type=\"button\" class=\"btn-mode\" data-n=\"11\">11</button><button type=\"button\" class=\"btn-mode\" data-n=\"12\">12</button>\n</div>\n</div>\n<svg id=\"mech-strip\" class=\"strip\" role=\"group\" aria-label=\"Exposure times across the night\"></svg>\n<div class=\"plot-wrap\">\n<canvas id=\"mech-heat\" aria-label=\"Posterior over trial period for all 165 asteroids, sorted by true period.\"></canvas>\n<svg id=\"mech-axis\" class=\"overlay\" aria-hidden=\"true\"></svg>\n<div class=\"tip\" id=\"mech-tip\" hidden></div>\n</div>\n<div class=\"row2\">\n<svg id=\"mech-win\" role=\"img\" aria-label=\"Spectral window of the cadence.\"></svg>\n<div class=\"hud-inner\" aria-live=\"polite\">\n<div class=\"hud-row hud-head\"><span class=\"hud-label\">Share of posterior mass</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">True period</span><span class=\"hud-val--green\" id=\"sh-true\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">P/2</span><span class=\"hud-val--text\" id=\"sh-half\" style=\"color: var(--gold)\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Reflection</span><span class=\"hud-val--red\" id=\"sh-refl\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Elsewhere</span><span class=\"hud-val--text\" id=\"sh-else\">–</span></div>\n</div>\n</div>",
 "drop": "<div class=\"ctl\">\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Exposures per night\">\n<button type=\"button\" class=\"btn-mode\" data-nd=\"8\">8</button><button type=\"button\" class=\"btn-mode\" data-nd=\"9\">9</button><button type=\"button\" class=\"btn-mode\" data-nd=\"10\">10</button><button type=\"button\" class=\"btn-mode\" data-nd=\"11\">11</button><button type=\"button\" class=\"btn-mode\" data-nd=\"12\">12</button>\n</div>\n</div>\n<svg id=\"drop-strip\" class=\"strip pick\" role=\"group\" aria-label=\"Exposures of the 25 cross-validation winners; select one to lose it\"></svg>\n<div class=\"row2\">\n<svg id=\"drop-bars\" class=\"bars\" role=\"img\" aria-label=\"Increase in held-out alias rate when each exposure is lost.\"></svg>\n<div class=\"hud-inner\" aria-live=\"polite\">\n<div class=\"hud-row hud-head\"><span class=\"hud-label\">Held-out alias rate</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Full night</span><span class=\"hud-val--green\" id=\"dr-full\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\" id=\"dr-lost-label\">Exposure lost</span><span class=\"hud-val--red\" id=\"dr-lost\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Change</span><span class=\"hud-val--text\" id=\"dr-delta\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Worst winner</span><span class=\"hud-val--text\" id=\"dr-worst\">–</span></div>\n</div>\n</div>",
 "noise": "<div class=\"ctl\">\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Exposures per night\">\n<button type=\"button\" class=\"btn-mode\" data-nn=\"8\">8</button><button type=\"button\" class=\"btn-mode\" data-nn=\"12\">12</button>\n</div>\n<div class=\"mode-pill\" role=\"group\" aria-label=\"Period band\">\n<button type=\"button\" class=\"btn-mode\" data-band=\"P<4.4\">P &lt; 4.4 h</button><button type=\"button\" class=\"btn-mode\" data-band=\"P>=4.4\">P ≥ 4.4 h</button>\n</div>\n<label class=\"sigma-field\"><span>σ</span> <input type=\"range\" id=\"noise-sigma\" min=\"0\" max=\"17\" step=\"1\" value=\"11\"> <span id=\"noise-sigma-val\">0.04 mag</span></label>\n</div>\n<div class=\"row2\">\n<svg id=\"noise-plot\" role=\"img\" aria-label=\"Held-out alias rate against photometric noise for uniform, log and designed cadences.\"></svg>\n<div class=\"hud-inner\" aria-live=\"polite\">\n<div class=\"hud-row hud-head\"><span class=\"hud-label\" id=\"noise-head\">Alias rate</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Uniform</span><span class=\"hud-val--red\" id=\"nz-uniform\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Log</span><span class=\"hud-val--text\" id=\"nz-log\" style=\"color: var(--blue)\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Designed</span><span class=\"hud-val--green\" id=\"nz-design\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Random 10–90%</span><span class=\"hud-val--text\" id=\"nz-random\">–</span></div>\n<div class=\"hud-row\"><span class=\"hud-label\">Designed floor</span><span class=\"hud-val--text\" id=\"nz-floor\">–</span></div>\n</div>\n</div>"
};

let figs = null;
function css(href) {
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise(res => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = l.onerror = res; document.head.appendChild(l); });
}

async function open(fig, name, btn) {
  const img = fig.querySelector(':scope > a'), live = fig.querySelector(':scope > .am-fig');
  const on = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', String(on));
  btn.textContent = on ? 'Static figure' : 'Interactive version';
  if (!on) { live.hidden = true; img.hidden = false; return; }
  if (!live) {
    btn.disabled = true; btn.textContent = 'Loading…';
    await Promise.all([css('/css/sim.css?v=81'), css('/css/aliasmass-figs.css?v=81')]);
    const host = document.createElement('div');
    host.className = 'am-fig'; host.id = name;
    host.innerHTML = `<p class="am-hint">${HINT[name]}</p>` + TEMPLATE[name];
    img.after(host); img.hidden = true;
    figs = figs || await import('./aliasmass-figs.js');
    await figs.mount(name);
    btn.disabled = false; btn.textContent = 'Static figure';
    return;
  }
  img.hidden = true; live.hidden = false; figs.mount(name);
}

const toggles = {};
for (const [id, name] of Object.entries(FIGS)) {
  const fig = document.getElementById(id); if (!fig) continue;
  const row = document.createElement('div'); row.className = 'am-toggle';
  const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Interactive version';
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', name);
  btn.addEventListener('click', () => open(fig, name, btn));
  row.appendChild(btn); fig.querySelector(':scope > figcaption').before(row);
  toggles[id] = { fig, name, btn };
}

// ?open=<figure id> (from /astcadence) opens that figure's interactive version on load
const want = new URLSearchParams(location.search).get('open');
if (want && Object.hasOwn(toggles, want)) {
  const { fig, name, btn } = toggles[want];
  open(fig, name, btn).then(() => fig.scrollIntoView({ block: 'start' }));
}
