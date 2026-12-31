(function () {
  'use strict';

  let DB = null;
  const CHAR_MAP = new Map();
  let EXP_DEFS = [];

  const state = {
    view: 'query',
    mode: 'char',
    q: '',
    vol: '', yun: '', tone: '', sheng: '', mod: '', mouth: '', qz: '', htype: '',
    north: false, ck: false, alt: false,
    page: 1,
    pageSize: 40,
    results: [],
    variantHits: [],
    browseYun: 0,
    browseTone: null,
    xyPage: 1,
    xyPageSize: 80,
    docTab: 'fanli'
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function formatMdInline(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code class="phon-ipa">$1</code>');
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(window._tt);
    window._tt = setTimeout(() => t.classList.remove('show'), 2000);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function loadDatabase() {
    if (window.location.protocol !== 'file:') {
      try {
        const resp = await fetch('data/db.json');
        if (resp.ok) return await resp.json();
      } catch (e) {}
    }
    if (!window.YLZ_DB) await loadScript('data/db.js');
    if (!window.YLZ_DB) throw new Error('無法載入 data/db.json 或 data/db.js');
    return window.YLZ_DB;
  }

  function buildIndexes() {
    CHAR_MAP.clear();
    EXP_DEFS = new Array(DB.entries.length);
    for (let i = 0; i < DB.entries.length; i++) {
      const e = DB.entries[i];
      const ch = e[11];
      if (!CHAR_MAP.has(ch)) CHAR_MAP.set(ch, []);
      CHAR_MAP.get(ch).push(i);
      EXP_DEFS[i] = e[15] ? e[15].replaceAll('～', ch) : '';
    }
  }

  function getEntry(i) {
    const e = DB.entries[i];
    return {
      id: e[0], code: e[1], volIdx: e[2], vol: DB.vols[e[2]], page: e[3],
      xyIdx: e[4], yunIdx: e[5], yun: DB.yuns[e[5]], toneIdx: e[6], tone: DB.tones[e[6]],
      shengIdx: e[7], sheng: e[7] >= 0 ? DB.shengs[e[7]] : '',
      modIdx: e[8], mod: e[8] >= 0 ? DB.mods[e[8]] : '',
      mouthIdx: e[9], mouth: e[9] >= 0 ? DB.mouths[e[9]] : '',
      qzIdx: e[10], qz: e[10] >= 0 ? DB.qzs[e[10]] : '',
      char: e[11], htypeIdx: e[12], htype: DB.htypes[e[12]],
      fq: e[13], north: e[14], def: e[15], expDef: EXP_DEFS[i],
      ck: e[16], variants: e[17], altRead: e[18], ipa: e[19], origStr: e[20]
    };
  }

  function phonLabel(o) {
    const parts = [o.yun, o.tone];
    if (o.sheng) parts.push(o.sheng);
    const sub = [o.mod, o.mouth, o.qz].filter(Boolean).join('');
    if (sub) parts.push(sub);
    return parts.join('・');
  }

  function hasActiveFilters() {
    return state.vol !== '' || state.yun !== '' || state.tone !== '' ||
      state.sheng !== '' || state.mod !== '' || state.mouth !== '' ||
      state.qz !== '' || state.htype !== '' || state.north || state.ck || state.alt;
  }

  function highlight(text, term) {
    let out = esc(text);
    if (!term) return out;
    const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return out.replace(new RegExp(safe, 'gi'), (m) => `<mark>${m}</mark>`);
  }

  function parseChars(q) {
    const cleaned = q.replace(/[\s,，、。；;：:「」『』《》\(\)（）\[\]！？?!]+/g, '');
    return [...new Set([...cleaned])];
  }

  function initUI() {
    $('landingMeta').textContent =
      `上下卷 ${DB.yuns.length} 韻部・${DB.xiaoyuns.length.toLocaleString()} 小韻・${DB.entries.length.toLocaleString()} 字條・${DB.errata.length} 條校勘記`;
    $('qInput').disabled = false;
    $('submitBtn').disabled = false;
    $('qInput').focus();

    const up = DB.yunMeta.filter((y) => y.vol === 0);
    const dnS = DB.yunMeta.filter((y) => y.vol === 1 && !y.isRu);
    const dnR = DB.yunMeta.filter((y) => y.vol === 1 && y.isRu);
    $('fYun').innerHTML = `<option value="">不限</option>
      <optgroup label="上卷（${up.length}部）">${up.map((y) => `<option value="${y.idx}">${y.name}</option>`).join('')}</optgroup>
      <optgroup label="下卷・舒聲（${dnS.length}部）">${dnS.map((y) => `<option value="${y.idx}">${y.name}</option>`).join('')}</optgroup>
      <optgroup label="下卷・入聲（${dnR.length}部）">${dnR.map((y) => `<option value="${y.idx}">${y.name}</option>`).join('')}</optgroup>`;
    $('fTone').innerHTML = `<option value="">不限</option>` + DB.tones.map((t, i) => `<option value="${i}">${t}</option>`).join('');
    $('fSheng').innerHTML = `<option value="">不限</option>` + DB.shengs.map((s, i) => `<option value="${i}">${s}</option>`).join('');
    $('fHtype').innerHTML = `<option value="">不限</option>` + DB.htypes.map((h, i) => `<option value="${i}">${h}</option>`).join('');

    const cats = [...new Set(DB.errata.map((r) => r.cat))];
    $('errCat').innerHTML = `<option value="">全部類別</option>` + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

    const xyTable = DB.xyTable || [];
    $('xyYun').innerHTML = `<option value="">全部韻部</option>` + DB.yuns.map((y) => `<option value="${esc(y)}">${esc(y)}</option>`).join('');
    $('xyTone').innerHTML = `<option value="">全部聲調</option>` + DB.tones.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
    const xyShengs = [...new Set(xyTable.map((r) => r[4]).filter(Boolean))];
    $('xySheng').innerHTML = `<option value="">全部七音</option>` + xyShengs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const xyOnsets = [...new Set(xyTable.map((r) => r[6]).filter(Boolean))];
    $('xyOnset').innerHTML = `<option value="">全部聲母IPA</option>` + xyOnsets.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const xyRimes = [...new Set(xyTable.map((r) => r[7]).filter(Boolean))];
    $('xyRime').innerHTML = `<option value="">全部韻母IPA</option>` + xyRimes.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    $('phYun').innerHTML = `<option value="">全部韻部（${DB.yuns.length}部）</option>` + DB.yuns.map((y) => `<option value="${esc(y)}">${esc(y)}</option>`).join('');

    bindEvents();
    initBrowse();
    renderXyTable();
    renderPhonology();
    renderErrata();
    renderDocs();
  }

  function switchView(v) {
    state.view = v;
    document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === `view-${v}`));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function updatePlaceholder() {
    const map = {
      char: '輸入單字或詩句，如：東、從、春花秋月……',
      phon: '輸入南音切語、北音註記或 IPA，如：多翁切、twoŋ、撮口……',
      def: '輸入釋義關鍵詞（已展開「～」），如：螮蝀、藥名、水名……',
      page: '輸入原書頁碼，如：171、343……'
    };
    $('qInput').placeholder = map[state.mode];
  }

  function bindEvents() {
    $('brandHome').addEventListener('click', () => { switchView('query'); resetAll(); });
    document.querySelectorAll('.nav-link').forEach((b) => {
      b.addEventListener('click', () => switchView(b.dataset.view));
    });

    $('modeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.mode-btn');
      if (!btn) return;
      state.mode = btn.dataset.mode;
      $('modeTabs').querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
      updatePlaceholder();
      if (state.q || hasActiveFilters()) executeQuery();
    });

    $('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.q = $('qInput').value.trim();
      state.page = 1;
      executeQuery();
    });

    let timer;
    $('qInput').addEventListener('input', (e) => {
      state.q = e.target.value.trim();
      $('clearBtn').classList.toggle('show', state.q.length > 0);
      clearTimeout(timer);
      timer = setTimeout(() => { state.page = 1; executeQuery(); }, 180);
    });

    $('clearBtn').addEventListener('click', () => {
      $('qInput').value = '';
      state.q = '';
      $('clearBtn').classList.remove('show');
      state.page = 1;
      executeQuery();
      $('qInput').focus();
    });

    document.querySelectorAll('.ex-link').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.m;
        $('modeTabs').querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
        updatePlaceholder();
        $('qInput').value = btn.dataset.q;
        state.q = btn.dataset.q;
        $('clearBtn').classList.add('show');
        state.page = 1;
        executeQuery();
      });
    });

    $('advToggleBtn').addEventListener('click', () => {
      const open = $('advPanel').classList.toggle('open');
      $('advToggleBtn').textContent = open ? '收起音韻條件 ▴' : '音韻條件篩選 ▾';
    });

    const bindFilter = (id, key, isCheck = false) => {
      $(id).addEventListener('change', (e) => {
        state[key] = isCheck ? e.target.checked : e.target.value;
        $('advToggleBtn').classList.toggle('has-active', hasActiveFilters());
        state.page = 1;
        executeQuery();
      });
    };
    bindFilter('fVol', 'vol');
    bindFilter('fYun', 'yun');
    bindFilter('fTone', 'tone');
    bindFilter('fSheng', 'sheng');
    bindFilter('fMod', 'mod');
    bindFilter('fMouth', 'mouth');
    bindFilter('fQz', 'qz');
    bindFilter('fHtype', 'htype');
    bindFilter('chkNorth', 'north', true);
    bindFilter('chkCk', 'ck', true);
    bindFilter('chkAlt', 'alt', true);

    $('resetFiltersBtn').addEventListener('click', () => {
      ['fVol', 'fYun', 'fTone', 'fSheng', 'fMod', 'fMouth', 'fQz', 'fHtype'].forEach((id) => { $(id).value = ''; });
      ['chkNorth', 'chkCk', 'chkAlt'].forEach((id) => { $(id).checked = false; });
      Object.assign(state, { vol: '', yun: '', tone: '', sheng: '', mod: '', mouth: '', qz: '', htype: '', north: false, ck: false, alt: false, page: 1 });
      $('advToggleBtn').classList.remove('has-active');
      executeQuery();
    });

    ['xyQ', 'xyYun', 'xyTone', 'xySheng', 'xyOnset', 'xyRime'].forEach((id) => {
      $(id).addEventListener(id === 'xyQ' ? 'input' : 'change', () => {
        state.xyPage = 1;
        renderXyTable();
      });
    });
    $('xyResetBtn').addEventListener('click', () => {
      ['xyQ', 'xyYun', 'xyTone', 'xySheng', 'xyOnset', 'xyRime'].forEach((id) => { $(id).value = ''; });
      state.xyPage = 1;
      renderXyTable();
    });

    $('errQ').addEventListener('input', renderErrata);
    $('errVol').addEventListener('change', renderErrata);
    $('errCat').addEventListener('change', renderErrata);

    $('phQ').addEventListener('input', renderPhonology);
    $('phYun').addEventListener('change', renderPhonology);
    $('phTone').addEventListener('change', renderPhonology);
    $('phResetBtn').addEventListener('click', () => {
      $('phQ').value = '';
      $('phYun').value = '';
      $('phTone').value = '';
      renderPhonology();
    });

    $('docTabs').addEventListener('click', (e) => {
      const b = e.target.closest('.doc-tab');
      if (!b) return;
      state.docTab = b.dataset.doc;
      $('docTabs').querySelectorAll('.doc-tab').forEach((x) => x.classList.toggle('active', x === b));
      renderDocs();
    });
  }

  function resetAll() {
    $('qInput').value = '';
    $('clearBtn').classList.remove('show');
    ['fVol', 'fYun', 'fTone', 'fSheng', 'fMod', 'fMouth', 'fQz', 'fHtype'].forEach((id) => { $(id).value = ''; });
    ['chkNorth', 'chkCk', 'chkAlt'].forEach((id) => { $(id).checked = false; });
    Object.assign(state, { mode: 'char', q: '', vol: '', yun: '', tone: '', sheng: '', mod: '', mouth: '', qz: '', htype: '', north: false, ck: false, alt: false, page: 1 });
    $('modeTabs').querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === 'char'));
    $('advToggleBtn').classList.remove('has-active');
    updatePlaceholder();
    executeQuery();
  }

  window.lookupChar = function (ch) {
    switchView('query');
    state.mode = 'char';
    $('modeTabs').querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === 'char'));
    updatePlaceholder();
    ['fVol', 'fYun', 'fTone', 'fSheng', 'fMod', 'fMouth', 'fQz', 'fHtype'].forEach((id) => { $(id).value = ''; });
    ['chkNorth', 'chkCk', 'chkAlt'].forEach((id) => { $(id).checked = false; });
    Object.assign(state, { vol: '', yun: '', tone: '', sheng: '', mod: '', mouth: '', qz: '', htype: '', north: false, ck: false, alt: false, page: 1 });
    $('advToggleBtn').classList.remove('has-active');
    $('qInput').value = ch;
    state.q = ch;
    $('clearBtn').classList.add('show');
    executeQuery();
  };

  window.jumpToXyFilter = function (opts) {
    ['xyQ', 'xyYun', 'xyTone', 'xySheng', 'xyOnset', 'xyRime'].forEach((id) => { $(id).value = ''; });
    if (opts.yun) $('xyYun').value = opts.yun;
    if (opts.tone) $('xyTone').value = opts.tone;
    if (opts.onset) $('xyOnset').value = opts.onset;
    if (opts.rime) $('xyRime').value = opts.rime;
    state.xyPage = 1;
    switchView('xytable');
    renderXyTable();
  };

  function matchesFilters(e) {
    if (state.vol !== '' && e[2] !== Number(state.vol)) return false;
    if (state.yun !== '' && e[5] !== Number(state.yun)) return false;
    if (state.tone !== '' && e[6] !== Number(state.tone)) return false;
    if (state.sheng !== '' && e[7] !== Number(state.sheng)) return false;
    if (state.mod !== '' && e[8] !== Number(state.mod)) return false;
    if (state.mouth !== '' && e[9] !== Number(state.mouth)) return false;
    if (state.qz !== '' && e[10] !== Number(state.qz)) return false;
    if (state.htype !== '' && e[12] !== Number(state.htype)) return false;
    if (state.north && !e[14]) return false;
    if (state.ck && !e[16]) return false;
    if (state.alt && !e[18]) return false;
    return true;
  }

  function executeQuery() {
    const q = state.q;
    const activeF = hasActiveFilters();

    if (!q && !activeF) {
      $('searchShell').classList.add('landing');
      $('resultArea').style.display = 'none';
      return;
    }

    $('searchShell').classList.remove('landing');
    $('resultArea').style.display = 'block';

    const hits = [];
    const variantHits = [];

    if (state.mode === 'char' && q) {
      const chars = parseChars(q);
      const charSet = new Set(chars);
      for (const c of chars) {
        const idxs = CHAR_MAP.get(c) || [];
        for (const idx of idxs) {
          if (matchesFilters(DB.entries[idx])) hits.push(idx);
        }
      }
      for (let i = 0; i < DB.entries.length; i++) {
        const e = DB.entries[i];
        if (!e[17] || charSet.has(e[11])) continue;
        for (const c of chars) {
          if (e[17].includes(c)) {
            if (matchesFilters(e)) variantHits.push({ idx: i, matchedChar: c });
            break;
          }
        }
      }
    } else {
      const ql = q.toLowerCase();
      const pageQ = q.replace(/^p\.?/i, '').trim();
      for (let i = 0; i < DB.entries.length; i++) {
        const e = DB.entries[i];
        if (!matchesFilters(e)) continue;
        if (q) {
          if (state.mode === 'phon') {
            const hay = (e[13] + ' ' + e[14] + ' ' + e[19]).toLowerCase();
            if (!hay.includes(ql)) continue;
          } else if (state.mode === 'def') {
            if (!EXP_DEFS[i].includes(q) && !e[15].includes(q)) continue;
          } else if (state.mode === 'page') {
            if (e[3] !== pageQ) continue;
          }
        }
        hits.push(i);
      }
    }

    state.results = hits;
    state.variantHits = variantHits;
    renderResults();
  }

  function renderResults() {
    const total = state.results.length;
    const isCharQuery = state.mode === 'char' && state.q.length > 0;
    const chars = isCharQuery ? parseChars(state.q) : [];

    $('resultBar').innerHTML = `<div>共檢出 <strong>${total.toLocaleString()}</strong> 條記錄${state.variantHits.length ? `（另有異體字線索 ${state.variantHits.length} 條）` : ''}</div>
      <div>${total > 0 ? `<button class="link-btn" id="copyAllBtn">複製本頁引用</button>` : ''}</div>`;

    if (isCharQuery && chars.length > 1) {
      const items = chars.map((c) => {
        const matched = state.results.filter((i) => DB.entries[i][11] === c);
        if (!matched.length) return `<span class="batch-item miss">${esc(c)}<small>未收</small></span>`;
        const yuns = [...new Set(matched.map((i) => DB.yuns[DB.entries[i][5]] + DB.tones[DB.entries[i][6]]))].slice(0, 2).join('／');
        return `<a class="batch-item" href="#cg-${encodeURIComponent(c)}">${esc(c)}<small>${esc(yuns)}${matched.length > 2 ? '…' : ''}</small></a>`;
      }).join('');
      $('batchIndex').innerHTML = `<div class="batch-index-title">多字速覽（點擊跳轉至該字條目）：</div><div class="batch-list">${items}</div>`;
      $('batchIndex').style.display = 'block';
    } else {
      $('batchIndex').style.display = 'none';
    }

    if (!total && !state.variantHits.length) {
      $('resultList').innerHTML = `<div class="empty-msg">查無符合條件的條目。</div>`;
      $('pager').innerHTML = '';
      return;
    }

    let html = '';

    if (isCharQuery) {
      for (const c of chars) {
        const idxs = state.results.filter((i) => DB.entries[i][11] === c);
        if (!idxs.length) continue;
        html += `<div class="char-group" id="cg-${encodeURIComponent(c)}">
          <div class="char-group-head">
            <div class="big-char">${esc(c)}</div>
            <div class="char-meta">共 ${idxs.length} 音</div>
          </div>
          ${idxs.map((eid, n) => renderEntryHtml(getEntry(eid), n + 1, false)).join('')}
        </div>`;
      }
      $('pager').innerHTML = '';
    } else {
      const totalPages = Math.ceil(total / state.pageSize);
      if (state.page > totalPages) state.page = Math.max(1, totalPages);
      const start = (state.page - 1) * state.pageSize;
      const slice = state.results.slice(start, start + state.pageSize);
      html += `<div class="char-group">${slice.map((eid, n) => renderEntryHtml(getEntry(eid), start + n + 1, true)).join('')}</div>`;
      renderPager($('pager'), state.page, totalPages, (p) => {
        state.page = p;
        renderResults();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    if (state.variantHits.length) {
      html += `<div class="variant-section">
        <h4>異體字關聯（原書釋義註明「亦作／同」者）：</h4>
        ${state.variantHits.slice(0, 20).map((v) => {
          const o = getEntry(v.idx);
          return `<div style="padding:4px 0; font-family:var(--serif); font-size:15px;">
            查「${esc(v.matchedChar)}」→ 見正字 <button class="hp-char self" onclick="lookupChar('${esc(o.char)}')">${esc(o.char)}</button>
            （${esc(phonLabel(o))}・${esc(o.fq)}・${esc(o.vol)} p.${esc(o.page)}）〔${esc(o.def)}〕
          </div>`;
        }).join('')}
      </div>`;
    }

    $('resultList').innerHTML = html;

    const copyAllBtn = $('copyAllBtn');
    if (copyAllBtn) {
      copyAllBtn.addEventListener('click', () => {
        const slice = isCharQuery ? state.results : state.results.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
        const txt = slice.map((i) => buildCitation(getEntry(i))).join('\n');
        copyText(txt, `已複製 ${slice.length} 條引用`);
      });
    }
  }

  function renderEntryHtml(o, num, showInlineChar) {
    const xy = DB.xiaoyuns[o.xyIdx];
    const hlPhon = state.mode === 'phon' ? state.q : '';
    const hlDef = state.mode === 'def' ? state.q : '';

    const hpBtns = xy[14].map((eid) => {
      const ch = DB.entries[eid][11];
      const isSelf = eid === o.id;
      return `<button class="hp-char ${isSelf ? 'self' : ''}" onclick="lookupChar('${esc(ch)}')">${esc(ch)}</button>`;
    }).join('');

    let ckBlock = '';
    if (o.ck) {
      const isNoteOnly = o.ck.startsWith('按：') || o.ck.startsWith('注：');
      ckBlock = `<div class="entry-ck ${isNoteOnly ? 'note-only' : ''}">
        <b>【${isNoteOnly ? '按語／考釋' : '校勘記'}】</b>${esc(o.ck)}
      </div>`;
    }

    return `<div class="entry-item">
      <div class="entry-head-line">
        <div class="entry-phon">
          <span class="entry-num">${num}.</span>
          ${showInlineChar ? `<span class="entry-char-inline" onclick="lookupChar('${esc(o.char)}')">${esc(o.char)}</span>` : ''}
          <span class="phon-status">${esc(phonLabel(o))}</span>
          ${o.fq ? `<span class="phon-fq">${highlight(o.fq, hlPhon)}</span>` : ''}
          ${o.ipa ? `<span class="phon-ipa">${highlight(o.ipa, hlPhon)}</span>` : ''}
          ${o.htype !== '普通' ? `<span class="phon-type">${esc(o.htype)}</span>` : ''}
        </div>
        <div class="entry-loc">
          <span>${esc(o.vol)} p.${esc(o.page)}</span>
          <button class="mini-act" onclick="toggleOrig(${o.id})">原書</button>
          <button class="mini-act" onclick="copyOne(${o.id})">複製</button>
        </div>
      </div>

      ${o.north ? `<div class="entry-north"><b>北音註記：</b>${highlight(o.north, hlPhon)}</div>` : ''}
      <div class="entry-def">${o.def ? `〔${highlight(o.def, hlDef)}〕` : '<span style="color:var(--faint)">（原書無釋義）</span>'}</div>
      ${(o.variants || o.altRead) ? `<div class="entry-submeta">
        ${o.variants ? `<span><b>異體：</b>${esc(o.variants)}</span>` : ''}
        ${o.altRead ? `<span><b>又音／兼收：</b>${esc(o.altRead)}</span>` : ''}
      </div>` : ''}

      <div id="orig-${o.id}" class="entry-orig">原書底本：${esc(o.origStr)}（條目 ${esc(o.code)}／小韻 ${esc(xy[1])}）</div>
      ${ckBlock}

      <div class="homophones">
        同小韻（${esc(xy[9])}組，共 ${xy[14].length} 字）：${hpBtns}
        ${xy[14].length > 1 ? `<button class="mini-act" style="margin-left:8px;" onclick="toggleXyExpand(${o.id}, ${o.xyIdx})">展開全組釋義 ▾</button>` : ''}
        <div id="xyexp-${o.id}" class="xy-expand"></div>
      </div>
    </div>`;
  }

  window.toggleOrig = function (id) {
    const el = $(`orig-${id}`);
    if (el) el.classList.toggle('show');
  };

  window.toggleXyExpand = function (entryId, xyIdx) {
    const box = $(`xyexp-${entryId}`);
    if (!box) return;
    if (box.classList.contains('show')) { box.classList.remove('show'); return; }
    if (!box.dataset.loaded) {
      const xy = DB.xiaoyuns[xyIdx];
      box.innerHTML = xy[14].map((eid) => {
        const e = DB.entries[eid];
        return `<div class="xy-expand-row">
          <span class="c" onclick="lookupChar('${esc(e[11])}')">${esc(e[11])}</span>
          <span>${e[15] ? `〔${esc(e[15])}〕` : '（無釋義）'}${e[14] ? ` <small style="color:var(--muted)">[${esc(e[14])}]</small>` : ''}</span>
        </div>`;
      }).join('');
      box.dataset.loaded = '1';
    }
    box.classList.add('show');
  };

  function buildCitation(o) {
    return `《韻學驪珠》${o.vol}（p.${o.page}）${phonLabel(o)}${o.fq ? '・' + o.fq : ''}${o.ipa ? ' ' + o.ipa : ''}：「${o.char}」〔${o.def}〕`;
  }

  window.copyOne = function (id) {
    copyText(buildCitation(getEntry(id)), '已複製引用');
  };

  function copyText(txt, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast(msg));
    } else {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast(msg);
    }
  }

  function renderPager(el, cur, total, onPage) {
    if (total <= 1) { el.innerHTML = ''; return; }
    const btns = [];
    const add = (label, p, dis, act) => btns.push(`<button class="${act ? 'active' : ''}" ${dis ? 'disabled' : `data-p="${p}"`}>${label}</button>`);
    add('上一頁', cur - 1, cur === 1, false);
    const s = Math.max(1, cur - 2), e = Math.min(total, cur + 2);
    if (s > 1) add('1', 1, false, false);
    for (let p = s; p <= e; p++) add(p, p, false, p === cur);
    if (e < total) add(total, total, false, false);
    add('下一頁', cur + 1, cur === total, false);
    el.innerHTML = btns.join('') + `<span>第 ${cur} / ${total} 頁</span>`;
    el.querySelectorAll('button[data-p]').forEach((b) => {
      b.addEventListener('click', () => onPage(Number(b.dataset.p)));
    });
  }

  function initBrowse() {
    const up = DB.yunMeta.filter((y) => y.vol === 0);
    const dnS = DB.yunMeta.filter((y) => y.vol === 1 && !y.isRu);
    const dnR = DB.yunMeta.filter((y) => y.vol === 1 && y.isRu);
    const sec = (title, arr) => `<div class="yun-sec-label">${title}</div>` +
      arr.map((y) => `<button class="yun-btn ${y.idx === state.browseYun ? 'active' : ''}" data-yi="${y.idx}">${esc(y.name)} <small>${y.count}</small></button>`).join('');
    $('yunList').innerHTML = sec(`上卷（${up.length} 部）`, up) + sec(`下卷・舒聲（${dnS.length} 部）`, dnS) + sec(`下卷・入聲（${dnR.length} 部）`, dnR);
    $('yunList').addEventListener('click', (e) => {
      const b = e.target.closest('.yun-btn');
      if (!b) return;
      state.browseYun = Number(b.dataset.yi);
      state.browseTone = null;
      $('yunList').querySelectorAll('.yun-btn').forEach((x) => x.classList.toggle('active', Number(x.dataset.yi) === state.browseYun));
      renderBrowse();
    });
    renderBrowse();
  }

  function renderBrowse() {
    const ym = DB.yunMeta[state.browseYun];
    const yXys = DB.xiaoyuns.filter((x) => x[3] === state.browseYun);
    const availTones = [...new Set(yXys.map((x) => x[4]))].sort((a, b) => a - b);
    if (state.browseTone === null || !availTones.includes(state.browseTone)) state.browseTone = availTones[0];

    const toneBtns = availTones.map((ti) => {
      const cnt = yXys.filter((x) => x[4] === ti).reduce((acc, x) => acc + x[14].length, 0);
      return `<button class="tone-btn ${ti === state.browseTone ? 'active' : ''}" data-ti="${ti}">${DB.tones[ti]}（${cnt}）</button>`;
    }).join('');

    const curXys = yXys.filter((x) => x[4] === state.browseTone);
    const bySheng = new Map();
    curXys.forEach((x) => {
      const s = x[5];
      if (!bySheng.has(s)) bySheng.set(s, []);
      bySheng.get(s).push(x);
    });

    let bodyHtml = '';
    bySheng.forEach((arr, si) => {
      const sName = si >= 0 ? DB.shengs[si] : '未標七音';
      const rows = arr.map((xy) => {
        const sub = [xy[6] >= 0 ? DB.mods[xy[6]] : '', xy[7] >= 0 ? DB.mouths[xy[7]] : '', xy[8] >= 0 ? DB.qzs[xy[8]] : ''].filter(Boolean).join('');
        const charBtns = xy[14].map((eid, idx) => {
          const ch = DB.entries[eid][11];
          return `<button class="dict-char ${idx === 0 ? 'head' : ''}" onclick="lookupChar('${esc(ch)}')">${esc(ch)}</button>`;
        }).join('');
        return `<div class="xy-row">
          <div class="xy-label">
            <strong>${esc(xy[9])}組</strong> ${esc(xy[10])}・${esc(sub)}
            <span class="ipa">${esc(xy[12])}</span>
          </div>
          <div class="xy-chars">${charBtns}</div>
        </div>`;
      }).join('');
      bodyHtml += `<div class="sheng-block"><div class="sheng-title">${esc(sName)}</div>${rows}</div>`;
    });

    $('yunContent').innerHTML = `
      <div class="yun-header">
        <h2>${esc(ym.name)}韻 <span style="font-size:13.5px;color:var(--muted);font-weight:400;">${DB.vols[ym.vol]}・${ym.xyCount} 小韻・${ym.count} 字</span></h2>
        <span style="font-size:12.5px;color:var(--faint);">點擊任意字頭查閱完整釋義</span>
      </div>
      <div class="tone-strip" id="browseToneStrip">${toneBtns}</div>
      ${bodyHtml}
    `;

    $('browseToneStrip').addEventListener('click', (e) => {
      const b = e.target.closest('.tone-btn');
      if (!b) return;
      state.browseTone = Number(b.dataset.ti);
      renderBrowse();
    });
  }

  function renderXyTable() {
    const rows = DB.xyTable || [];
    const q = $('xyQ').value.trim().toLowerCase();
    const yun = $('xyYun').value;
    const tone = $('xyTone').value;
    const sheng = $('xySheng').value;
    const onset = $('xyOnset').value;
    const rime = $('xyRime').value;

    const list = rows.filter((r) => {
      if (yun && r[2] !== yun) return false;
      if (tone && r[3] !== tone) return false;
      if (sheng && r[4] !== sheng) return false;
      if (onset && r[6] !== onset) return false;
      if (rime && r[7] !== rime) return false;
      if (q) {
        const hay = `${r[0]} ${r[1]} ${r[2]} ${r[8]} ${r[9]} ${r[10]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    $('xyCount').textContent = `共篩出 ${list.length.toLocaleString()} / ${rows.length.toLocaleString()} 條小韻`;
    if (!list.length) {
      $('xyTableBody').innerHTML = `<tr><td colspan="11" class="empty-msg">查無符合條件的小韻。</td></tr>`;
      $('xyPager').innerHTML = '';
      return;
    }

    const totalPages = Math.ceil(list.length / state.xyPageSize);
    if (state.xyPage > totalPages) state.xyPage = Math.max(1, totalPages);
    const start = (state.xyPage - 1) * state.xyPageSize;
    const slice = list.slice(start, start + state.xyPageSize);

    $('xyTableBody').innerHTML = slice.map((r) => `
      <tr>
        <td class="mono">${esc(r[0])}</td>
        <td class="mono">${esc(r[1])}</td>
        <td class="serif">${esc(r[2])}</td>
        <td>${esc(r[3])}</td>
        <td>${esc(r[4])}</td>
        <td>${esc(r[5])}</td>
        <td class="mono">${esc(r[6])}</td>
        <td class="mono">${esc(r[7])}</td>
        <td class="mono"><strong>${esc(r[8])}</strong></td>
        <td>${r[9] ? `<button class="head-link" onclick="lookupChar('${esc(r[9])}')">${esc(r[9])}</button>` : '—'}</td>
        <td class="serif">${esc(r[10])}</td>
      </tr>
    `).join('');

    renderPager($('xyPager'), state.xyPage, totalPages, (p) => {
      state.xyPage = p;
      renderXyTable();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  const MATRIX_ONSETS = [
    'p', 'pʰ', 'pʱ', 'm',
    'f', 'fʱ', 'ʋ',
    't', 'tʰ', 'tʱ', 'n', 'l',
    'k', 'kʰ', 'kʱ', 'ŋ',
    'h', 'hʱ', 'ʔ', 'ʔʱ',
    'ts', 'tsʰ', 'tsʱ', 's', 'sʱ',
    'tʃ', 'tʃʰ', 'tʃʱ', 'ʃ', 'ʃʱ', 'ɹ'
  ];

  const ONSET_MERGE = {
    'c': 'k', 'cʰ': 'kʰ', 'cʱ': 'kʱ',
    'ç': 'h', 'çʱ': 'hʱ',
    'ɲ': 'ŋ',
    'tʂ': 'tʃ', 'tʂʰ': 'tʃʰ', 'tʂʱ': 'tʃʱ',
    'ʂ': 'ʃ', 'ʂʱ': 'ʃʱ'
  };

  const TONE_TO_4 = {
    '陰平': '平', '陽平': '平',
    '陰上': '上', '中上': '上', '陽上': '上',
    '陰去': '去', '陽去': '去',
    '陰入': '入', '陽入': '入'
  };

  let MATRIX_CACHE = null;

  function buildPhonMatrix() {
    if (MATRIX_CACHE) return MATRIX_CACHE;
    const rows = DB.xyTable || [];
    const yunOrder = new Map(DB.yuns.map((y, i) => [y, i]));
    const rimeMeta = new Map();
    const grid = new Map();

    for (const r of rows) {
      const [seq, page, yun, tone, sheng, qz, o, ri, ipa, head, fq] = r;
      let oEff = o;
      if (ipa.startsWith('ʋ')) oEff = 'ʋ';
      else if (ipa.startsWith('fʱ')) oEff = 'fʱ';

      const hasJ = oEff.endsWith('j');
      const baseO = hasJ ? oEff.slice(0, -1) : oEff;
      const oNorm = ONSET_MERGE[baseO] || baseO;

      let rNorm = ri;
      if (hasJ && ri && !['i', 'y', 'j', 'ɥ', 'w', 'ɿ'].includes(ri[0])) {
        rNorm = 'j' + ri;
      }

      const t4 = TONE_TO_4[tone] || tone;
      if (!rimeMeta.has(rNorm)) {
        rimeMeta.set(rNorm, { rime: rNorm, yun, isRu: t4 === '入' });
      }
      const key = `${rNorm}|${t4}|${oNorm}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push({ head: head || '—', tone, ipa, fq, yun, seq });
    }

    const huOrder = (rm) => {
      if (rm.startsWith('ɥ') || rm.startsWith('y')) return 3;
      if (rm.startsWith('w') || rm === 'u' || rm === 'uʔ') return 2;
      if (rm.startsWith('j') || rm === 'i' || rm === 'iʔ') return 1;
      return 0;
    };

    const sortedRimes = [...rimeMeta.values()].sort((a, b) => {
      const ya = yunOrder.get(a.yun) ?? 99;
      const yb = yunOrder.get(b.yun) ?? 99;
      if (ya !== yb) return ya - yb;
      const ha = huOrder(a.rime), hb = huOrder(b.rime);
      if (ha !== hb) return ha - hb;
      return a.rime.localeCompare(b.rime);
    });

    MATRIX_CACHE = { sortedRimes, grid };
    return MATRIX_CACHE;
  }

  function renderPhonology() {
    const { sortedRimes, grid } = buildPhonMatrix();
    const q = $('phQ').value.trim().toLowerCase();
    const fYun = $('phYun').value;
    const fTone = $('phTone').value;

    $('phonMatrixHead').innerHTML = `<tr>
      <th class="sticky-col-1">韻部</th>
      <th class="sticky-col-2">韻母</th>
      <th class="sticky-col-3">調</th>
      ${MATRIX_ONSETS.map((o) => `<th>${esc(o)}</th>`).join('')}
    </tr>`;

    let bodyHtml = '';
    let rowCount = 0;
    let xyCount = 0;

    for (const rm of sortedRimes) {
      if (fYun && rm.yun !== fYun) continue;
      const tones = rm.isRu ? ['入'] : ['平', '上', '去'];
      const filteredTones = fTone ? tones.filter((t) => t === fTone) : tones;
      if (!filteredTones.length) continue;

      const rowSpecs = [];
      for (const t4 of filteredTones) {
        let rowHasMatch = false;
        let rowXy = 0;
        const cells = MATRIX_ONSETS.map((o) => {
          const items = grid.get(`${rm.rime}|${t4}|${o}`) || [];
          rowXy += items.length;
          if (q && items.some((it) => it.head.toLowerCase().includes(q) || it.ipa.toLowerCase().includes(q))) {
            rowHasMatch = true;
          }
          return items;
        });
        if (q && !rowHasMatch && !rm.rime.toLowerCase().includes(q) && !rm.yun.includes(q)) continue;
        rowSpecs.push({ t4, cells, rowXy });
      }

      if (!rowSpecs.length) continue;

      rowSpecs.forEach((spec, idx) => {
        rowCount++;
        xyCount += spec.rowXy;
        const isLast = idx === rowSpecs.length - 1;
        const cellsHtml = spec.cells.map((items) => {
          if (!items.length) return '<td></td>';
          return `<td>${items.map((it) =>
            `<button class="mx-char" title="${esc(it.yun)}・${esc(it.tone)} [${esc(it.ipa)}] ${esc(it.fq)}" onclick="lookupChar('${esc(it.head)}')">${esc(it.head)}</button>`
          ).join('<span class="mx-sep">/</span>')}</td>`;
        }).join('');

        bodyHtml += `<tr class="${isLast ? 'rime-end' : ''}">
          <td class="sticky-col-1">${idx === 0 ? esc(rm.yun) : ''}</td>
          <td class="sticky-col-2">${idx === 0 ? esc(rm.rime) : ''}</td>
          <td class="sticky-col-3">${esc(spec.t4)}</td>
          ${cellsHtml}
        </tr>`;
      });
    }

    $('phMeta').textContent = `顯示 ${rowCount} 行（共 ${MATRIX_ONSETS.length} 聲母 × ${sortedRimes.length} 韻母，涵蓋 ${xyCount.toLocaleString()} 組小韻）`;
    $('phonMatrixBody').innerHTML = bodyHtml || `<tr><td colspan="${MATRIX_ONSETS.length + 3}" class="empty-msg">查無符合條件的音節。</td></tr>`;
  }

  function renderErrata() {
    const q = $('errQ').value.trim();
    const vol = $('errVol').value;
    const cat = $('errCat').value;

    const list = DB.errata.filter((r) => {
      if (vol && r.vol !== vol) return false;
      if (cat && r.cat !== cat) return false;
      if (q && !`${r.code}${r.char}${r.yun}${r.tone}${r.defText}${r.note}`.includes(q)) return false;
      return true;
    });

    $('errCount').textContent = `共 ${list.length} / ${DB.errata.length} 條校勘記`;
    if (!list.length) {
      $('errList').innerHTML = `<div class="empty-msg">查無符合條件的校勘記錄。</div>`;
      return;
    }

    $('errList').innerHTML = list.map((r) => `
      <div class="err-card">
        <div class="err-card-top">
          <div>
            <span class="err-id">#${String(r.id).padStart(3, '0')}</span>
            <button class="err-char-btn" onclick="lookupChar('${esc(r.char)}')">${esc(r.char)}</button>
            <span style="color:var(--muted)">${esc(r.vol)} p.${esc(r.page)}・${esc(r.yun)}・${esc(r.tone)}・${esc(r.sheng)}・${esc(r.qz)}</span>
          </div>
          <span style="font-size:12px;color:var(--muted)">${esc(r.cat)}｜${esc(r.code)}</span>
        </div>
        ${r.defText ? `<div class="err-def">釋義：〔${esc(r.defText)}〕</div>` : ''}
        <div class="err-note">${q ? highlight(r.note, q) : esc(r.note)}</div>
      </div>
    `).join('');
  }

  function renderDocs() {
    const docs = DB.docs || {};
    if (state.docTab === 'fanli') {
      $('docContent').innerHTML = `
        <h3>韻學驪珠凡例（共 ${(docs.fanli || []).length} 條）</h3>
        ${(docs.fanli || []).map((line) => `<div class="fanli-item">${esc(line)}</div>`).join('')}
      `;
    } else if (state.docTab === 'yunNotes') {
      $('docContent').innerHTML = `
        <h3>各韻收音與按語（含入聲總按）</h3>
        ${(docs.yunNotes || []).map((item) => `
          <div class="yun-note-item">
            <h4>${esc(item.title)}</h4>
            ${item.body.split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}
          </div>
        `).join('')}
      `;
    } else {
      const initRows = docs.ipaInitials || [];
      const rimeRows = docs.ipaRimes || [];
      $('docContent').innerHTML = `
        <h3>國際音標說明</h3>
        <h4 style="font-family:var(--serif);margin:14px 0 8px;color:var(--accent);">聲母</h4>
        <div class="table-scroll">
          <table class="data-table" style="min-width:480px;">
            <thead><tr>${(initRows[0] || []).map((h) => `<th>${esc(h || '七音')}</th>`).join('')}</tr></thead>
            <tbody>${initRows.slice(1).map((r) => `<tr>${r.map((c, idx) => `<td class="${idx === 0 ? 'serif' : 'mono'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
        <div class="phon-notes">${(docs.ipaInitialNotes || []).map((n) => `<p>${formatMdInline(n)}</p>`).join('')}</div>

        <h4 style="font-family:var(--serif);margin:20px 0 8px;color:var(--accent);">韻部</h4>
        <div class="table-scroll">
          <table class="data-table" style="min-width:480px;">
            <thead><tr><th>韻部</th><th>基本韻母</th><th>滿口</th><th>撮口</th></tr></thead>
            <tbody>${rimeRows.slice(1).map((r) => `<tr>${r.map((c, idx) => `<td class="${idx === 0 ? 'serif' : 'mono'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
        <div class="phon-notes">${(docs.ipaRimeNotes || []).map((n) => `<p>${formatMdInline(n)}</p>`).join('')}</div>
      `;
    }
  }

  loadDatabase()
    .then((data) => {
      DB = data;
      buildIndexes();
      initUI();
    })
    .catch((err) => {
      $('landingMeta').textContent = '數據庫載入失敗：' + err.message;
    });
})();
