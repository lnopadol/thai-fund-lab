/* Fund Lab — public plan gallery (Supabase REST, no login) */
(function () {
  'use strict';
  const SB_URL = 'https://tqbqotccsrqgqdlfcmrx.supabase.co';
  const SB_KEY = 'sb_publishable_pvLjoPdNBb-aDBnLAtH8yA_KOPrZQoi';
  const CODES_KEY = 'fundlab.gallery.codes.v1';
  const ADMIN_KEY = 'fundlab.gallery.admin';
  const FL = window.__fundlab;
  const { esc, fmtPct, fmtNum, fmtDate } = FL;
  const $ = (s, r = document) => r.querySelector(s);

  /* ---------- REST ---------- */
  class GalleryError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
  async function sb(path, body) {
    let r;
    try {
      r = await fetch(SB_URL + path, {
        method: body ? 'POST' : 'GET',
        headers: Object.assign({ apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Accept: 'application/json' }, body ? { 'Content-Type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) { throw new GalleryError('Could not reach the gallery. Check your connection and try again.', 'NET'); }
    let j = null; const t = await r.text(); try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
    if (!r.ok) {
      const code = j && j.code; const msg = j && (j.message || j.error_description || j.error || j.hint);
      if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01') throw new GalleryError('The gallery is being set up. Please check back soon.', 'SETUP');
      throw new GalleryError(msg ? String(msg) : `The gallery returned an error (${r.status}).`, code || r.status);
    }
    return j;
  }
  const rpc = (fn, args) => sb('/rest/v1/rpc/' + fn, args);
  const listPlans = () => sb('/rest/v1/plans?select=id,name,plan,notes,metrics,created_at,updated_at&order=created_at.desc&limit=500');

  /* ---------- local edit codes ---------- */
  const codes = () => { try { return JSON.parse(localStorage.getItem(CODES_KEY)) || {}; } catch (e) { return {}; } };
  const codeFor = name => name ? (codes()[String(name).toLowerCase()] || null) : null;
  function storeCode(name, code) { const c = codes(); c[name.toLowerCase()] = { name, code }; try { localStorage.setItem(CODES_KEY, JSON.stringify(c)); } catch (e) { } }
  function dropCode(name) { const c = codes(); delete c[String(name).toLowerCase()]; try { localStorage.setItem(CODES_KEY, JSON.stringify(c)); } catch (e) { } }
  const HID_KEY = 'fundlab.gallery.hiddenThisTab';
  const hiddenList = () => { try { return JSON.parse(sessionStorage.getItem(HID_KEY)) || []; } catch (e) { return []; } };
  const setHidden = l => { try { sessionStorage.setItem(HID_KEY, JSON.stringify(l.slice(-20))); } catch (e) { } };
  const adminCode = () => { try { return sessionStorage.getItem(ADMIN_KEY) || ''; } catch (e) { return ''; } };

  /* ---------- dialog ---------- */
  const dlg = $('#gl-dialog'), card = $('#gl-card'); let lastFocus = null; let dlgLocked = false;
  function openDlg(html, focusSel) { lastFocus = document.activeElement; card.innerHTML = html; dlg.hidden = false; const f = focusSel && card.querySelector(focusSel); (f || card.querySelector('input,textarea,button')).focus(); }
  function closeDlg() { if (dlgLocked) return; dlg.hidden = true; card.innerHTML = ''; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  dlg.addEventListener('click', e => { if (e.target === dlg) closeDlg(); if (e.target.closest('[data-close]')) closeDlg(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.hidden) closeDlg(); });
  function confirmDlg(title, msg, ok, danger) {
    return new Promise(res => {
      openDlg(`<h2 id="gl-title">${esc(title)}</h2><p>${msg}</p><div class="modal-actions gap"><button class="btn" type="button" id="cf-no">Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" id="cf-yes">${esc(ok)}</button></div>`, '#cf-yes');
      $('#cf-no').onclick = () => { closeDlg(); res(false); }; $('#cf-yes').onclick = () => { closeDlg(); res(true); };
    });
  }
  const setBusy = (btn, on, label) => { if (!btn) return; btn.disabled = on; if (label) btn.textContent = label; };
  const showErr = (msg) => { const e = $('#gl-err'); if (e) { e.textContent = msg; e.hidden = false; } };

  /* ---------- publish / update / delete ---------- */
  function sharedPlan() { const p = FL.planObj(); delete p.n; return p; }
  function validName(n) { n = n.replace(/\s+/g, ' ').trim(); if (n.length < 3) return [null, 'Please use at least 3 characters for the name.']; if (n.length > 40) return [null, 'Please keep the name to 40 characters or fewer.']; return [n, null]; }
  function notesField(v) { return `<label class="gl-field"><span>Your notes <em class="muted">(optional, up to 1,000 characters, shown publicly)</em></span><textarea id="gl-notes" maxlength="1000" rows="5">${esc((v || '').slice(0, 1000))}</textarea><span class="gl-count" id="gl-count"></span></label>`; }
  const privacy = '<p class="gl-warn"><b>Please don\'t include personal details</b> (your real name, phone, email, account numbers or how much you actually own). Everything you publish is public.</p>';
  function bindCount() { const t = $('#gl-notes'), c = $('#gl-count'); if (!t) return; const u = () => c.textContent = `${t.value.length} / 1,000`; t.addEventListener('input', u); u(); }

  function openPublish() {
    const st = FL.state;
    if (!st.funds.length) { FL.toast('Add a fund first.'); return; }
    if (!FL.calc()) { FL.toast('All funds are switched off. Turn at least one on first.'); return; }
    const mine = codeFor(st.gName);
    openDlg(`<h2 id="gl-title">Publish to the gallery</h2>
      <p>Share this mix so other beginners can learn from it. You get a private edit code to change or delete it later — no account needed.</p>
      ${mine ? `<p class="gl-note">This mix came from your published plan <b>${esc(mine.name)}</b>. To change that plan instead, close this and use <b>Update my published plan</b> in Your mix.</p>` : ''}
      <label class="gl-field"><span>Plan name <em class="muted">(3–40 characters, must be unique)</em></span><input id="gl-name" type="text" maxlength="40" autocomplete="off" placeholder="e.g. Calm three-fund starter"></label>
      ${notesField(st.notes)}
      ${privacy}
      <p class="gl-err" id="gl-err" role="alert" hidden></p>
      <div class="modal-actions gap"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="gl-go">Publish</button></div>`, '#gl-name');
    bindCount();
    $('#gl-go').onclick = async () => {
      const [name, err] = validName($('#gl-name').value); if (err) { showErr(err); $('#gl-name').focus(); return; }
      const notes = $('#gl-notes').value.slice(0, 1000); const btn = $('#gl-go'); setBusy(btn, true, 'Publishing…'); dlgLocked = true;
      try {
        const code = await rpc('publish_plan', { p_name: name, p_plan: sharedPlan(), p_notes: notes, p_metrics: FL.snapshot() });
        dlgLocked = false; const c = String(code || '').trim(); storeCode(name, c);
        FL.state.gName = name; FL.save(); renderOrigin(); gcache = null;
        showCode(name, c);
      } catch (e) { dlgLocked = false; setBusy(btn, false, 'Publish'); showErr(e.message); }
    };
  }
  function showCode(name, code) {
    dlgLocked = true;
    openDlg(`<h2 id="gl-title">Published: ${esc(name)}</h2>
      <p>Your plan is now in the gallery. This is your <b>edit code</b>. You need it to update or delete the plan.</p>
      <div class="gl-code" id="gl-code" aria-label="Edit code">${esc(code)}</div>
      <p class="gl-warn"><b>Save it now — it can't be shown again.</b> This browser remembers it too, but if you clear your browser data or switch device, only the code will let you edit.</p>
      <div class="modal-actions gap"><button class="btn" type="button" id="gl-copy">Copy code</button><button class="btn btn-primary" type="button" id="gl-saved">I've saved it</button></div>`, '#gl-copy');
    $('#gl-copy').onclick = async () => { try { await navigator.clipboard.writeText(code); FL.toast('Edit code copied'); } catch (e) { const r = document.createRange(); r.selectNodeContents($('#gl-code')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); FL.toast('Select the code and copy it'); } };
    $('#gl-saved').onclick = () => { dlgLocked = false; closeDlg(); };
  }
  function openUpdate() {
    const st = FL.state; const mine = codeFor(st.gName); if (!mine) return;
    if (!FL.calc()) { FL.toast('All funds are switched off. Turn at least one on first.'); return; }
    openDlg(`<h2 id="gl-title">Update “${esc(mine.name)}”</h2>
      <p>This replaces the published funds, weights and numbers with what is in your builder now.</p>
      ${notesField(st.notes)}${privacy}
      <p class="gl-err" id="gl-err" role="alert" hidden></p>
      <div class="modal-actions gap"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="gl-go">Update plan</button></div>`, '#gl-notes');
    bindCount();
    $('#gl-go').onclick = async () => {
      const btn = $('#gl-go'); setBusy(btn, true, 'Updating…');
      try { await rpc('update_plan', { p_name: mine.name, p_code: mine.code, p_plan: sharedPlan(), p_notes: $('#gl-notes').value.slice(0, 1000), p_metrics: FL.snapshot() }); gcache = null; closeDlg(); FL.toast('Published plan updated'); }
      catch (e) { setBusy(btn, false, 'Update plan'); showErr(e.message); }
    };
  }
  async function doDelete(name) {
    const mine = codeFor(name); if (!mine) return false;
    if (!await confirmDlg('Delete this plan?', `<b>${esc(mine.name)}</b> will be removed from the gallery for everyone. This can't be undone. Your builder is not affected.`, 'Delete plan', true)) return false;
    try { await rpc('delete_plan', { p_name: mine.name, p_code: mine.code }); dropCode(mine.name); if (FL.state.gName && FL.state.gName.toLowerCase() === mine.name.toLowerCase()) { FL.state.gName = null; FL.save(); } renderOrigin(); gcache = null; FL.toast('Plan deleted'); return true; }
    catch (e) { FL.toast(e.message); return false; }
  }

  /* ---------- "came from the gallery" strip in Your mix ---------- */
  function renderOrigin() {
    const box = $('#gallery-origin'); if (!box) return; const n = FL.state.gName;
    if (!n) { box.hidden = true; box.innerHTML = ''; return; }
    const mine = codeFor(n); box.hidden = false;
    box.innerHTML = mine
      ? `<span>Your published plan <b>${esc(mine.name)}</b>. Changes here stay private until you update it.</span><span class="go-btns"><button class="btn btn-sm" type="button" id="go-update">Update my published plan</button><button class="btn btn-sm btn-danger-ghost" type="button" id="go-delete">Delete</button></span>`
      : `<span>Copy of <b>${esc(n)}</b> from the gallery — an unsaved copy only you can see.</span><button class="btn btn-sm" type="button" id="go-clear">Got it</button>`;
  }
  document.addEventListener('click', e => {
    if (e.target.closest('#go-update')) openUpdate();
    else if (e.target.closest('#go-delete')) doDelete(FL.state.gName);
    else if (e.target.closest('#go-clear')) { FL.state.gName = null; FL.save(); renderOrigin(); }
  });

  /* ---------- gallery view ---------- */
  let gcache = null; let selected = null;
  const num = x => (x == null || !isFinite(+x)) ? null : +x;
  const pct1 = x => num(x) == null ? '—' : fmtPct(x * 100, 1);
  const vol1 = x => num(x) == null ? '—' : '±' + fmtPct(x * 100, 1);
  const shp = x => num(x) == null ? '—' : fmtNum(+x, 2);
  const nFunds = p => { const m = p.metrics || {}; if (num(m.n) != null) return m.n; return p.plan && Array.isArray(p.plan.f) ? p.plan.f.length : 0; };
  async function loadGallery(force) {
    const status = $('#gal-status');
    if (gcache && !force) { renderList(); return; }
    status.textContent = 'Loading plans…'; status.className = 'gal-status';
    try { const rows = await listPlans(); gcache = Array.isArray(rows) ? rows : []; renderList(); }
    catch (e) { gcache = null; $('#gal-table').hidden = true; status.innerHTML = `<b>${e.code === 'SETUP' ? 'Gallery is being set up.' : 'Could not load the gallery.'}</b> ${esc(e.code === 'SETUP' ? 'Plans will appear here soon. You can still build and share your own plan.' : e.message)}`; status.className = 'gal-status ' + (e.code === 'SETUP' ? 'is-setup' : 'is-error'); }
  }
  function renderList() {
    const admin = !!adminCode(); $('#gal-admin').textContent = admin ? 'Admin mode on · sign out' : 'Admin'; renderAdminTools(admin);
    if (!gcache) return;
    const q = $('#gal-q').value.trim().toLowerCase(); const sort = $('#gal-sort').value;
    let rows = (gcache || []).filter(p => !q || String(p.name).toLowerCase().includes(q));
    const key = { sharpe: p => num((p.metrics || {}).sharpe), risk: p => num((p.metrics || {}).vol), ret: p => num((p.metrics || {}).ret) }[sort];
    if (key) rows = rows.slice().sort((a, b) => { const x = key(a), y = key(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return sort === 'risk' ? x - y : y - x; });
    const status = $('#gal-status'); status.className = 'gal-status';
    status.textContent = !gcache.length ? 'No plans yet. Be the first: build a mix and press "Publish to gallery".' : rows.length ? `${rows.length} plan${rows.length > 1 ? 's' : ''}${q ? ' match' + (rows.length > 1 ? '' : 'es') + ' your search' : ''}.` : 'No plans match that name.';
    $('#gal-table').hidden = !rows.length;
    $('#gal-table thead tr').innerHTML = '<th scope="col">Plan</th><th scope="col">Date</th><th scope="col" class="r">Funds</th><th scope="col" class="r">Return</th><th scope="col" class="r">Risk</th><th scope="col" class="r">Return / risk</th><th scope="col" class="r">Worst fall</th>' + (admin ? '<th scope="col" class="r">Admin</th>' : '');
    $('#gal-rows').innerHTML = rows.map(p => { const m = p.metrics || {}; const mine = codeFor(p.name);
      return `<tr data-id="${esc(p.id)}" class="${selected === p.id ? 'is-sel' : ''}">
        <th scope="row" data-l="Plan"><button type="button" class="gal-name" data-open="${esc(p.id)}">${esc(p.name)}</button>${mine ? ' <span class="badge mine">Yours</span>' : ''}</th>
        <td data-l="Date">${esc(fmtDate((p.created_at || '').slice(0, 10)))}</td>
        <td data-l="Funds" class="r">${nFunds(p)}</td>
        <td data-l="Return" class="r ${num(m.ret) > 0 ? 'pos' : num(m.ret) < 0 ? 'neg' : ''}">${pct1(m.ret)}</td>
        <td data-l="Risk" class="r">${vol1(m.vol)}</td>
        <td data-l="Return / risk" class="r">${shp(m.sharpe)}</td>
        <td data-l="Worst fall" class="r ${num(m.mdd) < 0 ? 'neg' : ''}">${pct1(m.mdd)}</td>
        ${admin ? `<td data-l="Admin" class="r"><button type="button" class="btn btn-sm btn-danger-ghost" data-hide="${esc(p.id)}">Hide</button></td>` : ''}</tr>`; }).join('');
    $('#gal-admin').textContent = admin ? 'Admin mode on · sign out' : 'Admin';
  }
  async function openDetail(id, scroll) {
    const p = (gcache || []).find(x => x.id === id); const box = $('#gal-detail'); if (!p) return;
    selected = id; renderList();
    try { history.replaceState(null, '', '#gallery/' + encodeURIComponent(id)); } catch (e) { }
    await FL.ready();
    const m = p.metrics || {}; const plan = p.plan || {}; const f = Array.isArray(plan.f) ? plan.f : [];
    const offSet = new Set(Array.isArray(plan.o) ? plan.o.map(String) : []);
    const tot = f.reduce((s, x) => s + (+x[1] || 0), 0) || 1;
    const mine = codeFor(p.name);
    const fundRows = f.slice(0, 12).map(([fid, w], i) => { const fd = FL.fund(fid); const off = offSet.has(String(fid)) || (fd && offSet.has(fd.id));
      return `<li class="${off ? 'is-off' : ''}"><span class="mix-swatch" style="background:${FL.colors[i % FL.colors.length]}"></span><span class="gd-fund"><b>${esc(fd ? fd.code : fid)}</b>${off ? ' <span class="badge off">Switched off</span>' : ''}<span class="muted">${esc(fd ? (fd.name_en || fd.name_th || '') : 'Not in the current fund list')}</span></span>${fd ? FL.riskBadge(fd.risk) : ''}<span class="gd-w">${fmtPct((+w || 0) / tot * 100, 1)}</span></li>`; }).join('');
    box.hidden = false;
    box.innerHTML = `<div class="panel-head"><h2 id="gd-title">${esc(p.name)}</h2><button class="icon-btn" type="button" id="gd-close" aria-label="Close plan details"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>
      <p class="small muted">Published ${esc(fmtDate((p.created_at || '').slice(0, 10)))}${p.updated_at && p.updated_at.slice(0, 10) !== (p.created_at || '').slice(0, 10) ? ' · updated ' + esc(fmtDate(p.updated_at.slice(0, 10))) : ''} · ฿${esc(Math.round(+plan.a || 0).toLocaleString('en-US'))} example amount · return based on ${esc(FL.SRC_LABEL[plan.s] || m.basis || '—')}</p>
      <h3 class="gd-h">Funds and weights</h3><ul class="gd-funds">${fundRows || '<li class="muted">No funds.</li>'}</ul>
      <h3 class="gd-h">The numbers</h3>
      <table class="gd-metrics"><thead><tr><th></th><th class="r">When saved<span>${esc(m.asof ? 'prices to ' + fmtDate(m.asof) : '')}</span></th><th class="r">Today<span id="gd-today-asof">calculating…</span></th></tr></thead><tbody id="gd-mbody">${metricRows(m, null)}</tbody></table>
      <h3 class="gd-h">Author's notes</h3>${p.notes ? `<div class="gd-notes">${esc(p.notes)}</div>` : '<p class="small muted">No notes.</p>'}
      <div class="gd-actions"><button class="btn btn-primary" type="button" id="gd-copy">Copy to my builder</button>${mine ? '<button class="btn btn-danger-ghost" type="button" id="gd-delete">Delete my plan</button>' : ''}</div>
      <p class="small muted" style="margin-top:var(--space-3)">Copying makes a private, unsaved version in your builder. The original stays as it is.</p>`;
    if (scroll && window.matchMedia('(max-width:1023px)').matches) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#gd-close').onclick = () => { box.hidden = true; selected = null; renderList(); try { history.replaceState(null, '', '#gallery'); } catch (e) { } };
    $('#gd-copy').onclick = () => copyToBuilder(p);
    if (mine) $('#gd-delete').onclick = async () => { if (await doDelete(p.name)) { box.hidden = true; selected = null; loadGallery(true); } };
    try { const r = await FL.calcPlan(plan); if (selected !== id) return; $('#gd-mbody').innerHTML = metricRows(m, r && r.snap); $('#gd-today-asof').textContent = r && r.snap && r.snap.asof ? 'prices to ' + fmtDate(r.snap.asof) : 'not available'; }
    catch (e) { const t = $('#gd-today-asof'); if (t) t.textContent = 'not available'; }
  }
  function metricRows(m, t) {
    const rows = [['Expected return', 'ret', pct1, 'up'], ['Risk (volatility)', 'vol', vol1, 'down'], ['Return per unit of risk', 'sharpe', shp, 'up'], ['Worst past fall', 'mdd', pct1, 'up'], ['Diversification benefit', 'div', pct1, 'up'], ['Yearly fees (TER)', 'ter', x => num(x) == null ? '—' : fmtPct(x * 100, 2), 'down']];
    return rows.map(([l, k, f]) => `<tr><th scope="row">${l}</th><td class="r">${f(m[k])}</td><td class="r">${t ? f(t[k]) : '<span class="skel" style="display:inline-block;width:3.5em"></span>'}</td></tr>`).join('')
      + `<tr><th scope="row">Funds counted</th><td class="r">${m.n != null ? esc(m.n) : '—'}</td><td class="r">${t ? esc(t.n) : ''}</td></tr>`;
  }
  async function copyToBuilder(p) {
    if (FL.state.funds.length && !await confirmDlg('Replace your current mix?', 'Copying this plan replaces the funds, weights and notes in your builder. If you want to keep your current mix, press Cancel and save a share link or CSV first.', 'Copy to my builder')) return;
    const plan = Object.assign({}, p.plan || {}); delete plan.g;
    if (!FL.loadPlan(plan, p.notes || '', p.name)) { FL.toast('This plan could not be loaded.'); return; }
    location.hash = ''; FL.toast(`Copied “${p.name}” to your builder`);
  }

  /* ---------- admin ---------- */
  function openAdmin() {
    if (adminCode()) { try { sessionStorage.removeItem(ADMIN_KEY); } catch (e) { } renderList(); FL.toast('Admin mode off'); return; }
    openDlg(`<h2 id="gl-title">Admin</h2><p>Enter the admin code to hide plans from the gallery. It is kept only for this browser tab.</p>
      <label class="gl-field"><span>Admin code</span><input id="gl-admin-code" type="password" autocomplete="off"></label>
      <div class="modal-actions gap"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="gl-go">Continue</button></div>`, '#gl-admin-code');
    const go = () => { const v = $('#gl-admin-code').value.trim(); if (!v) return; try { sessionStorage.setItem(ADMIN_KEY, v); } catch (e) { } closeDlg(); renderList(); FL.toast('Admin mode on — Hide buttons added'); };
    $('#gl-go').onclick = go; $('#gl-admin-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  }
  async function hidePlan(id) {
    const p = (gcache || []).find(x => x.id === id); if (!p) return;
    if (!await confirmDlg('Hide this plan?', `<b>${esc(p.name)}</b> will disappear from the public gallery.`, 'Hide plan', true)) return;
    try { await rpc('admin_hide', { p_name: p.name, p_admin: adminCode(), p_hidden: true }); setHidden(hiddenList().filter(n => n.toLowerCase() !== p.name.toLowerCase()).concat([p.name])); FL.toast('Plan hidden'); if (selected === id) { $('#gal-detail').hidden = true; selected = null; } loadGallery(true); }
    catch (e) { if (/admin code/i.test(e.message)) { try { sessionStorage.removeItem(ADMIN_KEY); } catch (_) { } renderList(); } FL.toast(e.message); }
  }

  function renderAdminTools(admin) {
    const box = $('#gal-admin-tools'); if (!admin) { box.hidden = true; box.innerHTML = ''; return; }
    const hl = hiddenList(); box.hidden = false;
    box.innerHTML = `<h3>Admin: hidden plans</h3><p class="small muted">Hidden plans no longer appear in the list. To bring one back, type its exact name.</p>
      ${hl.length ? `<ul class="gal-hidden">${hl.map(n => `<li><span>${esc(n)}</span><button type="button" class="btn btn-sm" data-unhide="${esc(n)}">Unhide</button></li>`).join('')}</ul>` : ''}
      <div class="gal-unhide"><input id="gal-unhide-name" type="text" maxlength="40" placeholder="Exact plan name" aria-label="Name of the plan to unhide"><button type="button" class="btn btn-sm" id="gal-unhide-go">Unhide</button></div>`;
  }
  async function unhide(name) {
    name = String(name || '').trim(); if (!name) return;
    try { const ok = await rpc('admin_hide', { p_name: name, p_admin: adminCode(), p_hidden: false }); setHidden(hiddenList().filter(n => n.toLowerCase() !== name.toLowerCase())); FL.toast(ok ? `“${name}” is visible again` : `No plan called “${name}”`); loadGallery(true); }
    catch (e) { if (/admin code/i.test(e.message)) { try { sessionStorage.removeItem(ADMIN_KEY); } catch (_) { } } FL.toast(e.message); renderList(); }
  }
  $('#gal-admin-tools').addEventListener('click', e => { const u = e.target.closest('[data-unhide]'); if (u) unhide(u.dataset.unhide); if (e.target.closest('#gal-unhide-go')) unhide($('#gal-unhide-name').value); });

  /* ---------- routing ---------- */
  function route() {
    const h = location.hash; const m = h.match(/^#gallery(?:\/([^?#&]+))?/);
    const gal = !!m; $('#gallery-view').hidden = !gal; $('#builder-view').hidden = gal;
    $('#nav-gallery').classList.toggle('is-active', gal); $('#nav-gallery').setAttribute('aria-current', gal ? 'page' : 'false');
    if (gal) { const want = m[1] ? decodeURIComponent(m[1]) : null; window.scrollTo(0, 0); loadGallery(false).then(() => { if (want && gcache && gcache.some(p => p.id === want)) openDetail(want, false); }); }
  }
  window.addEventListener('hashchange', route);
  $('#gal-back').addEventListener('click', e => { e.preventDefault(); location.hash = ''; });
  $('#btn-publish').addEventListener('click', openPublish);
  $('#gal-refresh').addEventListener('click', () => loadGallery(true));
  let qt; $('#gal-q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => gcache && renderList(), 80); });
  $('#gal-sort').addEventListener('change', () => gcache && renderList());
  $('#gal-admin').addEventListener('click', openAdmin);
  $('#gal-rows').addEventListener('click', e => { const h = e.target.closest('[data-hide]'); if (h) { hidePlan(h.dataset.hide); return; } const o = e.target.closest('[data-open]'); if (o) { openDetail(o.dataset.open, true); return; } const tr = e.target.closest('tr[data-id]'); if (tr && !e.target.closest('button')) openDetail(tr.dataset.id, true); });

  window.FLGallery = { renderOrigin, route, _sb: sb };
  renderOrigin(); route();
})();
