/* Fund Lab — app */
(function () {
  'use strict';
  const M = window.FLMath;
  const MAX_FUNDS = 12;
  const RF = 0.015; // Thai risk-free assumption
  const STORE_KEY = 'fundlab.plan.v1';
  const COLORS = ['#2F6690', '#D1603D', '#3F8F4E', '#B88700', '#5468B8', '#B5477A', '#1F8A80', '#9A5B34', '#7B52A8', '#6B8E23', '#1D3F6E', '#4A4A4A'];
  const colorOf = id => { const k = state.funds.indexOf(id); return COLORS[(k < 0 ? 0 : k) % COLORS.length]; };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- state ---------------- */
  let INDEX = null; let BYID = new Map(); let BYCODE = new Map();
  const HIST = new Map(); // id -> prepared hist | 'loading' | 'missing'
  const state = { gName: null, funds: [], w: {}, off: {}, amount: 100000, notes: '', src: 'h3', cap: true, touched: false, lines: false };
  let lastCalc = null; let lastAll = null; let proposal = null;
  const isOn = id => !state.off[id];
  const onIds = () => state.funds.filter(isOn);
  let charts = { growth: null, scatter: null };

  /* ---------------- formatting ---------------- */
  const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const fmtBaht = n => (n == null || !isFinite(n)) ? '—' : (n < 0 ? '−฿' : '฿') + nf0.format(Math.abs(Math.round(n)));
  const fmtPct = (x, d = 1, sign = false) => (x == null || !isFinite(x)) ? '—' : ((sign && x > 0) ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d) + '%';
  const fmtNum = (x, d = 2) => (x == null || !isFinite(x)) ? '—' : (x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
  const fmtDate = t => { if (t == null) return '—'; const d = typeof t === 'string' ? new Date(t + 'T00:00:00Z') : new Date(t); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  const fmtMonth = t => new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fmtAUM = n => { if (n == null || !isFinite(n)) return '—'; if (n >= 1e9) return '฿' + (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'bn'; if (n >= 1e6) return '฿' + (n / 1e6).toFixed(0) + 'm'; return fmtBaht(n); };
  const cls = x => x == null ? '' : x > 0 ? 'pos' : x < 0 ? 'neg' : '';
  const RISK_LABEL = { 1: 'Low', 2: 'Low–moderate', 3: 'Low–moderate', 4: 'Low–moderate', 5: 'Moderately high', 6: 'High', 7: 'High', 8: 'Very high' };
  const riskBadge = r => r ? `<span class="badge risk risk-${r}" title="SEC risk level ${r} of 8: ${RISK_LABEL[r] || ''}">Risk ${r}</span>` : '<span class="badge risk risk-na">Risk ?</span>';

  /* ---------------- explainers ---------------- */
  const INFO = {
    amount: '<p>The total you plan to invest. Fund Lab splits it by your weights so you can see the baht going into each fund, the yearly fee in baht, and what past swings would have meant in money.</p>',
    retsource: '<p><strong>Price history, last 3 years</strong> uses each fund\'s actual price (NAV) change over the last 3 years, turned into a per-year figure. It is the same for every fund, so comparisons are fair.</p><p><strong>Factsheet</strong> uses the return the fund company reports. 3- and 5-year figures are per year. 1-year results can be very lucky or unlucky — don\'t lean on them.</p><p>None of these predicts the future.</p>',
    ret: '<p>A weighted average of each fund\'s past yearly return. It tells you roughly what this mix <em>did</em>, not what it will do.</p>',
    vol: '<p><strong>Volatility</strong> measures how much the value bounces around in a typical year. About two years in three, the yearly result lands within ± this amount of the average.</p><p>It is calculated from weekly prices over 3 years and takes into account how the funds move together — that is why it is often lower than the average of the funds.</p>',
    sharpe: '<p><strong>Return per unit of risk</strong> (the Sharpe ratio): (expected return − 1.5%) ÷ volatility.</p><p>1.5% is our assumption for a near risk-free Thai return (deposits or short government bonds). Higher is better: you are paid more for each bump in the road. Above 0.5 is decent; above 1 is very good for a long period.</p>',
    mdd: '<p><strong>Maximum drawdown</strong> is the biggest fall from a high point to a low point in the past, using the mix rebalanced to your weights.</p><p>Ask yourself honestly: could you watch your money fall this much without selling?</p>',
    div: '<p><strong>Diversification benefit</strong> = the average volatility of your funds (weighted) minus the volatility of the mix.</p><p>It is the risk that disappears simply because your funds don\'t all fall at the same time. Funds that move together give almost no benefit.</p><p>"Like N equal funds" counts how spread out your weights are (1 ÷ sum of squared weights).</p>',
    fees: '<p>The weighted <strong>total expense ratio (TER)</strong> — what the funds charge each year, taken out of the price. You never see a bill, but it reduces your return every year.</p><p>The baht figure is your amount × TER. Front-end and back-end fees (charged when you buy or sell) are shown on each fund card.</p>',
    growth: '<p>Shows how ฿100 would have grown if you had held your mix since the start of the chart, topped back to your weights at every data point (rebalancing).</p><p>The chart can only start when <em>every</em> fund in your mix has a price. Past data is monthly until Oct 2023 and weekly after that.</p>',
    scenarios: '<p>What your mix would have done in real past episodes, if you had bought at the start and simply held. These are history lessons, not forecasts.</p>',
    scatter: '<p>Each fund is placed by its risk (volatility, across) and its return (up). The dashed curve is the <strong>efficient frontier</strong>: the lowest-risk way to reach each level of return using only your chosen funds (no borrowing, no short selling).</p><p>If your mix sits to the right of the curve, a different split of the same funds had the same return with less risk.</p>',
    corr: '<p><strong>Correlation</strong> runs from −1 to +1. +1 means two funds always move in the same direction; 0 means no link; negative means they tend to move opposite ways.</p><p>Mixing funds with low correlation is the main way to cut risk without giving up return.</p>'
  };

  const AMC_TH = { 'SCB': 'ไทยพาณิชย์ scbam', 'Krung Thai': 'กรุงไทย ktam', 'Eastspring': 'อีสท์สปริง', 'Principal': 'พรินซิเพิล', 'Krungsri': 'กรุงศรี', 'Kiatnakin Phatra': 'เกียรตินาคินภัทร kkp', 'Land And Houses': 'แลนด์ แอนด์ เฮ้าส์ lh', 'MFC': 'เอ็มเอฟซี', 'UOB': 'ยูโอบี', 'Kasikorn': 'กสิกร กสิกรไทย kasset', 'Tisco': 'ทิสโก้', 'BBL': 'บัวหลวง bblam', 'One': 'วรรณ', 'Talis': 'ทาลิส', 'Asset Plus': 'แอสเซท พลัส', 'Daol': 'ดาโอ', 'Aberdeen': 'อเบอร์ดีน', 'First Plus': 'เฟิสท์ พลัส', 'AIA': 'เอไอเอ', 'Xspring': 'เอ็กซ์สปริง', 'Phillip': 'ฟิลลิป', 'Sawakami': 'ซาวาคามิ' };
  /* ---------------- data loading ---------------- */
  function histFile(f) {
    if (f.hist) { let h = String(f.hist); if (!/\.json$/i.test(h)) h += '.json'; return h.includes('/') ? 'data/' + h.replace(/^\/?(data\/)?/, '') : 'data/hist/' + h; }
    return 'data/hist/' + String(f.id).replace(/\|/g, '__').replace(/[^A-Za-z0-9_-]/g, '_') + '.json';
  }
  async function loadHist(id) {
    const f = BYID.get(id); if (!f) return;
    if (HIST.has(id)) return;
    if (f.has_hist === false) { HIST.set(id, 'missing'); return; }
    HIST.set(id, 'loading');
    try {
      const r = await fetch(histFile(f)); if (!r.ok) throw new Error(r.status);
      const j = await r.json(); const H = M.prepHist(j);
      HIST.set(id, H.pts.length >= 2 ? H : 'missing');
    } catch (e) { HIST.set(id, 'missing'); }
  }
  const getH = id => { const h = HIST.get(id); return (h && typeof h === 'object') ? h : null; };

  async function loadIndex() {
    const status = $('#search-status');
    try {
      const r = await fetch('data/index.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status);
      INDEX = await r.json();
    } catch (e) {
      status.textContent = 'Could not load the fund list. Please refresh the page.'; return false;
    }
    for (const f of INDEX.funds) {
      BYID.set(f.id, f); if (f.code) BYCODE.set(String(f.code).toUpperCase(), f);
      const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9ก-๙]/g, '');
      f._c = norm(f.code); f._a = norm(f.abbr);
      f._h = [f.code, f.abbr, f.name_en, f.name_th, f.amc, AMC_TH[f.amc], f.tax].filter(Boolean).join(' ').toLowerCase();
    }
    $('#search').disabled = false;
    status.textContent = `${nf0.format(INDEX.funds.length)} fund classes available. Start typing to search.`;
    const asof = `Prices as of <strong>${fmtDate(INDEX.nav_as_of)}</strong> · Factsheets as of <strong>${fmtDate(INDEX.factsheet_as_of)}</strong> · Updated weekly from the SEC Thailand Open API`;
    $('#data-badge').innerHTML = (INDEX.mock ? '<span class="mock">MOCK DATA</span>' : '') + asof;
    $('#footer-asof').innerHTML = `Data: SEC Thailand Open API (fund profiles, factsheets and daily NAV). Prices (NAV) as of ${fmtDate(INDEX.nav_as_of)}; factsheet figures as of ${fmtDate(INDEX.factsheet_as_of)}; file generated ${fmtDate((INDEX.generated || '').slice(0, 10))}. Figures may be incomplete or out of date — always check the fund's own factsheet.` + (INDEX.mock ? ' <strong>This build is using MOCK data for testing.</strong>' : '');
    return true;
  }

  /* ---------------- search ---------------- */
  let results = []; let activeIdx = -1;
  function runSearch() {
    if (!INDEX) return;
    const qRaw = $('#search').value.trim(); const q = qRaw.toLowerCase();
    const qn = q.replace(/[^a-z0-9ก-๙]/g, '');
    const fType = $('#f-type').value, fRisk = $('#f-risk').value, fTax = $('#f-tax').value;
    const list = $('#search-results'); const status = $('#search-status');
    if (!q && !fType && !fRisk && !fTax) { list.hidden = true; list.innerHTML = ''; $('#search-combo').setAttribute('aria-expanded', 'false'); status.textContent = `${nf0.format(INDEX.funds.length)} fund classes available. Start typing to search.`; return; }
    let rlo = 0, rhi = 9; if (fRisk) { const p = fRisk.split('-').map(Number); rlo = p[0]; rhi = p[1] || p[0]; }
    const toks = q.split(/\s+/).filter(Boolean);
    const out = [];
    for (const f of INDEX.funds) {
      if (fType && f.type !== fType) continue;
      if (fRisk && !(f.risk >= rlo && f.risk <= rhi)) continue;
      if (fTax && f.tax !== fTax) continue;
      let s;
      if (!q) s = 5;
      else if (qn && f._c === qn) s = 0;
      else if (qn && f._c.startsWith(qn)) s = 1;
      else if (qn && f._a && f._a.startsWith(qn)) s = 2;
      else if (qn && f._c.includes(qn)) s = 3;
      else if (toks.every(t => f._h.includes(t))) s = 4;
      else continue;
      out.push([s, f]);
    }
    out.sort((a, b) => a[0] - b[0] || (b[1].has_hist === true) - (a[1].has_hist === true) || (b[1].aum || 0) - (a[1].aum || 0) || a[1].code.length - b[1].code.length);
    const total = out.length; results = out.slice(0, 40).map(x => x[1]); activeIdx = results.length ? 0 : -1;
    const hl = (s) => { s = esc(s); if (!qRaw || qRaw.length < 1) return s; const i = s.toLowerCase().indexOf(esc(qRaw).toLowerCase()); return i < 0 ? s : s.slice(0, i) + '<mark>' + s.slice(i, i + esc(qRaw).length) + '</mark>' + s.slice(i + esc(qRaw).length); };
    list.innerHTML = results.map((f, i) => {
      const inPlan = state.funds.includes(f.id);
      return `<li role="option" id="opt-${i}" data-id="${esc(f.id)}" aria-selected="${i === activeIdx}" class="${inPlan ? 'in-plan' : ''}">
        <div style="min-width:0"><div class="r-code">${hl(f.code)} ${f.tax ? `<span class="badge tax">${esc(f.tax)}</span>` : ''}</div>
        <div class="r-name">${hl(f.name_en || f.name_th || '')}${f.amc ? ' · ' + esc(f.amc) : ''}</div>
        <div class="r-name">${esc(f.type || '')}${f.region ? ' · ' + esc(f.region) : ''}${f.fees && f.fees.ter != null ? ' · fee ' + fmtPct(f.fees.ter, 2) : ''}</div></div>
        <div class="r-meta">${riskBadge(f.risk)}<span class="r-add">${inPlan ? 'Added' : '+ Add'}</span></div></li>`;
    }).join('') || '';
    list.hidden = !results.length;
    $('#search-combo').setAttribute('aria-expanded', String(!!results.length));
    status.textContent = total ? (total > 40 ? `Showing the top 40 of ${nf0.format(total)} matches — keep typing to narrow down.` : `${total} match${total === 1 ? '' : 'es'}. Press Enter or tap to add.`) : 'No funds match. Check the code, or try part of the name or the fund company.';
  }
  function setActive(i) {
    const items = $$('#search-results li'); if (!items.length) return;
    activeIdx = (i + items.length) % items.length;
    items.forEach((li, k) => li.setAttribute('aria-selected', String(k === activeIdx)));
    items[activeIdx].scrollIntoView({ block: 'nearest' });
    $('#search').setAttribute('aria-activedescendant', 'opt-' + activeIdx);
  }

  /* ---------------- plan editing ---------------- */
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 2600); }
  function equalWeights() {
    const n = state.funds.length; if (!n) return;
    const base = Math.floor(1000 / n) / 10; let rem = Math.round((100 - base * n) * 10) / 10;
    state.funds.forEach((id, i) => { state.w[id] = base + (i < Math.round(rem * 10) ? 0.1 : 0); state.w[id] = Math.round(state.w[id] * 10) / 10; });
  }
  function normalize() {
    const tot = totalW(); if (!state.funds.length) return;
    if (tot <= 0) { equalWeights(); return; }
    state.funds.forEach(id => state.w[id] = Math.round((state.w[id] || 0) / tot * 1000) / 10);
    const diff = Math.round((100 - totalW()) * 10) / 10;
    if (diff) { const big = state.funds.reduce((a, b) => (state.w[a] >= state.w[b] ? a : b)); state.w[big] = Math.round((state.w[big] + diff) * 10) / 10; }
  }
  const totalW = () => Math.round(state.funds.reduce((s, id) => s + (+state.w[id] || 0), 0) * 10) / 10;

  async function addFund(id) {
    if (state.funds.includes(id)) { toast('That fund is already in your mix.'); return; }
    if (state.funds.length >= MAX_FUNDS) { toast(`You can compare up to ${MAX_FUNDS} funds. Remove one to add another.`); return; }
    state.funds.push(id);
    if (!state.touched) equalWeights(); else state.w[id] = Math.max(0, Math.round((100 - totalW()) * 10) / 10);
    proposal = null; renderMix(); renderAll(); save();
    const f = BYID.get(id); toast(`Added ${f ? f.code : id}`);
    await loadHist(id); renderAll();
  }
  function removeFund(id) {
    state.funds = state.funds.filter(x => x !== id); delete state.w[id]; delete state.off[id];
    if (!state.touched) equalWeights();
    proposal = null; renderMix(); renderAll(); save();
  }

  function renderMix() {
    const box = $('#mix-list');
    $('#fund-count').textContent = `${state.funds.length} / ${MAX_FUNDS}`;
    $('#fund-count').classList.toggle('full', state.funds.length >= MAX_FUNDS);
    $('#btn-equal').disabled = $('#btn-normalize').disabled = !state.funds.length;
    if (!state.funds.length) { box.innerHTML = '<div class="mix-empty">No funds yet. Search above and add two or more funds to compare.</div>'; updateTotals(); return; }
    box.innerHTML = state.funds.map((id, i) => {
      const f = BYID.get(id) || { code: id, name_en: 'Unknown fund (not in the current list)' };
      const c = COLORS[i % COLORS.length]; const w = state.w[id] || 0; const on = isOn(id); const dis = on ? '' : 'disabled';
      return `<div class="mix-row${on ? '' : ' is-off'}" data-id="${esc(id)}">
        <span class="mix-swatch" style="background:${c}"></span>
        <div class="mix-id"><button class="mix-code" type="button" data-goto="${esc(id)}" title="See fund facts">${esc(f.code)}</button>
          <div class="mix-name">${esc(f.name_en || f.name_th || '')}</div></div>
        <div class="mix-right">${riskBadge(f.risk)}<label class="tgl" title="${on ? 'Switch off to see your mix without this fund' : 'Switch back on'}"><input type="checkbox" role="switch" data-on="${esc(id)}" ${on ? 'checked' : ''} aria-label="Include ${esc(f.code)} in the results"><span class="tgl-track" aria-hidden="true"></span><span class="tgl-txt" aria-hidden="true">${on ? 'On' : 'Off'}</span></label><button class="icon-btn" type="button" data-remove="${esc(id)}" aria-label="Remove ${esc(f.code)}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>
        <div class="mix-ctrl">
          <input type="range" min="0" max="100" step="1" value="${w}" data-w="${esc(id)}" ${dis} aria-label="Weight of ${esc(f.code)}" style="--c:${c};--fill:${w}%">
          <span class="pct-input"><input type="number" min="0" max="100" step="0.1" value="${w}" data-wn="${esc(id)}" ${dis} aria-label="Weight of ${esc(f.code)} in percent"><span aria-hidden="true">%</span></span>
          <span class="mix-baht" data-baht="${esc(id)}">${on ? fmtBaht(state.amount * w / 100) : 'switched off'}</span>
        </div></div>`;
    }).join('');
    updateTotals(); renderOffNote(); if (window.FLGallery) window.FLGallery.renderOrigin();
  }
  function renderOffNote() {
    const box = $('#off-note'); const off = state.funds.filter(id => !isOn(id));
    if (!off.length) { box.hidden = true; box.innerHTML = ''; return; }
    const codes = off.map(id => esc((BYID.get(id) || { code: id }).code));
    const nOn = state.funds.length - off.length;
    box.hidden = false;
    box.innerHTML = `<span>${nOn ? `<b>${off.length} fund${off.length > 1 ? 's' : ''} switched off</b> (${codes.join(', ')}); the other${nOn > 1 ? 's are' : ' is'} scaled up to fill 100% in the results.` : '<b>All funds are switched off.</b> Turn at least one on to see results.'}</span><button class="btn btn-sm" id="btn-allon" type="button">Turn all on</button>`;
  }
  function updateTotals() {
    const tot = totalW(); const row = $('#total-row');
    $('#total-pct').textContent = (Math.round(tot * 10) / 10) + '%';
    const ok = Math.abs(tot - 100) < 0.05;
    row.classList.toggle('ok', ok && state.funds.length > 0); row.classList.toggle('off', !ok && state.funds.length > 0);
    $('#total-note').textContent = !state.funds.length ? '' : ok ? `${fmtBaht(state.amount)} fully allocated` : tot < 100 ? `${(100 - tot).toFixed(1)}% left to allocate — results assume weights scaled to 100%. Tap "Make it 100%".` : `${(tot - 100).toFixed(1)}% too much — results assume weights scaled to 100%. Tap "Make it 100%".`;
  }
  function syncRow(id) {
    const w = state.w[id] || 0;
    const r = $(`input[data-w="${CSS.escape(id)}"]`), n = $(`input[data-wn="${CSS.escape(id)}"]`), b = $(`[data-baht="${CSS.escape(id)}"]`);
    if (r && document.activeElement !== r) r.value = w; if (r) r.style.setProperty('--fill', Math.min(100, w) + '%');
    if (n && document.activeElement !== n) n.value = w;
    if (b) b.textContent = isOn(id) ? fmtBaht(state.amount * w / 100) : 'switched off';
  }

  /* ---------------- calculation ---------------- */
  function fundReturn(f, H, src) {
    const r = f.ret || {}; const pick = k => (r[k] != null && isFinite(r[k])) ? r[k] / 100 : null;
    if (src === 'h3') { const h = H ? M.histCAGR(H, 3) : null; if (h != null) return { v: h, how: 'history 3y' }; const x = pick('3y'); if (x != null) return { v: x, how: 'factsheet 3y (history too short)' }; const y = pick('1y'); if (y != null) return { v: y, how: 'factsheet 1y (history too short)' }; const z = pick('si'); if (z != null) return { v: z, how: 'factsheet since launch (new fund)' }; return { v: null, how: 'none' }; }
    const key = { f1: '1y', f3: '3y', f5: '5y' }[src]; const x = pick(key); if (x != null) return { v: x, how: 'factsheet ' + key };
    for (const k of ['3y', '1y', '5y']) { const y = pick(k); if (y != null) return { v: y, how: `factsheet ${k} (no ${key} figure)` }; }
    const h = H ? M.histCAGR(H, 3) : null; if (h != null) return { v: h, how: 'history 3y' };
    const z = pick('si'); if (z != null) return { v: z, how: 'factsheet since launch (new fund)' };
    return { v: null, how: 'none' };
  }
  function fundVol(f, H) {
    const h = H ? M.histVol(H, 3) : null; if (h != null) return { v: h, how: 'history' };
    const h1 = H ? M.histVol(H, 1.5) : null; if (h1 != null) return { v: h1, how: 'short history' };
    const sd = f.sd || {}; for (const k of ['3y', '1y', '5y', 'si', '6m']) if (sd[k] != null && isFinite(sd[k])) return { v: sd[k] / 100, how: 'factsheet ' + k };
    return { v: null, how: 'none' };
  }

  function calc(idsIn) {
    const ids = (idsIn || state.funds).slice(); const n = ids.length; if (!n) return null;
    const funds = ids.map(id => BYID.get(id) || { id, code: id, fees: {} });
    const Hs = ids.map(getH);
    const tot = Math.round(ids.reduce((s, id) => s + (+state.w[id] || 0), 0) * 10) / 10; const w = ids.map(id => tot > 0 ? (state.w[id] || 0) / tot : 1 / n);
    const col = ids.map(colorOf);
    const endT = Math.max(...Hs.filter(Boolean).map(h => h.end), INDEX && INDEX.nav_as_of ? M.parseISO(INDEX.nav_as_of) : 0) || Date.now();
    const rets = funds.map((f, i) => fundReturn(f, Hs[i], state.src));
    const vols = funds.map((f, i) => fundVol(f, Hs[i]));
    const mu = rets.map(r => r.v == null ? 0 : r.v);
    const sig = vols.map(v => v.v == null ? 0 : v.v);
    // funds without a return or a volatility figure are left out of the risk/return maths; others are scaled up
    const excl = ids.map((id, i) => i).filter(i => rets[i].v == null || vols[i].v == null);
    const wRaw = w.slice();
    if (excl.length && excl.length < n) { const keep = w.reduce((s, x, i) => s + (excl.includes(i) ? 0 : x), 0); for (let i = 0; i < n; i++) w[i] = excl.includes(i) ? 0 : (keep > 0 ? w[i] / keep : 1 / (n - excl.length)); }
    const cm = M.corrMatrix(Hs, 3, endT, 0.5);
    const S = M.covFrom(cm.C, sig);
    const pRet = M.dot(w, mu);
    const pVol = Math.sqrt(Math.max(0, M.quad(w, S)));
    const avgVol = M.dot(w, sig);
    const sharpe = pVol > 0 ? (pRet - RF) / pVol : null;
    const enb = 1 / wRaw.reduce((s, x) => s + x * x, 0);
    const ter = funds.map(f => f.fees && f.fees.ter != null && isFinite(f.fees.ter) ? f.fees.ter / 100 : null);
    const terKnownW = wRaw.reduce((s, x, i) => s + (ter[i] != null ? x : 0), 0);
    const pTer = terKnownW > 0 ? wRaw.reduce((s, x, i) => s + (ter[i] != null ? x * ter[i] : 0), 0) / terKnownW : null;
    // blended path over funds with history
    const withH = ids.map((id, i) => i).filter(i => Hs[i]);
    const noH = ids.map((id, i) => i).filter(i => !Hs[i]);
    let path = null, mdd = null;
    if (withH.length) {
      const ws = withH.map(i => wRaw[i]); const s = ws.reduce((a, b) => a + b, 0) || 1;
      path = M.blendedPath(withH.map(i => Hs[i]), ws.map(x => x / s));
      if (path) { path.idx = withH; mdd = M.maxDrawdown(path.v, path.t); }
    }
    // start-limiting fund
    let limiter = null; if (withH.length > 1) { let best = -Infinity; for (const i of withH) if (Hs[i].start > best) { best = Hs[i].start; limiter = i; } }
    // scenarios
    const y3 = endT - 3 * 365.25 * M.DAY;
    const scen = [
      { key: 'covid', title: 'COVID crash', when: 'Jan – Mar 2020', a: M.parseISO('2019-12-31'), b: M.parseISO('2020-03-31'), story: 'Markets fell fast as the pandemic spread.' },
      { key: 'y2022', title: '2022 rate shock', when: 'Jan – Dec 2022', a: M.parseISO('2021-12-31'), b: M.parseISO('2022-12-30'), story: 'Interest rates rose quickly; both shares and bonds fell.' },
      { key: 'last3', title: 'Last 3 years', when: `${fmtMonth(y3)} – ${fmtMonth(endT)}`, a: y3, b: endT, story: 'A recent, longer stretch of ups and downs.' }
    ].map(sc => {
      const missing = []; const fr = [];
      ids.forEach((id, i) => {
        const H = Hs[i]; if (!H) { missing.push(funds[i].code); fr.push(null); return; }
        const pa = M.valueAt(H, sc.a, 45), pb = M.valueAt(H, sc.b, 20);
        if (!pa || !pb || H.start > sc.a + 21 * M.DAY) { missing.push(funds[i].code); fr.push(null); return; }
        fr.push(pb.v / pa.v - 1);
      });
      if (missing.length) return { ...sc, ok: false, missing };
      const r = fr.reduce((s, x, i) => s + wRaw[i] * x, 0);
      let worst = 0, best = 0; fr.forEach((x, i) => { if (x < fr[worst]) worst = i; if (x > fr[best]) best = i; });
      return { ...sc, ok: true, r, fr, worst, best };
    });
    return { col, totAll: totalW(), ids, funds, Hs, w, wRaw, excl, mu, sig, rets, vols, C: cm.C, corrEst: cm.est, corrN: cm.N, S, pRet, pVol, avgVol, sharpe, enb, ter, pTer, path, mdd, noH, limiter, scen, endT, tot };
  }

  /* ---------------- rendering: results ---------------- */
  const infoBtn = (k, label) => `<button class="info" type="button" data-info="${k}" aria-label="What is ${label}?">i</button>`;
  function renderAll() {
    updateTotals();
    const has = state.funds.length > 0;
    $('#results-empty').hidden = has; $('#results').hidden = !has;
    ['#panel-growth', '#panel-scen', '#panel-scatter', '#panel-corr', '#panel-facts'].forEach(s => $(s).hidden = !has);
    if (!has) { lastCalc = lastAll = null; destroyCharts(); $('#proposal').hidden = true; return; }
    const loading = state.funds.some(id => HIST.get(id) === 'loading' || !HIST.has(id));
    const on = onIds(); const anyOff = on.length < state.funds.length;
    const cAll = calc(state.funds); lastAll = cAll;
    const c = on.length ? (anyOff ? calc(on) : cAll) : null; lastCalc = c;
    renderCards(cAll);
    if (!c) {
      ['#panel-growth', '#panel-scen', '#panel-scatter', '#panel-corr'].forEach(s => $(s).hidden = true);
      $('#kpis').innerHTML = '<p class="small muted" style="grid-column:1/-1">All your funds are switched off. Turn at least one back on in <b>Your mix</b> to see results.</p>'; $('#hints').innerHTML = ''; $('#proposal').hidden = true; proposal = null; return;
    }
    renderKPIs(c, loading, anyOff ? cAll : null); renderHints(c); renderGrowth(c, anyOff ? cAll : null); renderScen(c); renderScatter(c, anyOff ? cAll : null); renderHeatmap(c);
    renderProposal();
  }
  // small "was … with all funds" line under a metric; better = 'up' | 'down'
  function delta(cur, base, fmt, better, tol) {
    if (cur == null || base == null || !isFinite(cur) || !isFinite(base)) return '';
    const d = cur - base; const same = Math.abs(d) < (tol || 1e-4);
    const good = same ? '' : ((d > 0) === (better === 'up') ? 'd-good' : 'd-bad');
    const arrow = same ? '=' : d > 0 ? '▲' : '▼';
    return `<div class="kpi-delta ${good}"><span aria-hidden="true">${arrow}</span> ${same ? 'Same as' : 'was ' + fmt(base)} with all funds${same ? '' : `<span class="sr-only"> (${good === 'd-good' ? 'better' : 'worse'})</span>`}</div>`;
  }
  function renderKPIs(c, loading, base) {
    const A = state.amount;
    const B = base && base.excl.length < base.ids.length ? base : null;
    const D = (k, fmt, better, tol) => B ? delta(k(c), k(B), fmt, better, tol) : '';
    const offN = state.funds.length - c.ids.length;
    if (c.excl.length === c.ids.length) { $('#kpis').innerHTML = `<p class="small muted" style="grid-column:1/-1">${loading ? 'Loading price history…' : 'None of these funds has past performance figures yet, so risk and return can\'t be estimated. Add an older fund to compare.'}</p>`; return; }
    const fallback = c.rets.filter(r => r.how !== 'history 3y' && state.src === 'h3').length;
    const srcLabel = { h3: 'from 3 years of prices', f1: 'factsheet 1-year', f3: 'factsheet 3-year', f5: 'factsheet 5-year' }[state.src];
    const k = [];
    const P1 = x => fmtPct(x * 100, 1), PV = x => '±' + fmtPct(x * 100, 1), P2 = x => fmtPct(x * 100, 2), N2 = x => fmtNum(x, 2);
    k.push(`<div class="kpi"><div class="kpi-label">Expected return ${infoBtn('ret', 'expected return')}</div><div class="kpi-value ${cls(c.pRet)}">${fmtPct(c.pRet * 100, 1)} <small>/ year</small></div>${D(x => x.pRet, P1, 'up', 5e-4)}<div class="kpi-sub">Past average, ${srcLabel}${fallback ? ` (${fallback} fund${fallback > 1 ? 's' : ''} use factsheet)` : ''} · ≈ ${fmtBaht(A * c.pRet)} a year</div></div>`);
    k.push(`<div class="kpi"><div class="kpi-label">Risk (volatility) ${infoBtn('vol', 'volatility')}</div><div class="kpi-value">±${fmtPct(c.pVol * 100, 1)} <small>/ year</small></div>${D(x => x.pVol, PV, 'down', 5e-4)}<div class="kpi-sub">A typical year could swing about ±${fmtBaht(A * c.pVol)}</div></div>`);
    k.push(`<div class="kpi"><div class="kpi-label">Return per unit of risk ${infoBtn('sharpe', 'return per unit of risk')}</div><div class="kpi-value">${fmtNum(c.sharpe, 2)}</div>${D(x => x.sharpe, N2, 'up', 5e-3)}<div class="kpi-sub">Sharpe ratio, assumes 1.5% risk-free rate</div></div>`);
    k.push(`<div class="kpi"><div class="kpi-label">Worst past fall ${infoBtn('mdd', 'maximum drawdown')}</div><div class="kpi-value ${c.mdd ? 'neg' : ''}">${c.mdd ? fmtPct(c.mdd.mdd * 100, 1) : '—'}</div>${D(x => x.mdd ? x.mdd.mdd : null, P1, 'up', 5e-4)}<div class="kpi-sub">${c.mdd ? `≈ ${fmtBaht(A * c.mdd.mdd)} · ${fmtMonth(c.mdd.from)} → ${fmtMonth(c.mdd.to)}` : 'Needs price history'}</div></div>`);
    k.push(`<div class="kpi"><div class="kpi-label">Diversification benefit ${infoBtn('div', 'diversification benefit')}</div><div class="kpi-value ${c.avgVol - c.pVol > 0.0005 ? 'pos' : ''}">${fmtPct((c.avgVol - c.pVol) * 100, 1)}</div>${D(x => x.avgVol - x.pVol, P1, 'up', 5e-4)}<div class="kpi-sub">Risk removed by mixing (avg fund ±${fmtPct(c.avgVol * 100, 1)}) · like ${c.enb.toFixed(1)} equal funds</div></div>`);
    k.push(`<div class="kpi"><div class="kpi-label">Yearly fees ${infoBtn('fees', 'yearly fees')}</div><div class="kpi-value">${c.pTer != null ? fmtPct(c.pTer * 100, 2) : '—'}</div>${D(x => x.pTer, P2, 'down', 5e-5)}<div class="kpi-sub">${c.pTer != null ? `≈ ${fmtBaht(A * c.pTer)} per year · ${fmtBaht(A * (1 - Math.pow(1 - c.pTer, 10)))} over 10 years` : 'No fee data'}</div></div>`);
    const banner = offN ? `<p class="off-banner"><span><b>Before / after:</b> showing your mix with ${offN} fund${offN > 1 ? 's' : ''} switched off (${state.funds.filter(id => !isOn(id)).map(id => esc((BYID.get(id) || { code: id }).code)).join(', ')}). The small line under each number compares with all funds on — <span class="d-good">green</span> is better, <span class="d-bad">red</span> is worse.</span><button class="btn btn-sm" type="button" data-allon="1">Turn all on</button></p>` : '';
    $('#kpis').innerHTML = banner + k.join('') + (loading ? '<p class="small muted" style="grid-column:1/-1">Loading price history…</p>' : '');
  }
  function hintsFor(c) {
    const H = []; const code = i => `<b>${esc(c.funds[i].code)}</b>`; const n = c.ids.length;
    if (Math.abs(c.totAll - 100) >= 0.05) H.push(['warn', `Your weights add up to ${c.totAll}%, not 100%. The results scale them to 100%; tap <b>Make it 100%</b> to fix the numbers.`]);
    if (n < 3) H.push(['tip', n === 1 ? 'With one fund, everything depends on it. Add two or three funds of different kinds (for example Thai stocks, global stocks and bonds) and watch the risk number.' : 'Two funds is a start. A third fund of a different kind (for example bonds or another region) often lowers risk more.']);
    c.wRaw.forEach((x, i) => { if (x > 0.4 && n > 1) H.push(['warn', `${code(i)} is ${fmtPct(x * 100, 0)} of your money. If one fund is more than 40%, its bad years become your bad years.`]); });
    const pairs = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!c.corrEst[i][j] && c.C[i][j] > 0.85) pairs.push([i, j]);
    pairs.slice(0, 4).forEach(([i, j]) => H.push(['warn', `${code(i)} and ${code(j)} move together (correlation ${c.C[i][j].toFixed(2)}). Holding both adds little protection — they tend to fall at the same time.`]));
    if (pairs.length > 4) H.push(['warn', `${pairs.length - 4} more pairs also move very closely together. See the correlation grid.`]);
    const feeders = {}; c.funds.forEach((f, i) => { if (f.feeder) { const k = f.feeder.toLowerCase().trim(); (feeders[k] = feeders[k] || []).push(i); } });
    Object.values(feeders).forEach(g => { if (g.length > 1) H.push(['warn', `${g.map(code).join(' and ')} both invest in the same overseas fund (${esc(c.funds[g[0]].feeder)}). That is overlap, not diversification.`]); });
    if (n > 1 && c.funds.every(f => f.risk >= 6)) H.push(['warn', 'Every fund here is risk level 6 or higher. A bond or money-market fund could soften the falls — if a calmer ride suits you.']);
    const regions = new Set(c.funds.map(f => f.region).filter(Boolean));
    if (n > 1 && regions.size === 1) H.push(['tip', `All your funds invest in the same place (${esc([...regions][0])}). Spreading across countries can lower risk.`]);
    if (c.pTer != null && c.pTer > 0.015) H.push(['warn', `Your average yearly fee is ${fmtPct(c.pTer * 100, 2)} — about ${fmtBaht(state.amount * c.pTer)} a year. Fees above 1.5% are high; similar index funds often charge much less.`]);
    else c.ter.forEach((t, i) => { if (t != null && t > 0.015) H.push(['tip', `${code(i)} charges ${fmtPct(t * 100, 2)} a year. Is there a cheaper fund that does the same job?`]); });
    const miss = c.noH.map(i => c.funds[i].code);
    const missH = c.noH.filter(i => !c.excl.includes(i)).map(i => c.funds[i].code);
    if (missH.length) H.push(['warn', `No price history for <b>${missH.map(esc).join(', ')}</b>. ${missH.length > 1 ? 'Their' : 'Its'} risk uses the factsheet figure and the link to the other funds is assumed (correlation 0.5), so treat the results as rough.`]);
    if (c.excl.length) H.push(['warn', `<b>${c.excl.map(i => esc(c.funds[i].code)).join(', ')}</b> ${c.excl.length > 1 ? 'have' : 'has'} no past performance figures yet (often a new fund or share class), so ${c.excl.length > 1 ? 'they are' : 'it is'} left out of the numbers above and the other weights are scaled up. Its baht amount still counts in your plan.`]);
    const est = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (c.corrEst[i][j] && c.Hs[i] && c.Hs[j]) est.push(i);
    if (est.length) H.push(['tip', 'Some funds have less than 6 months of shared weekly prices, so a few correlations are assumed (0.5).']);
    if (c.limiter != null && c.path) { const yrs = (c.endT - c.Hs[c.limiter].start) / (365.25 * M.DAY); if (yrs < 3) H.push(['tip', `${code(c.limiter)} only has ${yrs < 1 ? Math.round(yrs * 12) + ' months' : yrs.toFixed(1) + ' years'} of prices, so the growth chart and worst fall cover a short period.`]); }
    if (n >= 2 && c.avgVol > 0 && (c.avgVol - c.pVol) / c.avgVol > 0.2) H.push(['good', `Mixing is working: your mix is ${fmtPct((c.avgVol - c.pVol) / c.avgVol * 100, 0)} less bumpy than the average of its funds.`]);
    if (n >= 2) H.push(['tip', 'Try <b>Show a better mix</b> under the risk-vs-return chart to see if the same funds could give the same return with less risk.']);
    return H;
  }
  function renderHints(c) {
    const H = hintsFor(c); const ico = { warn: '!', tip: 'i', good: '✓' };
    $('#hints').innerHTML = '<h3>Hints for this mix</h3>' + H.map(([t, m]) => `<div class="hint ${t}"><span class="h-ico" aria-hidden="true">${ico[t]}</span><span>${m}</span></div>`).join('');
  }

  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function destroyCharts() { for (const k in charts) if (charts[k]) { charts[k].destroy(); charts[k] = null; } }
  function chartDefaults() {
    if (!window.Chart) return; const C = window.Chart;
    C.defaults.font.family = "'General Sans', system-ui, sans-serif"; C.defaults.font.size = 12; C.defaults.color = cssVar('--color-text-muted');
    C.defaults.borderColor = cssVar('--color-divider'); C.defaults.animation.duration = 350;
    C.defaults.plugins.tooltip.backgroundColor = '#23261f'; C.defaults.plugins.tooltip.padding = 10; C.defaults.plugins.tooltip.cornerRadius = 6;
  }
  function renderGrowth(c, base) {
    const note = $('#growth-note');
    if (!window.Chart) return;
    if (!c.path) { note.textContent = c.noH.length === c.ids.length ? 'None of these funds has price history yet.' : 'Waiting for price history…'; if (charts.growth) { charts.growth.destroy(); charts.growth = null; } return; }
    const yrs = (c.path.t[c.path.t.length - 1] - c.path.t[0]) / (365.25 * M.DAY);
    const endV = c.path.v[c.path.v.length - 1];
    const lim = c.limiter != null && c.Hs[c.limiter].start > M.parseISO('2020-01-15') ? ` It starts in ${fmtMonth(c.path.t[0])} because that is when ${esc(c.funds[c.limiter].code)} begins.` : '';
    note.innerHTML = `฿100 in ${fmtMonth(c.path.t[0])} would be about <strong>฿${endV.toFixed(0)}</strong> by ${fmtDate(c.path.t[c.path.t.length - 1])} (${yrs.toFixed(1)} years, before any front-end fee).${lim}${c.noH.length ? ` Excludes ${c.noH.map(i => esc(c.funds[i].code)).join(', ')} (no history); other weights scaled up.` : ''}`;
    const ds = [{ label: 'Your mix', data: c.path.t.map((t, j) => ({ x: t, y: c.path.v[j] })), borderColor: '#222222', backgroundColor: 'rgba(247,229,140,.45)', fill: !state.lines, borderWidth: 2.5, pointRadius: 0, tension: .15, order: 0 }];
    if (base && base.path && base.path.t[0] === c.path.t[0]) ds.push({ label: 'With all funds on', data: base.path.t.map((t, j) => ({ x: t, y: base.path.v[j] })), borderColor: '#8a8a8a', borderDash: [5, 4], borderWidth: 1.75, pointRadius: 0, tension: .15, fill: false, order: 0.5 });
    if (state.lines) c.path.idx.forEach((i, k) => ds.push({ label: c.funds[i].code, data: c.path.t.map((t, j) => ({ x: t, y: c.path.each[k][j] })), borderColor: c.col[i], borderWidth: 1.25, pointRadius: 0, tension: .15, order: 1 }));
    const cfg = {
      type: 'line', data: { datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, parsing: false, normalized: true,
        scales: { x: { type: 'linear', min: c.path.t[0], max: c.path.t[c.path.t.length - 1], afterBuildTicks: ax => { const t = []; const y0 = new Date(ax.min).getUTCFullYear() + 1, y1 = new Date(ax.max).getUTCFullYear(); const step = (y1 - y0) > 7 ? 2 : 1; for (let y = y0; y <= y1; y += step) t.push({ value: Date.UTC(y, 0, 1) }); ax.ticks = t; }, ticks: { callback: v => new Date(v).getUTCFullYear(), autoSkip: false }, grid: { display: false } }, y: { ticks: { callback: v => '฿' + v } } },
        plugins: { legend: { display: ds.length > 1, position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } }, tooltip: { callbacks: { title: it => fmtDate(it[0].parsed.x), label: it => ` ${it.dataset.label}: ฿${it.parsed.y.toFixed(1)}` } } }
      }
    };
    if (charts.growth) charts.growth.destroy();
    charts.growth = new Chart($('#chart-growth'), cfg);
  }
  function renderScen(c) {
    $('#scenarios').innerHTML = c.scen.map(s => {
      if (!s.ok) return `<div class="scen na"><h3>${s.title}</h3><div class="when">${s.when}</div><div class="big">Not enough history</div><div class="detail">Missing data for ${s.missing.map(esc).join(', ')} in this period.</div></div>`;
      return `<div class="scen"><h3>${s.title}</h3><div class="when">${s.when} · ${s.story}</div><div class="big ${cls(s.r)}">${fmtPct(s.r * 100, 1, true)}</div><div class="baht ${cls(s.r)}">${fmtBaht(state.amount * s.r)} on ${fmtBaht(state.amount)}</div>
        <div class="detail">${c.ids.length > 1 ? `<span class="nw">Best: ${esc(c.funds[s.best].code)} ${fmtPct(s.fr[s.best] * 100, 1, true)}</span> · <span class="nw">Worst: ${esc(c.funds[s.worst].code)} ${fmtPct(s.fr[s.worst] * 100, 1, true)}</span>` : ''}</div></div>`;
    }).join('');
  }

  const labelPlugin = {
    id: 'pointLabels',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: A } = chart; ctx.save(); ctx.font = "600 11px 'General Sans', system-ui, sans-serif"; ctx.textBaseline = 'middle';
      const boxes = []; const items = [];
      chart.data.datasets.forEach((d, di) => {
        const meta = chart.getDatasetMeta(di); if (meta.hidden) return;
        if (d.type !== 'line') meta.data.forEach(pt => boxes.push({ x1: pt.x - 7, x2: pt.x + 7, y1: pt.y - 7, y2: pt.y + 7 }));
        if (d._labels) meta.data.forEach((pt, k) => d._labels[k] && items.push({ pt, l: d._labels[k], c: d._labelColor || '#222222', pri: d._pri || 1 }));
      });
      items.sort((a, b) => b.pri - a.pri);
      const hit = r => boxes.some(b => r.x1 < b.x2 && r.x2 > b.x1 && r.y1 < b.y2 && r.y2 > b.y1);
      for (const it of items) {
        const w = ctx.measureText(it.l).width, h = 13, { x, y } = it.pt;
        const opts = [[x + 10, y], [x - 10 - w, y], [x - w / 2, y - 15], [x - w / 2, y + 15], [x + 8, y - 12], [x + 8, y + 12], [x - 8 - w, y - 12], [x - 8 - w, y + 12]];
        let placed = null;
        for (const [lx, ly] of opts) { const r = { x1: lx - 2, x2: lx + w + 2, y1: ly - h / 2, y2: ly + h / 2 }; if (r.x1 < A.left || r.x2 > A.right || r.y1 < A.top || r.y2 > A.bottom) continue; if (!hit(r)) { placed = [lx, ly, r]; break; } }
        if (!placed) continue; // skip label rather than overlap; tooltip still shows it
        boxes.push(placed[2]); ctx.fillStyle = it.c; ctx.textAlign = 'left'; ctx.fillText(it.l, placed[0], placed[1]);
      }
      ctx.restore();
    }
  };
  function subset(c) { const inc = c.ids.map((_, i) => i).filter(i => !c.excl.includes(i)); return { inc, S: inc.map(i => inc.map(j => c.S[i][j])), mu: inc.map(i => c.mu[i]), w: inc.map(i => c.w[i]) }; }
  let frontierCache = { key: '', pts: [] };
  function getFrontier(c) {
    const key = JSON.stringify([c.excl, c.mu.map(x => x.toFixed(5)), c.sig.map(x => x.toFixed(5)), state.cap, c.C.map(r => r.map(x => x.toFixed(3)))]);
    if (frontierCache.key !== key) { const sb = subset(c); frontierCache = { key, pts: sb.inc.length >= 2 ? M.frontier(sb.S, sb.mu, capVal(sb.inc.length)) : [] }; }
    return frontierCache.pts;
  }
  const capVal = n => state.cap && n >= 3 ? 0.4 : 1;
  function renderScatter(c, base) {
    if (base === undefined) base = state.funds.length > c.ids.length ? lastAll : null;
    if (!window.Chart) return;
    const fr = getFrontier(c);
    const ds = [];
    if (fr.length) ds.push({ type: 'line', label: capVal(c.ids.length) < 1 ? 'Best possible mixes (max 40% each)' : 'Best possible mixes (frontier)', data: fr.map(p => ({ x: p.vol * 100, y: p.ret * 100 })), borderColor: cssVar('--color-text-faint'), borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0, fill: false, tension: .3, order: 3 });
    { const inc = subset(c).inc; ds.push({ type: 'scatter', label: 'Funds', data: inc.map(i => ({ x: c.sig[i] * 100, y: c.mu[i] * 100 })), backgroundColor: inc.map(i => c.col[i]), pointRadius: 6, pointHoverRadius: 8, _labels: inc.map(i => c.funds[i].code), order: 2 }); }
    ds.push({ type: 'scatter', label: 'Your mix', data: [{ x: c.pVol * 100, y: c.pRet * 100 }], backgroundColor: '#FFFBF2', borderColor: '#222222', borderWidth: 3, pointRadius: 9, pointHoverRadius: 10, _labels: ['Your mix'], _pri: 3, order: 1 });
    if (base && base.excl.length < base.ids.length) ds.push({ type: 'scatter', label: 'With all funds on', data: [{ x: base.pVol * 100, y: base.pRet * 100 }], backgroundColor: 'rgba(0,0,0,0)', borderColor: '#777777', borderWidth: 2, borderDash: [3, 3], pointRadius: 8, _labels: ['All on'], _labelColor: '#555555', _pri: 2.5, order: 1.5 });
    if (proposal) ds.push({ type: 'scatter', label: 'Suggested mix', data: [{ x: proposal.vol * 100, y: proposal.ret * 100 }], backgroundColor: '#D1603D', borderColor: '#222222', borderWidth: 1.5, pointRadius: 8, pointStyle: 'rectRot', _labels: ['Suggested'], _labelColor: '#A8401F', _pri: 2, order: 0 });
    const allX = ds.flatMap(d => d.data.map(p => p.x)), allY = ds.flatMap(d => d.data.map(p => p.y));
    const pad = (a, b) => Math.max(0.5, (b - a) * 0.12);
    const xmin = Math.max(0, Math.floor(Math.min(...allX) - pad(Math.min(...allX), Math.max(...allX)))), xmax = Math.ceil(Math.max(...allX) + pad(Math.min(...allX), Math.max(...allX)) * 2);
    const ymin = Math.floor(Math.min(...allY) - pad(Math.min(...allY), Math.max(...allY))), ymax = Math.ceil(Math.max(...allY) + pad(Math.min(...allY), Math.max(...allY)));
    const cfg = {
      type: 'scatter', data: { datasets: ds }, plugins: [labelPlugin],
      options: {
        responsive: true, maintainAspectRatio: false, layout: { padding: { right: 8, top: 6 } },
        scales: { x: { min: xmin, max: xmax, title: { display: true, text: 'Risk: volatility per year (%) →' }, ticks: { includeBounds: false, callback: v => v.toFixed(0) + '%' } }, y: { min: ymin, max: ymax, title: { display: true, text: 'Return per year (%) →' }, ticks: { includeBounds: false, callback: v => v.toFixed(0) + '%' } } },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, filter: it => it.text !== 'Funds' } }, tooltip: { callbacks: { label: it => { const d = it.dataset; const nm = d._labels ? d._labels[it.dataIndex] : d.label; return ` ${nm}: return ${it.parsed.y.toFixed(1)}%, risk ${it.parsed.x.toFixed(1)}%`; } } } }
      }
    };
    if (charts.scatter) charts.scatter.destroy();
    charts.scatter = new Chart($('#chart-scatter'), cfg);
    $('#btn-better').disabled = subset(c).inc.length < 2;
    $('#btn-better').title = c.ids.length < 2 ? 'Add at least two funds' : '';
  }
  function heatColor(v) {
    // -1..1 → green (low) to cream (0.5) to terracotta (1)
    const lo = [170, 222, 160], mid = [253, 246, 228], hi = [242, 150, 122];
    const t = Math.max(-1, Math.min(1, v)); let a, b, k;
    if (t <= 0.5) { a = lo; b = mid; k = (t + 1) / 1.5; } else { a = mid; b = hi; k = (t - 0.5) / 0.5; }
    const c = a.map((x, i) => Math.round(x + (b[i] - x) * k)); return `rgb(${c.join(',')})`;
  }
  function renderHeatmap(c) {
    const n = c.ids.length; const box = $('#heatmap');
    if (n < 2) { box.innerHTML = '<p class="small muted">Add a second fund to see how they move together.</p>'; return; }
    let h = '<table class="heatmap"><thead><tr><th></th>' + c.funds.map(f => `<th scope="col" title="${esc(f.code)}">${esc(f.code)}</th>`).join('') + '</tr></thead><tbody>';
    for (let i = 0; i < n; i++) {
      h += `<tr><th scope="row" title="${esc(c.funds[i].name_en || '')}">${esc(c.funds[i].code)}</th>`;
      for (let j = 0; j < n; j++) {
        const v = c.C[i][j]; const est = c.corrEst[i][j];
        h += i === j ? '<td style="background:var(--color-offset);color:var(--color-text-faint)">1</td>' : `<td style="background:${est ? 'var(--color-surface-2)' : heatColor(v)};${est ? 'color:var(--color-text-faint);border:1px dashed var(--color-border)' : ''}" title="${esc(c.funds[i].code)} vs ${esc(c.funds[j].code)}: ${est ? 'assumed 0.5 (not enough shared history)' : v.toFixed(2) + ' over ' + c.corrN[i][j] + ' weeks'}">${est ? '?' : v.toFixed(2)}</td>`;
      }
      h += '</tr>';
    }
    box.innerHTML = h + '</tbody></table>';
  }

  /* ---------------- fund cards ---------------- */
  function renderCards(c) {
    const open = new Set($$('.fcard[open]').map(d => d.dataset.id));
    $('#fund-cards').innerHTML = c.funds.map((f, i) => {
      const r = f.ret || {}, b = f.bret || {}, p = f.peer || {}, sd = f.sd || {}, fee = f.fees || {};
      const per = [['3m', '3 months'], ['ytd', 'This year'], ['1y', '1 year'], ['3y', '3 yrs (p.a.)'], ['5y', '5 yrs (p.a.)'], ['10y', '10 yrs (p.a.)'], ['si', 'Since start']].filter(([k]) => r[k] != null || b[k] != null);
      const cal = Object.entries(f.cal || {}).filter(([, v]) => v != null).sort();
      const bars = (arr) => arr && arr.length ? `<div class="bars">${arr.slice(0, 6).map(([nm, v]) => `<div class="bar-row"><span class="lbl" title="${esc(nm)}">${esc(nm)}</span><span class="v">${fmtPct(+v, 1)}</span><span class="track"><i style="width:${Math.max(0, Math.min(100, +v))}%"></i></span></div>`).join('')}</div>` : '<p class="small muted">Not reported.</p>';
      const hv = c.vols[i];
      return `<details class="fcard${isOn(f.id) ? '' : ' is-off'}" data-id="${esc(f.id)}" id="card-${i}" ${open.has(f.id) ? 'open' : ''}>
        <summary><span class="stripe" style="background:${c.col[i]}"></span>
          <div style="min-width:0"><div class="fc-code">${esc(f.code)}</div><div class="fc-name">${esc(f.name_en || '')}</div>${f.name_th ? `<div class="fc-name" lang="th">${esc(f.name_th)}</div>` : ''}
            <div class="fc-badges">${isOn(f.id) ? '' : '<span class="badge off">Switched off</span>'}${riskBadge(f.risk)}${f.type ? `<span class="badge">${esc(f.type)}</span>` : ''}${f.region ? `<span class="badge">${esc(f.region)}</span>` : ''}${f.tax ? `<span class="badge tax">${esc(f.tax)}</span>` : ''}${f.amc ? `<span class="badge">${esc(f.amc)}</span>` : ''}</div></div>
          <svg class="fc-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
          <div class="fc-quick"><div>Return used<b class="${cls(c.mu[i])}">${c.rets[i].v == null ? '—' : fmtPct(c.mu[i] * 100, 1)}</b></div><div>Volatility<b>${hv.v == null ? '—' : fmtPct(hv.v * 100, 1)}</b></div><div>Fee (TER)<b>${fee.ter != null ? fmtPct(fee.ter, 2) : '—'}</b></div></div>
        </summary>
        <div class="fc-body">
          ${per.length ? `<div><h4>Returns (%)</h4><table class="mini-table"><thead><tr><th>Period</th><th>Fund</th><th>Benchmark</th><th>Peers</th></tr></thead><tbody>${per.map(([k, l]) => `<tr><td>${l}</td><td class="${cls(r[k])}">${fmtNum(r[k], 2)}</td><td>${fmtNum(b[k], 2)}</td><td>${fmtNum(p[k], 2)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${cal.length ? `<div><h4>Calendar years (%)</h4><table class="mini-table cal"><thead><tr>${cal.map(([y]) => `<th>${y}</th>`).join('')}</tr></thead><tbody><tr>${cal.map(([, v]) => `<td class="${cls(v)}" style="text-align:right">${fmtNum(v, 1)}</td>`).join('')}</tr></tbody></table></div>` : ''}
          <div><h4>Risk</h4><dl class="kv">
            <dt>Volatility used here</dt><dd>${hv.v == null ? '—' : fmtPct(hv.v * 100, 1) + ' <span class="muted">(' + hv.how + ')</span>'}</dd>
            <dt>Factsheet volatility 1y / 3y / 5y</dt><dd>${[sd['1y'], sd['3y'], sd['5y']].map(x => fmtNum(x, 1)).join(' / ')}</dd>
            <dt>Max drawdown (factsheet)</dt><dd class="neg">${f.mdd != null ? fmtPct(f.mdd, 1) : '—'}</dd>
            ${f.recovery ? `<dt>Recovery period</dt><dd>${esc(f.recovery)}</dd>` : ''}
            <dt>Sharpe ratio</dt><dd>${fmtNum(f.sharpe, 2)}</dd>
            ${f.beta != null ? `<dt>Beta</dt><dd>${fmtNum(f.beta, 2)}</dd>` : ''}
            <dt>Return used here</dt><dd>${c.rets[i].v == null ? '—' : fmtPct(c.mu[i] * 100, 2) + ' <span class="muted">(' + c.rets[i].how + ')</span>'}</dd>
          </dl></div>
          <div><h4>Fees</h4><dl class="kv">
            <dt>Total yearly cost (TER)</dt><dd>${fmtPct(fee.ter, 2)}</dd><dt>Management fee / year</dt><dd>${fmtPct(fee.mgmt, 2)}</dd>
            <dt>Front-end (when you buy)</dt><dd>${fmtPct(fee.front, 2)}</dd><dt>Back-end (when you sell)</dt><dd>${fmtPct(fee.back, 2)}</dd>
            <dt>Your yearly cost here</dt><dd>${fee.ter != null ? fmtBaht(state.amount * c.wRaw[i] * fee.ter / 100) : '—'}</dd>
          </dl></div>
          <div><h4>What it holds</h4>${bars(f.alloc)}</div>
          <div><h4>Top 5 holdings</h4>${bars(f.top5)}</div>
          <div><h4>Other facts</h4><dl class="kv">
            <dt>Price (NAV)</dt><dd>${f.nav != null ? fmtNum(f.nav, 4) : '—'} ${f.nav_date ? '<span class="muted">on ' + fmtDate(f.nav_date) + '</span>' : ''}</dd>
            ${f.class_desc ? `<dt>Share class</dt><dd lang="th">${esc(f.class_desc)}</dd>` : ''}
            <dt>Fund size</dt><dd>${fmtAUM(f.aum)}</dd>
            ${f.ytm != null ? `<dt>Yield to maturity</dt><dd>${fmtPct(+f.ytm, 2)}</dd>` : ''}
            ${f.duration ? `<dt>Average duration</dt><dd lang="th">${esc(f.duration)}</dd>` : ''}
            <dt>Pays dividends</dt><dd>${f.dividend == null ? '—' : f.dividend ? 'Yes' : 'No'}</dd>
            ${f.feeder ? `<dt>Invests mainly in</dt><dd>${esc(f.feeder)}</dd>` : ''}
            ${f.hedge ? `<dt>Currency hedging</dt><dd>${esc(f.hedge)}</dd>` : ''}
            <dt>Price history</dt><dd>${c.Hs[i] ? `${fmtMonth(c.Hs[i].start)} → ${fmtMonth(c.Hs[i].end)}` : 'Not available'}</dd>
          </dl></div>
          ${f.factsheet_url ? `<p><a href="${esc(f.factsheet_url)}" target="_blank" rel="noopener">Open the official factsheet ↗</a></p>` : ''}
        </div></details>`;
    }).join('');
  }

  /* ---------------- better mix proposal ---------------- */
  function makeProposal() {
    const c = lastCalc; if (!c || c.ids.length < 2) return;
    const sb = subset(c); if (sb.inc.length < 2) { toast('Need at least two funds with performance data.'); return; }
    const cap = capVal(sb.inc.length);
    const ws = M.minVar(sb.S, sb.mu, c.pRet, cap, sb.w);
    const w = c.ids.map(() => 0); sb.inc.forEach((i, k) => w[i] = ws[k]);
    const ret = M.dot(w, c.mu), vol = Math.sqrt(Math.max(0, M.quad(w, c.S)));
    // excluded funds (no data) keep the user's weight; the rest share what is left. Round to 1 dp summing to 100
    const exW = c.excl.reduce((a, i) => a + c.wRaw[i], 0);
    let pct = w.map((x, i) => c.excl.includes(i) ? Math.round(c.wRaw[i] * 1000) / 10 : Math.round(x * (1 - exW) * 1000) / 10); const diff = Math.round((100 - pct.reduce((a, b) => a + b, 0)) * 10) / 10; if (diff) { const k = pct.indexOf(Math.max(...pct)); pct[k] = Math.round((pct[k] + diff) * 10) / 10; }
    proposal = { ids: c.ids.slice(), pct, ret, vol, sharpe: vol > 0 ? (ret - RF) / vol : null, baseVol: c.pVol, baseRet: c.pRet, baseSharpe: c.sharpe, cap };
    renderProposal(); renderScatter(c);
  }
  function renderProposal() {
    const box = $('#proposal'); const c = lastCalc;
    if (!proposal || !c || proposal.ids.join() !== c.ids.join()) { box.hidden = true; proposal = null; return; }
    const p = proposal; const better = p.baseVol - p.vol > 0.001;
    box.hidden = false;
    box.innerHTML = `<h3>${better ? 'A calmer mix with about the same return' : 'Your mix is already close to the best balance'}</h3>
      <p>${better ? `Using only your funds, this split had about the same past return (${fmtPct(p.ret * 100, 1)}) with less risk: <strong>±${fmtPct(p.vol * 100, 1)}</strong> instead of ±${fmtPct(p.baseVol * 100, 1)}. Return per unit of risk goes from ${fmtNum(p.baseSharpe, 2)} to <strong>${fmtNum(p.sharpe, 2)}</strong>.` : `For the return your mix had (${fmtPct(p.baseRet * 100, 1)}), we could not find a split of these funds with meaningfully less risk. To improve further, consider adding a fund that behaves differently.`}</p>
      <table class="prop-table"><thead><tr><th>Fund</th><th>Now</th><th>Suggested</th><th>Change</th></tr></thead><tbody>
      ${p.ids.map((id, i) => { const f = BYID.get(id) || { code: id }; const now = c.wRaw[i] * 100; const d = p.pct[i] - now; return `<tr><td>${esc(f.code)}</td><td>${now.toFixed(1)}%</td><td><strong>${p.pct[i].toFixed(1)}%</strong></td><td class="${Math.abs(d) < 0.05 ? '' : d > 0 ? 'pos' : 'neg'}">${Math.abs(d) < 0.05 ? '—' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1)}</td></tr>`; }).join('')}
      </tbody></table>
      <div class="prop-actions">${better ? '<button class="btn btn-primary btn-sm" id="prop-apply" type="button">Apply these weights</button>' : ''}<button class="btn btn-sm" id="prop-dismiss" type="button">Dismiss</button></div>
      <label class="prop-opts"><input type="checkbox" id="prop-cap" ${state.cap ? 'checked' : ''} ${c.ids.length < 3 ? 'disabled' : ''}> Keep every fund at 40% or less${c.ids.length < 3 ? ' (needs 3+ funds)' : ''}</label>
      ${state.funds.length > c.ids.length ? '<p class="small" style="margin-top:var(--space-2)">Only the funds that are switched on are included. Switched-off funds keep their weights; Apply shares out what the switched-on funds currently hold.</p>' : ''}
      <p class="small" style="margin-top:var(--space-2)">This is maths on past prices, not a recommendation. Past relationships between funds can change. Nothing changes unless you press Apply.</p>`;
  }

  /* ---------------- persistence ---------------- */
  function planObj() { return { v: 1, a: state.amount, s: state.src, c: state.cap ? 1 : 0, f: state.funds.map(id => [id, state.w[id] || 0]), n: state.notes, t: state.touched ? 1 : 0, ...(state.funds.some(id => !isOn(id)) ? { o: state.funds.filter(id => !isOn(id)) } : {}) }; }
  function applyPlan(p) {
    if (!p || !Array.isArray(p.f)) return false;
    state.funds = []; state.w = {}; state.off = {};
    const offIn = new Set(Array.isArray(p.o) ? p.o.map(String) : []);
    const unknown = [];
    for (const [id, w] of p.f.slice(0, MAX_FUNDS)) {
      let f = BYID.get(id) || BYCODE.get(String(id).toUpperCase());
      if (!f) { unknown.push(id); continue; }
      if (state.funds.includes(f.id)) continue;
      state.funds.push(f.id); state.w[f.id] = Math.max(0, Math.min(100, +w || 0)); if (offIn.has(String(id)) || offIn.has(f.id)) state.off[f.id] = true;
    }
    if (p.a != null && isFinite(+p.a)) state.amount = Math.max(0, +p.a);
    if (p.s && ['h3', 'f1', 'f3', 'f5'].includes(p.s)) state.src = p.s;
    state.cap = p.c == null ? true : !!p.c; state.notes = typeof p.n === 'string' ? p.n.slice(0, 1500) : '';
    state.touched = p.t == null ? true : !!p.t;
    state.gName = typeof p.g === 'string' ? p.g.slice(0, 40) : null;
    if (unknown.length) setTimeout(() => toast(`Couldn't find ${unknown.join(', ')} in the current fund list.`), 400);
    return true;
  }
  const b64enc = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64dec = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  function shareURL() { const u = new URL(location.href); u.hash = 'plan=' + b64enc(JSON.stringify(planObj())); return u.toString(); }
  function readHash() { const m = location.hash.match(/plan=([A-Za-z0-9_-]+)/); if (!m) return null; try { return JSON.parse(b64dec(m[1])); } catch (e) { return null; } }
  let saveT; function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify({ ...planObj(), ...(state.gName ? { g: state.gName } : {}) })); } catch (e) { } }, 250); }
  function loadSaved() { try { const s = localStorage.getItem(STORE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  /* ---------------- CSV ---------------- */
  function csvCell(v) { if (v == null) return ''; const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCSV() {
    const c = lastCalc, A0 = lastAll; if (!A0) { toast('Add a fund first.'); return; }
    if (!c) { toast('All funds are switched off. Turn at least one on first.'); return; }
    const offIds = state.funds.filter(id => !isOn(id));
    const today = new Date().toISOString().slice(0, 10); const rows = [];
    rows.push(['Fund Lab investment plan']); rows.push(['Created', today]); rows.push(['Amount (THB)', Math.round(state.amount)]);
    rows.push(['Prices as of', INDEX.nav_as_of], ['Factsheets as of', INDEX.factsheet_as_of], ['Return basis', $('#ret-source').selectedOptions[0].textContent]);
    if (INDEX.mock) rows.push(['WARNING', 'Mock data used for testing']);
    rows.push([]);
    if (offIds.length) rows.push(['Switched off', `${offIds.length} fund(s) excluded from the results; the others are scaled up to fill 100%`]);
    rows.push(['Code', 'Status', 'Name (English)', 'Name (Thai)', 'AMC', 'Type', 'Region', 'Risk level (1-8)', 'Tax', 'Weight entered %', 'Weight used %', 'Amount THB', 'Expected return % p.a.', 'Return basis', 'Volatility % p.a.', 'TER % p.a.', 'Yearly fee THB', 'Front-end fee %', 'Back-end fee %', 'Factsheet URL']);
    A0.funds.forEach((f, i) => { const fee = f.fees || {}; const k = c.ids.indexOf(A0.ids[i]); const wu = k < 0 ? 0 : c.wRaw[k]; rows.push([f.code, k < 0 ? 'Excluded (switched off)' : 'Included', f.name_en, f.name_th, f.amc, f.type, f.region, f.risk, f.tax, (+state.w[A0.ids[i]] || 0).toFixed(2), (wu * 100).toFixed(2), Math.round(state.amount * wu), A0.rets[i].v == null ? '' : (A0.mu[i] * 100).toFixed(2), A0.rets[i].how, A0.vols[i].v == null ? '' : (A0.sig[i] * 100).toFixed(2), fee.ter, fee.ter != null ? Math.round(state.amount * wu * fee.ter / 100) : '', fee.front, fee.back, f.factsheet_url]); });
    rows.push([]); rows.push(offIds.length ? ['Portfolio metric', 'Value (switched-on funds)', 'With all funds on'] : ['Portfolio metric', 'Value']);
    const mrow = rows.length;
    rows.push(['Expected return % p.a.', (c.pRet * 100).toFixed(2)], ['Volatility % p.a.', (c.pVol * 100).toFixed(2)], ['Return per unit of risk (Sharpe, rf 1.5%)', c.sharpe == null ? '' : c.sharpe.toFixed(2)], ['Max drawdown %', c.mdd ? (c.mdd.mdd * 100).toFixed(2) : ''], ['Max drawdown period', c.mdd ? M.iso(c.mdd.from) + ' to ' + M.iso(c.mdd.to) : ''], ['Weighted avg fund volatility %', (c.avgVol * 100).toFixed(2)], ['Diversification benefit % points', ((c.avgVol - c.pVol) * 100).toFixed(2)], ['Effective number of funds', c.enb.toFixed(2)], ['Weighted TER %', c.pTer == null ? '' : (c.pTer * 100).toFixed(3)], ['Fee drag THB per year', c.pTer == null ? '' : Math.round(state.amount * c.pTer)]);
    c.scen.forEach(s => rows.push([`Scenario: ${s.title} (${s.when}) %`, s.ok ? (s.r * 100).toFixed(2) : 'n/a – missing ' + s.missing.join(' ')]));
    if (offIds.length) { const b = A0; const bv = [(b.pRet * 100).toFixed(2), (b.pVol * 100).toFixed(2), b.sharpe == null ? '' : b.sharpe.toFixed(2), b.mdd ? (b.mdd.mdd * 100).toFixed(2) : '', b.mdd ? M.iso(b.mdd.from) + ' to ' + M.iso(b.mdd.to) : '', (b.avgVol * 100).toFixed(2), ((b.avgVol - b.pVol) * 100).toFixed(2), b.enb.toFixed(2), b.pTer == null ? '' : (b.pTer * 100).toFixed(3), b.pTer == null ? '' : Math.round(state.amount * b.pTer)].concat(b.scen.map(s => s.ok ? (s.r * 100).toFixed(2) : 'n/a')); bv.forEach((v, j) => { if (rows[mrow + j]) rows[mrow + j].push(v); }); }
    rows.push([]); rows.push(['Notes', state.notes]); rows.push([]); rows.push(['Education only, not investment advice. Past performance does not guarantee future results. Data: SEC Thailand Open API.']);
    const csv = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `fund-lab-plan-${today}.csv`; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); toast('CSV downloaded');
  }

  /* ---------------- print plan ---------------- */
  function buildPrint() {
    const c = lastCalc; const box = $('#print-plan');
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    if (!c) { box.innerHTML = `<h1>Fund Lab</h1><p>${lastAll ? 'All funds are switched off.' : 'No funds in the plan yet.'}</p>`; return; }
    const offIds = state.funds.filter(id => !isOn(id)); const B = offIds.length ? lastAll : null;
    const was = (v, fmt) => B && v(B) != null ? `<em class="pp-was">all funds on: ${fmt(v(B))}</em>` : '';
    let img = ''; try { if (charts.growth) img = charts.growth.toBase64Image('image/png', 1); } catch (e) { }
    const H = hintsFor(c).filter(h => !/Show a better mix/.test(h[1])).slice(0, 6);
    box.innerHTML = `
      <header class="pp-head"><div><div class="pp-brand">Fund Lab</div><h1>My investment plan</h1></div><div class="pp-meta">Prepared ${today}<br>Prices as of ${fmtDate(INDEX.nav_as_of)} · Factsheets as of ${fmtDate(INDEX.factsheet_as_of)}${INDEX.mock ? '<br><strong>MOCK DATA — for testing</strong>' : ''}</div></header>
      <div class="pp-amount">Amount to invest: <strong>${fmtBaht(state.amount)}</strong> · ${c.ids.length} fund${c.ids.length > 1 ? 's' : ''}${Math.abs(c.totAll - 100) >= 0.05 ? ` · weights entered total ${c.totAll}% and are scaled to 100%` : ''}</div>
      ${offIds.length ? `<div class="pp-off"><strong>Switched off — excluded from this plan:</strong> ${offIds.map(id => `${esc((BYID.get(id) || { code: id }).code)} (weight entered ${fmtPct(+state.w[id] || 0, 1)})`).join(', ')}. The funds below are scaled up to fill 100%.</div>` : ''}
      <table class="pp-table"><thead><tr><th>Fund code</th><th>Name / company</th><th>Type</th><th>Risk</th><th class="r">Weight</th><th class="r">Amount</th><th class="r">Return p.a.</th><th class="r">Volatility</th><th class="r">Fee (TER)</th></tr></thead><tbody>
      ${c.funds.map((f, i) => `<tr><td><strong>${esc(f.code)}</strong></td><td>${esc(f.name_en || f.name_th || '')}<br><span class="pp-sub">${esc(f.amc || '')}${f.tax ? ' · ' + esc(f.tax) : ''}</span></td><td>${esc(f.type || '')}</td><td>${f.risk || '—'}</td><td class="r"><strong>${fmtPct(c.wRaw[i] * 100, 1)}</strong></td><td class="r">${fmtBaht(state.amount * c.wRaw[i])}</td><td class="r">${c.rets[i].v == null ? '—' : fmtPct(c.mu[i] * 100, 1)}</td><td class="r">${c.vols[i].v == null ? '—' : fmtPct(c.sig[i] * 100, 1)}</td><td class="r">${f.fees && f.fees.ter != null ? fmtPct(f.fees.ter, 2) : '—'}</td></tr>`).join('')}
      <tr class="pp-total"><td colspan="4">Total</td><td class="r">100%</td><td class="r">${fmtBaht(state.amount)}</td><td class="r">${fmtPct(c.pRet * 100, 1)}</td><td class="r">${fmtPct(c.pVol * 100, 1)}</td><td class="r">${c.pTer != null ? fmtPct(c.pTer * 100, 2) : '—'}</td></tr>
      </tbody></table>
      <div class="pp-metrics">
        <div><span>Expected return</span><b>${fmtPct(c.pRet * 100, 1)} / yr</b><small>${esc($('#ret-source').selectedOptions[0].textContent)}</small>${was(x => x.pRet, x => fmtPct(x * 100, 1))}</div>
        <div><span>Risk (volatility)</span><b>±${fmtPct(c.pVol * 100, 1)} / yr</b><small>≈ ±${fmtBaht(state.amount * c.pVol)} in a typical year</small>${was(x => x.pVol, x => '±' + fmtPct(x * 100, 1))}</div>
        <div><span>Return per unit of risk</span><b>${fmtNum(c.sharpe, 2)}</b><small>Sharpe, 1.5% risk-free assumed</small>${was(x => x.sharpe, x => fmtNum(x, 2))}</div>
        <div><span>Worst past fall</span><b>${c.mdd ? fmtPct(c.mdd.mdd * 100, 1) : '—'}</b><small>${c.mdd ? `≈ ${fmtBaht(state.amount * c.mdd.mdd)}, ${fmtMonth(c.mdd.from)}–${fmtMonth(c.mdd.to)}` : ''}</small>${was(x => x.mdd ? x.mdd.mdd : null, x => fmtPct(x * 100, 1))}</div>
        <div><span>Diversification benefit</span><b>${fmtPct((c.avgVol - c.pVol) * 100, 1)}</b><small>risk removed by mixing</small>${was(x => x.avgVol - x.pVol, x => fmtPct(x * 100, 1))}</div>
        <div><span>Yearly fees</span><b>${c.pTer != null ? fmtPct(c.pTer * 100, 2) : '—'}</b><small>${c.pTer != null ? '≈ ' + fmtBaht(state.amount * c.pTer) + ' per year' : ''}</small>${was(x => x.pTer, x => fmtPct(x * 100, 2))}</div>
      </div>
      <div class="pp-two">
        ${img ? `<figure class="pp-fig"><figcaption>Growth of ฿100 (past, rebalanced)</figcaption><img src="${img}" alt="Growth of 100 baht chart"></figure>` : ''}
        <div class="pp-scen"><h2>Past episodes</h2>${c.scen.map(s => `<p><strong>${s.title}</strong> <span class="pp-sub">${s.when}</span><br>${s.ok ? `${fmtPct(s.r * 100, 1, true)} (${fmtBaht(state.amount * s.r)})` : 'Not enough history'}</p>`).join('')}</div>
      </div>
      ${H.length ? `<div class="pp-hints"><h2>Things to keep in mind</h2><ul>${H.map(h => `<li>${h[1]}</li>`).join('')}</ul></div>` : ''}
      <div class="pp-notes"><h2>My notes</h2><div class="pp-notes-box">${state.notes ? esc(state.notes).replace(/\n/g, '<br>') : '<span class="pp-sub">(No notes)</span>'}</div></div>
      <footer class="pp-foot">Education only — not investment advice. Past performance does not guarantee future results. Data from the SEC Thailand Open API; figures may be incomplete. Check each fund's factsheet and prospectus before investing. Fund codes: ${c.funds.map(f => esc(f.code)).join(', ')}.</footer>`;
  }

  /* ---------------- gallery helpers ---------------- */
  const SRC_LABEL = { h3: 'Price history, last 3 years', f1: 'Factsheet, 1 year', f3: 'Factsheet, 3 years (per year)', f5: 'Factsheet, 5 years (per year)' };
  const r4 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 1e4) / 1e4;
  function snapshot(c, all) {
    if (!c) return null;
    const off = (all ? all.ids : c.ids).filter(id => !c.ids.includes(id)).map(id => (BYID.get(id) || { code: id }).code);
    return { v: 1, ret: r4(c.pRet), vol: r4(c.pVol), sharpe: c.sharpe == null ? null : Math.round(c.sharpe * 100) / 100, mdd: c.mdd ? r4(c.mdd.mdd) : null, div: r4(c.avgVol - c.pVol), ter: r4(c.pTer), n: c.ids.length, codes: c.funds.map(f => f.code), off, basis: SRC_LABEL[state.src] || state.src, src: state.src, asof: INDEX && INDEX.nav_as_of };
  }
  // compute metrics for any plan object without touching the builder
  async function calcPlan(p) {
    await readyP; if (!p || !Array.isArray(p.f)) return null;
    const ids = []; const w = {}; const off = {}; const offIn = new Set(Array.isArray(p.o) ? p.o.map(String) : []);
    for (const [id, x] of p.f.slice(0, MAX_FUNDS)) { const f = BYID.get(id) || BYCODE.get(String(id).toUpperCase()); if (!f || ids.includes(f.id)) continue; ids.push(f.id); w[f.id] = Math.max(0, Math.min(100, +x || 0)); if (offIn.has(String(id)) || offIn.has(f.id)) off[f.id] = true; }
    if (!ids.length) return null;
    await Promise.all(ids.map(loadHist));
    const keep = { funds: state.funds, w: state.w, off: state.off, src: state.src };
    try {
      state.funds = ids; state.w = w; state.off = off; state.src = ['h3', 'f1', 'f3', 'f5'].includes(p.s) ? p.s : 'h3';
      const on = ids.filter(id => !off[id]); const all = calc(ids); const c = on.length ? (on.length < ids.length ? calc(on) : all) : null;
      return { c, all, snap: snapshot(c, all), ids, w, off };
    } finally { Object.assign(state, keep); }
  }
  function loadPlan(p, notes, origin) {
    if (!applyPlan(p)) return false;
    state.notes = typeof notes === 'string' ? notes.slice(0, 1500) : ''; state.gName = origin || null; proposal = null;
    syncInputs(); renderMix(); renderAll(); save(); Promise.all(state.funds.map(loadHist)).then(renderAll);
    return true;
  }

  /* ---------------- popover ---------------- */
  let popFor = null;
  function openPop(btn) {
    const pop = $('#popover'); const key = btn.dataset.info;
    if (popFor === btn) { closePop(); return; }
    closePop(); $('#popover-body').innerHTML = INFO[key] || ''; pop.hidden = false; popFor = btn; btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(); const pw = pop.offsetWidth; const vw = document.documentElement.clientWidth;
    let left = r.left + window.scrollX + r.width / 2 - pw / 2; left = Math.max(12 + window.scrollX, Math.min(left, window.scrollX + vw - pw - 12));
    let top = r.bottom + window.scrollY + 8;
    if (r.bottom + pop.offsetHeight + 16 > window.innerHeight && r.top > pop.offsetHeight + 16) top = r.top + window.scrollY - pop.offsetHeight - 8;
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
  }
  function closePop() { $('#popover').hidden = true; if (popFor) popFor.setAttribute('aria-expanded', 'false'); popFor = null; }

  /* ---------------- events ---------------- */
  let raf = 0; const scheduleRender = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { renderAll(); }); };
  function bind() {
    let st; $('#search').addEventListener('input', () => { clearTimeout(st); st = setTimeout(runSearch, 60); });
    ['#f-type', '#f-risk', '#f-tax'].forEach(s => $(s).addEventListener('change', runSearch));
    $('#search').addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(activeIdx + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(activeIdx - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); const f = results[activeIdx]; if (f && !state.funds.includes(f.id)) { addFund(f.id); $('#search').value = ''; runSearch(); } }
      else if (e.key === 'Escape') { $('#search').value = ''; runSearch(); }
    });
    $('#search-results').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (!li || li.classList.contains('in-plan')) return; addFund(li.dataset.id); $('#search').value = ''; runSearch(); $('#search').focus(); });

    const mix = $('#mix-list');
    mix.addEventListener('input', e => {
      const t = e.target; const id = t.dataset.w || t.dataset.wn; if (!id) return;
      let v = parseFloat(t.value); if (!isFinite(v)) v = 0; v = Math.max(0, Math.min(100, Math.round(v * 10) / 10));
      state.w[id] = v; state.touched = true; syncRow(id); updateTotals(); save(); scheduleRender();
    });
    mix.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.on) { const id = t.dataset.on; if (t.checked) delete state.off[id]; else state.off[id] = true; proposal = null; renderMix(); renderAll(); save(); const f = BYID.get(id); toast(`${f ? f.code : id} switched ${t.checked ? 'on' : 'off'}`); const el = $(`input[data-on="${CSS.escape(id)}"]`); if (el) el.focus(); return; }
      if (t.dataset.wn) { syncRow(t.dataset.wn); t.value = state.w[t.dataset.wn] || 0; }
    });
    document.addEventListener('click', e => { if (e.target.closest('#btn-allon,[data-allon]')) { state.off = {}; proposal = null; renderMix(); renderAll(); save(); toast('All funds switched on'); } });
    mix.addEventListener('click', e => {
      const rm = e.target.closest('[data-remove]'); if (rm) { removeFund(rm.dataset.remove); return; }
      const g = e.target.closest('[data-goto]'); if (g) { const i = state.funds.indexOf(g.dataset.goto); const card = $('#card-' + i); if (card) { card.open = true; card.scrollIntoView({ behavior: 'smooth', block: 'start' }); card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1400); } }
    });
    $('#btn-equal').addEventListener('click', () => { equalWeights(); state.touched = true; state.funds.forEach(syncRow); renderAll(); save(); });
    $('#btn-normalize').addEventListener('click', () => { normalize(); state.touched = true; state.funds.forEach(syncRow); renderAll(); save(); });
    const amt = $('#amount');
    amt.addEventListener('input', () => { const v = parseFloat(amt.value.replace(/[^0-9.]/g, '')); state.amount = isFinite(v) ? Math.min(v, 1e12) : 0; state.funds.forEach(syncRow); save(); scheduleRender(); });
    amt.addEventListener('blur', () => { amt.value = nf0.format(state.amount); });
    amt.addEventListener('focus', () => { amt.value = state.amount ? String(Math.round(state.amount)) : ''; amt.select(); });
    $('#notes').addEventListener('input', e => { state.notes = e.target.value; save(); });
    $('#ret-source').addEventListener('change', e => { state.src = e.target.value; proposal = null; renderAll(); save(); });
    $('#show-fund-lines').addEventListener('change', e => { state.lines = e.target.checked; if (lastCalc) renderGrowth(lastCalc); });
    $('#btn-better').addEventListener('click', makeProposal);
    $('#proposal').addEventListener('click', e => {
      if (e.target.id === 'prop-apply' && proposal) { const share = state.funds.length > proposal.ids.length ? proposal.ids.reduce((s, id) => s + (+state.w[id] || 0), 0) / 100 : 1; proposal.ids.forEach((id, i) => state.w[id] = Math.round(proposal.pct[i] * share * 10) / 10); state.touched = true; proposal = null; state.funds.forEach(syncRow); renderAll(); save(); toast('Suggested weights applied. You can still change them.'); }
      if (e.target.id === 'prop-dismiss') { proposal = null; $('#proposal').hidden = true; if (lastCalc) renderScatter(lastCalc); }
    });
    $('#proposal').addEventListener('change', e => { if (e.target.id === 'prop-cap') { state.cap = e.target.checked; save(); if (lastCalc) { renderScatter(lastCalc); makeProposal(); } } });
    document.addEventListener('click', e => { const b = e.target.closest('.info'); if (b) { e.preventDefault(); e.stopPropagation(); openPop(b); return; } if (!e.target.closest('#popover')) closePop(); else if (e.target.closest('.popover-close')) closePop(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePop(); $('#share-dialog').hidden = true; } });
    window.addEventListener('resize', closePop);

    $('#btn-csv').addEventListener('click', exportCSV);
    $('#btn-print').addEventListener('click', () => { if (!lastCalc) { toast(lastAll ? 'All funds are switched off. Turn at least one on first.' : 'Add a fund first.'); return; } buildPrint(); window.print(); });
    window.addEventListener('beforeprint', buildPrint);
    $('#btn-share').addEventListener('click', () => {
      if (!state.funds.length) { toast('Add a fund first.'); return; }
      const url = shareURL(); try { history.replaceState(null, '', url); } catch (e) { }
      $('#share-url').value = url; $('#share-dialog').hidden = false; $('#share-url').select();
    });
    $('#share-copy').addEventListener('click', async () => { const v = $('#share-url').value; try { await navigator.clipboard.writeText(v); toast('Link copied'); } catch (e) { $('#share-url').select(); try { document.execCommand('copy'); toast('Link copied'); } catch (_) { toast('Select the link and copy it'); } } });
    $('#share-close').addEventListener('click', () => $('#share-dialog').hidden = true);
    $('#share-dialog').addEventListener('click', e => { if (e.target.id === 'share-dialog') e.currentTarget.hidden = true; });
    window.addEventListener('hashchange', () => { const p = readHash(); if (p && applyPlan(p)) { syncInputs(); renderMix(); renderAll(); Promise.all(state.funds.map(loadHist)).then(renderAll); save(); } });
  }
  function syncInputs() { $('#amount').value = nf0.format(state.amount); $('#notes').value = state.notes; $('#ret-source').value = state.src; }

  /* ---------------- init ---------------- */
  let readyRes; const readyP = new Promise(r => readyRes = r);
  async function init() {
    chartDefaults(); bind(); renderMix(); renderAll();
    const ok = await loadIndex(); if (!ok) return; readyRes(true);
    const fromHash = readHash();
    if (fromHash && applyPlan(fromHash)) toast('Plan loaded from the shared link');
    else { const s = loadSaved(); if (s) applyPlan(s); }
    syncInputs(); renderMix(); renderAll();
    await Promise.all(state.funds.map(loadHist)); renderAll(); save();
  }
  init();
  window.__fundlab = { state, calc: () => lastCalc, calcAll: () => lastAll, shareURL, planObj, snapshot: () => snapshot(lastCalc, lastAll), calcPlan, loadPlan, ready: () => readyP, fund: id => BYID.get(id) || BYCODE.get(String(id).toUpperCase()), riskBadge, esc, fmtPct, fmtNum, fmtDate, toast, save, renderMix, SRC_LABEL, colors: COLORS };
})();
