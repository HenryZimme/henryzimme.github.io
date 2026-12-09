// paper-reader.js | reading aids for LaTeXML paper pages (aliasmass.html). Styles: css/paper-reader.css.
//  1. previews: a citation, equation, figure, table or section link shows its target in place
//     (hover or keyboard focus; on touch the first tap previews and the second follows the link)
//  2. long jumps land instantly, the target flashes (CSS :target), and a chip offers the way back
//  3. outline: sticky contents in the left margin at >= 1280px; a Contents button and sheet below that
//  4. tools: [data-copy] buttons, Table 2 as CSV, Table 2 opened in the interactive Figure 7
(() => {
  const doc = document.querySelector('.ltx_document');
  if (!doc) return;
  const root = document.documentElement;
  root.classList.add('has-paper-outline');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const el = (tag, attrs = {}, html = '') => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (html) e.innerHTML = html;
    return e;
  };
  const strip = node => { node.removeAttribute?.('id'); node.querySelectorAll?.('[id]').forEach(n => n.removeAttribute('id')); return node; };
  const byHash = h => { try { return document.getElementById(decodeURIComponent(h.slice(1))); } catch { return null; } };
  const tagText = (node, sel) => (node.querySelector(sel)?.textContent || '').replace(/[:\s]+$/, '').trim();

  // ------------------------------------------------------------ jumps and the way back
  const ret = el('div', { class: 'pr-return', role: 'group', 'aria-label': 'Return' });
  const retBack = el('button', { type: 'button' }, 'Back to where you were');
  const retClose = el('button', { type: 'button', 'aria-label': 'Dismiss' }, 'Dismiss');
  ret.append(retBack, retClose);
  document.body.appendChild(ret);
  let origin = null, echo = null;      // echo: the hash jump() just navigated to
  const hideReturn = () => { ret.dataset.open = 'false'; origin = null; };
  retBack.addEventListener('click', () => { hideReturn(); history.back(); });
  retClose.addEventListener('click', hideReturn);
  addEventListener('popstate', e => {
    // Chrome fires popstate for jump()'s own fragment navigation, and a browser may hand that entry a
    // copy of the state written just before. Back and Forward land on another hash, so they pass.
    if (echo !== null && location.hash === echo) { echo = null; return; }
    echo = null;
    hideReturn();
    const y = e.state && e.state.prY;
    if (typeof y === 'number') { root.style.scrollBehavior = 'auto'; scrollTo(0, y); requestAnimationFrame(() => { root.style.scrollBehavior = ''; }); }
  });
  addEventListener('scroll', () => {
    if (origin !== null && Math.abs(scrollY - origin) < innerHeight * 0.5) hideReturn();
  }, { passive: true });

  function jump(hash, { chip = false } = {}) {
    const t = byHash(hash);
    if (!t) return false;
    const far = Math.abs(t.getBoundingClientRect().top) > innerHeight * 1.5;
    const from = scrollY;
    if (far || reduce.matches) root.style.scrollBehavior = 'auto';
    history.replaceState({ ...(history.state || {}), prY: from }, '');
    if (location.hash === hash) {
      t.scrollIntoView();
      const flash = t.matches('section') ? t.querySelector(':scope > .ltx_title') : t;
      if (flash) { flash.style.animation = 'none'; void flash.offsetWidth; flash.style.animation = ''; }
    } else {
      echo = hash;
      location.hash = hash;
    }
    requestAnimationFrame(() => { root.style.scrollBehavior = ''; });
    if (chip && far) { setTimeout(() => { origin = from; ret.dataset.open = 'true'; }, 60); }
    return true;
  }

  // ------------------------------------------------------------ previews
  const card = el('div', { class: 'pr-card', 'aria-hidden': 'true', 'data-open': 'false' });
  document.body.appendChild(card);
  const cache = new Map();

  function build(hash) {
    if (cache.has(hash)) return cache.get(hash);
    let t = byHash(hash), body = null, label = 'Go to it';
    if (!t) return null;
    if (t.closest('figure.ltx_figure') && !t.matches('figure.ltx_figure')) t = t.closest('figure.ltx_figure');
    body = el('div', { class: 'pr-body' });
    if (t.matches('li.ltx_bibitem')) {
      const c = strip(t.cloneNode(true)); c.querySelector('.ltx_bibtag')?.remove();
      body.appendChild(c); label = 'Go to the reference';
    } else if (t.matches('table.ltx_equation, table.ltx_equationgroup')) {
      body.appendChild(strip(t.cloneNode(true)));
      const n = tagText(t, '.ltx_tag_equation').replace(/[()]/g, '');
      label = n ? `Go to equation ${n}` : 'Go to the equation';
    } else if (t.matches('figure.ltx_figure')) {
      const img = t.querySelector('img');
      if (img) body.appendChild(el('img', { src: img.currentSrc || img.getAttribute('src'), alt: '' }));
      const cap = t.querySelector(':scope > figcaption, :scope > .ltx_caption');
      if (cap) { const c = el('div', { class: 'pr-clamp' }); c.appendChild(strip(cap.cloneNode(true))); body.appendChild(c); }
      const n = tagText(t, '.ltx_tag_figure'); label = n ? `Go to ${n}` : 'Go to the figure';
    } else if (t.matches('figure.ltx_table')) {
      const cap = t.querySelector('.ltx_caption');
      if (cap) { const c = el('div', { class: 'pr-clamp' }); c.appendChild(strip(cap.cloneNode(true))); body.appendChild(c); }
      const n = tagText(t, '.ltx_tag_table'); label = n ? `Go to ${n}` : 'Go to the table';
    } else if (t.matches('.ltx_note')) {
      const c = strip(t.querySelector('.ltx_note_content').cloneNode(true));
      c.querySelectorAll('.pr-sr').forEach(n => n.remove());
      body.appendChild(c); label = null;
    } else if (t.matches('section')) {
      const h = t.querySelector(':scope > .ltx_title');
      if (h) { const d = el('div', { class: 'pr-title' }); d.append(...[...strip(h.cloneNode(true)).childNodes]); body.appendChild(d); }
      const p = t.querySelector('.ltx_p');
      if (p) { const c = el('div', { class: 'pr-clamp' }); c.appendChild(strip(p.cloneNode(true))); body.appendChild(c); }
      const n = h ? tagText(h, '.ltx_tag') : '';
      label = n ? `Go to ${/^Appendix/.test(n) ? n : 'section ' + n}` : 'Go to the section';
    } else {
      return null;
    }
    body.querySelectorAll('a').forEach(a => a.setAttribute('tabindex', '-1'));
    const out = { body, label };
    cache.set(hash, out);
    return out;
  }

  let current = null, showTimer = 0, hideTimer = 0;
  function show(link, mode) {
    clearTimeout(hideTimer);
    const hash = link.getAttribute('href'), c = build(hash);
    if (!c) return;
    if (current !== link) {
      card.replaceChildren(c.body.cloneNode(true));
      if (c.label) card.appendChild(el('a', { class: 'pr-go', href: hash, tabindex: '-1' }, c.label));
    }
    current = link; card.dataset.mode = mode;
    const r = link.getClientRects()[0] || link.getBoundingClientRect();
    const w = card.offsetWidth, h = card.offsetHeight;
    let side = 'below', top = r.bottom + 8;
    if (top + h > innerHeight - 12 && r.top - 8 - h > 12) { side = 'above'; top = r.top - 8 - h; }
    const left = Math.max(12, Math.min(r.left - 18, innerWidth - w - 12));
    card.style.top = `${top + scrollY}px`; card.style.left = `${left + scrollX}px`;
    card.dataset.side = side; card.dataset.open = 'true';
  }
  // closed, the card goes back to the corner once it has faded, so it never widens the page
  let parkTimer = 0;
  function hide() {
    clearTimeout(showTimer); card.dataset.open = 'false'; current = null;
    clearTimeout(parkTimer);
    parkTimer = setTimeout(() => { if (card.dataset.open !== 'true') { card.style.left = '0px'; card.style.top = '0px'; } }, 200);
  }
  const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 180); };

  const REF = 'a.ltx_ref[href^="#"]:not([href="#main"])';
  doc.querySelectorAll(REF).forEach(a => { if (a.title) { a.dataset.title = a.title; a.removeAttribute('title'); } });

  // footnotes: side notes in the right margin at >= 1280px (CSS), a preview card below that.
  // The note text stays in the reading order for screen readers at every width.
  const FN = 'a.pr-fn';
  const TRIG = `${REF}, ${FN}`;
  const wide = matchMedia('(min-width: 1280px)');
  for (const note of doc.querySelectorAll('.ltx_note.ltx_role_footnote')) {
    const mark = note.querySelector(':scope > .ltx_note_mark'), content = note.querySelector('.ltx_note_content');
    if (!mark || !content || !note.id) continue;
    content.querySelectorAll(':scope > .ltx_note_mark, .ltx_note_type').forEach(n => n.remove());
    const n = mark.textContent.trim();
    content.querySelector('.ltx_tag_note')?.before(el('span', { class: 'pr-sr' }, 'Footnote '));
    const a = el('a', { class: 'pr-fn', href: `#${note.id}`, 'aria-label': `Footnote ${n}` }, n);
    mark.replaceWith(a);
    const prev = note.previousSibling;   // LaTeX leaves a space before the mark: "minutes ²"
    if (prev && prev.nodeType === 3 && /\s$/.test(prev.data)) prev.data = prev.data.replace(/\s+$/, '');
  }
  const noteOf = a => a.closest('.ltx_note');
  const activate = (a, on) => noteOf(a)?.classList.toggle('is-active', on);
  const flashNote = a => {
    const o = noteOf(a)?.querySelector('.ltx_note_outer'); if (!o) return;
    o.classList.remove('is-flash'); void o.offsetWidth; o.classList.add('is-flash');
  };
  doc.addEventListener('pointerover', e => { const o = e.target.closest('.ltx_note_outer'); if (o && wide.matches) o.parentElement.classList.add('is-active'); });
  doc.addEventListener('pointerout', e => { const o = e.target.closest('.ltx_note_outer'); if (o && !o.contains(e.relatedTarget)) o.parentElement.classList.remove('is-active'); });

  let pointer = 'mouse';
  addEventListener('pointerdown', e => {
    pointer = e.pointerType;
    if (card.dataset.open === 'true' && !card.contains(e.target) && !e.target.closest(TRIG)) hide();
  }, true);
  doc.addEventListener('pointerover', e => {
    const a = e.target.closest(TRIG); if (!a || e.pointerType !== 'mouse') return;
    if (a.matches(FN) && wide.matches) { activate(a, true); return; }
    clearTimeout(hideTimer); clearTimeout(showTimer);
    showTimer = setTimeout(() => show(a, 'hover'), card.dataset.open === 'true' ? 60 : 220);
  });
  doc.addEventListener('pointerout', e => {
    const a = e.target.closest(TRIG); if (!a || e.pointerType !== 'mouse') return;
    if (a.matches(FN) && wide.matches) { activate(a, false); return; }
    if (e.relatedTarget && (a.contains(e.relatedTarget) || card.contains(e.relatedTarget))) return;
    clearTimeout(showTimer); hideSoon();
  });
  card.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  card.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideSoon(); });
  doc.addEventListener('focusin', e => {
    const a = e.target.closest(TRIG); if (!a || !a.matches(':focus-visible')) return;
    if (a.matches(FN) && wide.matches) activate(a, true); else show(a, 'focus');
  });
  doc.addEventListener('focusout', e => {
    const a = e.target.closest(TRIG); if (!a) return;
    if (a.matches(FN)) activate(a, false);
    hideSoon();
  });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (card.dataset.open === 'true') { const a = current; hide(); a?.focus(); }
    else if (ret.dataset.open === 'true') hideReturn();
  });
  addEventListener('resize', hide);

  doc.addEventListener('click', e => {
    const f = e.target.closest(FN);
    if (f) {
      e.preventDefault();
      if (wide.matches) flashNote(f);
      else if (current === f) hide();
      else show(f, pointer === 'touch' || pointer === 'pen' ? 'tap' : 'focus');
      return;
    }
    const a = e.target.closest(REF); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if ((pointer === 'touch' || pointer === 'pen') && current !== a && build(a.getAttribute('href'))) {
      e.preventDefault(); show(a, 'tap'); return;
    }
    if (jump(a.getAttribute('href'), { chip: true })) { e.preventDefault(); hide(); }
  });
  card.addEventListener('click', e => {
    const go = e.target.closest('.pr-go'); if (!go) return;
    e.preventDefault(); const h = go.getAttribute('href'); hide(); jump(h, { chip: true });
  });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-pr-jump]'); if (!a) return;
    if (jump(a.getAttribute('href'), { chip: true })) e.preventDefault();
  });

  // ------------------------------------------------------------ outline
  const abstract = doc.querySelector('.ltx_abstract');
  const tops = [];
  if (abstract) tops.push({ node: abstract, id: abstract.id || 'abstract', num: '', title: 'Abstract', subs: [] });
  if (abstract && !abstract.id) abstract.id = 'abstract';
  for (const s of doc.querySelectorAll(':scope > section.ltx_section, :scope > section.ltx_bibliography, :scope > section.ltx_appendix')) {
    const h = s.querySelector(':scope > .ltx_title'); if (!h || !s.id) continue;
    const parts = node => {
      const c = strip(node.cloneNode(true)); const tag = c.querySelector('.ltx_tag'); let num = '';
      if (tag) { num = tag.textContent.trim().replace(/^Appendix\s+/, ''); tag.remove(); }
      return { num, html: c.innerHTML.trim() };
    };
    const p = parts(h);
    const subs = [...s.querySelectorAll(':scope > section.ltx_subsection')].filter(x => x.id).map(x => ({ node: x, id: x.id, ...parts(x.querySelector(':scope > .ltx_title')) }));
    tops.push({ node: s, id: s.id, num: p.num, title: p.html, subs });
  }

  function outlineNav() {
    const nav = el('div', { class: 'pr-outline', role: 'navigation', 'aria-label': 'Contents' });  // not <nav>: subpages.css styles every nav as the fixed top bar
    const ol = el('ol');
    for (const t of tops) {
      const li = el('li', { 'data-id': t.id });
      li.appendChild(el('a', { href: `#${t.id}` }, `<span class="pr-num">${t.num}</span><span>${t.title}</span>`));
      if (t.subs.length) {
        const sub = el('ol');
        for (const s of t.subs) {
          const sl = el('li', { 'data-id': s.id });
          sl.appendChild(el('a', { href: `#${s.id}` }, `<span class="pr-num">${s.num}</span><span>${s.html}</span>`));
          sub.appendChild(sl);
        }
        li.appendChild(sub);
      }
      ol.appendChild(li);
    }
    nav.appendChild(ol);
    return nav;
  }

  const side = outlineNav();
  document.body.appendChild(side);

  const btn = el('button', { type: 'button', class: 'pr-contents-btn', 'aria-haspopup': 'dialog' }, 'Contents');
  const sheet = el('dialog', { class: 'pr-sheet', 'aria-labelledby': 'pr-sheet-h' });
  const head = el('div', { class: 'pr-sheet-head' }, '<h2 id="pr-sheet-h">Contents</h2>');
  const close = el('button', { type: 'button' }, 'Close');
  head.appendChild(close);
  const sheetNav = outlineNav(); sheetNav.removeAttribute('aria-label'); sheetNav.removeAttribute('role');
  sheet.append(head, sheetNav);
  document.body.append(btn, sheet);

  const centerIn = (box, li) => { if (li) box.scrollTop = li.offsetTop - box.clientHeight / 2 + li.offsetHeight / 2; };
  btn.addEventListener('click', () => {
    sheet.showModal();
    centerIn(sheetNav, sheetNav.querySelector('li li.is-current') || sheetNav.querySelector('li.is-current'));
  });
  close.addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', e => {
    if (e.target === sheet) { const r = sheet.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) sheet.close(); }
  });
  for (const nav of [side, sheetNav]) nav.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    if (sheet.open) sheet.close();
    jump(a.getAttribute('href'));
  });

  const head0 = document.getElementById('sec-top');
  let curTop = null, curSub = null, ticking = false;
  function mark(id, on) { for (const nav of [side, sheetNav]) nav.querySelector(`li[data-id="${CSS.escape(id)}"]`)?.classList.toggle('is-current', on); }
  function update() {
    ticking = false;
    const probe = 140;
    side.dataset.visible = String(!head0 || head0.getBoundingClientRect().bottom < 80);
    btn.classList.toggle('visible', scrollY > 400);
    let t = tops[0];
    for (const x of tops) if (x.node.getBoundingClientRect().top <= probe) t = x;
    let s = null;
    for (const x of t.subs) if (x.node.getBoundingClientRect().top <= probe) s = x;
    if (t.id !== curTop) { if (curTop) mark(curTop, false); mark(t.id, true); curTop = t.id; }
    const sid = s ? s.id : null;
    if (sid !== curSub) {
      if (curSub) mark(curSub, false);
      if (sid) mark(sid, true);
      curSub = sid;
    }
    const li = side.querySelector('li li.is-current') || side.querySelector('li.is-current');
    if (li && side.scrollHeight > side.clientHeight) {
      const top = li.offsetTop, bottom = top + li.offsetHeight;
      if (top < side.scrollTop + 24 || bottom > side.scrollTop + side.clientHeight - 24) centerIn(side, li);
    }
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();

  // ------------------------------------------------------------ tools
  async function copy(text, status) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = el('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    status.textContent = ok ? 'Copied' : 'Copying failed. Select the text and copy it instead.';
    clearTimeout(status._t); status._t = setTimeout(() => { status.textContent = ''; }, ok ? 2400 : 6000);
  }
  document.querySelectorAll('[data-copy]').forEach(b => {
    const status = b.parentElement.querySelector('.pr-status');
    b.addEventListener('click', () => copy(document.querySelector(b.dataset.copy).textContent.trim() + '\n', status));
  });

  // Table 2: recommended cadences
  const t2 = document.getElementById('S4.T2'), tab = t2?.querySelector('table.ltx_tabular');
  if (tab) {
    const tools = el('div', { class: 'pr-tools' });
    const csvBtn = el('button', { type: 'button' }, 'Copy as CSV');
    const fig7 = document.getElementById('S4.F7');
    const f7Btn = fig7 ? el('button', { type: 'button' }, 'Open in Figure 7') : null;
    const status = el('span', { class: 'pr-status', role: 'status' });
    tools.append(csvBtn);
    if (f7Btn) tools.append(el('span', { class: 'artifact-sep', 'aria-hidden': 'true' }, '/'), f7Btn);
    tools.append(status);
    t2.appendChild(tools);

    csvBtn.addEventListener('click', () => {
      const head = [...tab.querySelectorAll('thead tr:last-child th')].map(th => th.textContent.trim());
      const lines = [['exposure', ...head.slice(1).map(n => `N=${n} (h from start)`)].join(',')];
      for (const tr of tab.querySelectorAll('tbody tr')) lines.push([...tr.children].map(c => c.textContent.trim()).join(','));
      copy(lines.join('\n') + '\n', status);
    });

    f7Btn?.addEventListener('click', () => {
      const toggle = fig7.querySelector('.am-toggle button');
      if (toggle && toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
      jump('#S4.F7', { chip: true });
      const t0 = performance.now();
      (function pick() {
        const b = document.querySelector('#mech [data-preset="recommended"]');
        if (b && toggle && !toggle.disabled) { b.click(); return; }
        if (performance.now() - t0 < 10000) setTimeout(pick, 100);
      })();
    });
  }
})();
