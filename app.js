/* 기사 필기 학습 — 앱 로직 (외부 라이브러리 없음, 기록은 브라우저 localStorage에만 저장) */
(function () {
  'use strict';

  const D = window.CQ_DATA;
  const view = document.getElementById('view');
  const toastEl = document.getElementById('toast');
  if (!D) { view.textContent = 'data.js를 불러오지 못했습니다. index.html과 같은 폴더에 있는지 확인하세요.'; return; }

  /* ───────── 저장소 ───────── */
  const KEY = 'kisa-study.v1';
  function emptyStore() {
    return {
      stats: {}, plan: {}, custom: [], cards: {}, days: {}, mocks: [], marks: {}, notes: {}, learnQ: {}, learned: {},
      pref: { exam: 'elec', sub: 'all', mode: 'random', src: 'all', reveal: 'after', listShow: true }
    };
  }
  function normalize(s) {
    const base = emptyStore();
    if (!s || typeof s !== 'object') return base;
    Object.keys(base).forEach(function (k) { if (s[k] === undefined || s[k] === null) s[k] = base[k]; });
    if (!Array.isArray(s.custom)) s.custom = [];
    if (!Array.isArray(s.mocks)) s.mocks = [];
    s.pref = Object.assign({}, base.pref, s.pref);
    return s;
  }
  function loadStore() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return emptyStore(); }
  }
  let store = loadStore();
  let warnedStorage = false;
  /* 가져온 문제(기출 묶음 등)는 분량이 커서 IndexedDB에 따로 둔다. 쓸 수 없으면 예전처럼 localStorage(store.custom)에 둔다. */
  let imported = [];
  let idbOk = false;
  let dbp = null;
  function idb() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no idb')); return; }
      const r = indexedDB.open('kisa-study', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { rej(new Error('blocked')); };
    });
    return dbp;
  }
  function idbGet(k) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        const r = db.transaction('kv', 'readonly').objectStore('kv').get(k);
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
    });
  }
  function idbSet(k, v) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(v, k);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
        tx.onabort = function () { rej(tx.error || new Error('abort')); };
      });
    });
  }
  function loadImported() {
    return idbGet('imported').then(function (arr) {
      idbOk = true;
      imported = Array.isArray(arr) ? arr : [];
      const legacy = store.custom.filter(function (q) { return q.imp; });
      if (!legacy.length) return;
      // 예전 버전에서 localStorage에 넣어 둔 가져온 문제를 IndexedDB로 옮긴다
      const have = {};
      imported.forEach(function (q) { have[q.id] = true; });
      legacy.forEach(function (q) { if (!have[q.id]) imported.push(q); });
      return idbSet('imported', imported).then(function () {
        store.custom = store.custom.filter(function (q) { return !q.imp; });
        save();
      });
    }).catch(function () {
      idbOk = false;
      imported = store.custom.filter(function (q) { return q.imp; });
      store.custom = store.custom.filter(function (q) { return !q.imp; });
    });
  }
  function saveImported() {
    kReset();
    if (idbOk) return idbSet('imported', imported).then(function () { return true; }, function () { return false; });
    return Promise.resolve(save());
  }
  function storeJson() {
    // IndexedDB를 못 쓰는 브라우저에서는 가져온 문제도 localStorage에 함께 둔다
    if (idbOk || !imported.length) return JSON.stringify(store);
    return JSON.stringify(Object.assign({}, store, { custom: store.custom.concat(imported) }));
  }
  function save() {
    try { localStorage.setItem(KEY, storeJson()); return true; }
    catch (e) {
      if (!warnedStorage) { warnedStorage = true; toast('브라우저 저장 공간이 부족하거나 저장이 막혀 있습니다.'); }
      return false;
    }
  }

  /* ───────── 유틸 ───────── */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function fmt(s) {
    return esc(s)
      .replace(/_\{([^}]*)\}/g, '<sub>$1</sub>')
      .replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>')
      .replace(/\n/g, '<br>');
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function today() { return ymd(new Date()); }
  function daysUntil(s) {
    const n = new Date();
    const t0 = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    return Math.round((parseYmd(s) - t0) / 86400000);
  }
  function fmtDay(s) { const d = parseYmd(s); return (d.getMonth() + 1) + '.' + d.getDate() + '(' + '일월화수목금토'.charAt(d.getDay()) + ')'; }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function normKey(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2400);
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ───────── 데이터 도우미 ───────── */
  const EXAM_IDS = Object.keys(D.exams);
  function examName(ex) { return D.exams[ex] ? D.exams[ex].name : ex; }
  function subjects(ex) { return D.exams[ex] ? D.exams[ex].subjects : []; }
  // old: 출제기준에서 빠진 옛 과목 — '전체'·모의고사에서 빼고, 문제가 있을 때만 따로 고를 수 있게 보인다
  function oldSub(ex, id) { return subjects(ex).some(function (s) { return s.id === id && s.old; }); }
  function visSubs(ex) { return subjects(ex).filter(function (s) { return !s.old || allQ().some(function (q) { return q.exam === ex && q.subject === s.id; }); }); }
  function subjName(ex, id) {
    const s = subjects(ex).filter(function (x) { return x.id === id; })[0];
    return s ? s.name : id;
  }
  function allQ() { return D.questions.concat(store.custom, imported); }
  // 출처: base(기본 문제) · my(직접 입력) · imp:<묶음 이름>(가져온 문제) · imp(가져온 문제 전체) · yr:<연도>(그 해 기출 전체)
  function srcKey(q) { if (q.imp) return 'imp:' + (q.src || '가져온 문제'); if (q.custom) return 'my'; return 'base'; }
  function srcLabel(k) {
    if (k === 'all') return '전체'; if (k === 'base') return '기본 문제'; if (k === 'my') return '내 문제';
    if (k === 'imp') return '가져온 문제 전체';
    if (k.indexOf('yr:') === 0) return k.slice(3) + '년 전체';
    return k.slice(4);
  }
  function srcMatch(q, src) {
    if (!src || src === 'all') return true;
    if (src === 'imp') return !!q.imp;
    if (src.indexOf('yr:') === 0) return !!q.imp && String(q.year) === src.slice(3);
    return srcKey(q) === src;
  }
  function sourcesOf(ex) {
    const cnt = {};
    allQ().forEach(function (q) { if (q.exam === ex) { const k = srcKey(q); cnt[k] = (cnt[k] || 0) + 1; } });
    const keys = Object.keys(cnt).sort(function (a, b) {
      const rank = function (k) { return k === 'base' ? 0 : k === 'my' ? 1 : 2; };
      return rank(a) - rank(b) || a.localeCompare(b, 'ko', { numeric: true });
    });
    return keys.map(function (k) { return { key: k, n: cnt[k] }; });
  }
  function pool(ex, sub, src) {
    src = src || 'all';
    return allQ().filter(function (q) {
      return q.exam === ex && ((!sub || sub === 'all') ? !oldSub(ex, q.subject) : q.subject === sub) && srcMatch(q, src);
    });
  }
  function st(id) { return store.stats[id]; }
  function inWrongNote(id) { const s = st(id); return !!(s && s.w > 0 && (s.streak || 0) < 2); }
  function needsReview(id) { return inWrongNote(id) || !!store.marks[id]; }
  function unseen(id) { return !st(id); }
  function record(q, ok) {
    const s = store.stats[q.id] || { n: 0, c: 0, w: 0, streak: 0 };
    s.n += 1;
    if (ok) { s.c += 1; s.streak = (s.streak || 0) + 1; } else { s.w += 1; s.streak = 0; }
    s.t = Date.now();
    store.stats[q.id] = s;
    const k = today();
    store.days[k] = (store.days[k] || 0) + 1;
    save();
  }
  function makeItem(q, peek) {
    const idx = q.o.map(function (_, i) { return i; });
    // 기출은 해설이 ①②③④ 번호로 설명하므로 보기 순서를 원래대로 둔다
    return { q: q, order: q.fixed ? idx : shuffle(idx), pick: null, peek: !!peek, hideExp: false, memoOpen: false };
  }
  /* 그림: 가져온 파일에 든 data:image(base64)만 허용한다 */
  const IMG_RE = /^data:image\/(webp|png|jpeg|gif);base64,[A-Za-z0-9+/]+=*$/;
  function okImg(u) { return typeof u === 'string' && u.length < 600000 && IMG_RE.test(u); }
  function figs(list, cls) {
    if (!Array.isArray(list)) return '';
    return list.filter(okImg).map(function (u) { return '<img class="' + cls + '" src="' + u + '" alt="그림" loading="lazy">'; }).join('');
  }
  function optHtml(q, i) {
    const img = q.oi && okImg(q.oi[i]) ? '<img class="ofig" src="' + q.oi[i] + '" alt="보기 그림" loading="lazy">' : '';
    return fmt(q.o[i]) + img;
  }
  // 보기 번호 표시: 화면에 보이는 순서 기준(섞였으면 섞인 번호)
  const CIRC = ['①', '②', '③', '④', '⑤'];
  function ansLabel(it) { const k = it.order.indexOf(it.q.a); return k >= 0 ? CIRC[k] + ' ' : ''; }
  function pickLabel(it) { const k = it.order.indexOf(it.pick); return k >= 0 ? CIRC[k] + ' ' : ''; }
  function qHtml(q) { return (q.tag ? '<div class="q-tag">' + esc(q.tag) + '</div>' : '') + '<div class="q">' + fmt(q.q) + '</div>' + (q.qi ? '<div class="figs">' + figs(q.qi, 'qfig') + '</div>' : ''); }
  function expBody(q) {
    let h = q.e ? fmt(q.e) : '';
    if (q.ei) h += figs(q.ei, 'qfig');
    if (q.old) h += '<div class="pg-note">2021년 KEC 시행 전 기출입니다. 수치·용어가 현행 KEC와 다를 수 있습니다.</div>';
    if (q.note) h += '<div class="pg-note">' + esc(q.note) + '</div>';
    if (q.pg) h += '<div class="pg-note">원문: 해설집 ' + esc(q.pg) + '쪽' + (q.chk ? ' · 수식·그림이 복잡한 문제라 원문과 함께 보세요' : '') + '</div>';
    h += conceptChips(q);
    return h;
  }

  /* ───────── 라우팅 ───────── */
  const tabs = Array.prototype.slice.call(document.querySelectorAll('.tabbar [data-tab]'));
  const R = {};
  let session = null;   // 문제풀이(quiz/list) · 모의고사(mock)
  let cardState = null;
  let timerId = null;

  function currentTab() { const h = (location.hash || '#home').slice(1); return R[h] ? h : 'home'; }
  function route() {
    closeSheet();
    const name = currentTab();
    if (session && session.tab !== name) endSession();
    tabs.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    R[name]();
    window.scrollTo(0, 0);
  }
  function rerender() { R[currentTab()](); }
  function rerenderKeep() { const y = window.scrollY; rerender(); window.scrollTo(0, y); }
  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      const t = b.getAttribute('data-tab');
      if (currentTab() === t) { if (session) endSession(); if (t === 'learn') lr.mode = 'home'; route(); } else { location.hash = t; }
    });
  });
  window.addEventListener('hashchange', route);
  function endSession() {
    if (timerId) { clearInterval(timerId); timerId = null; }
    session = null;
  }

  /* ───────── 공통 조각 ───────── */
  function examSeg(cur, act) {
    return '<div class="seg" role="tablist">' + EXAM_IDS.map(function (ex) {
      return '<button type="button" data-act="' + act + '" data-ex="' + ex + '" class="' + (ex === cur ? 'on' : '') + '">' + esc(examName(ex)) + '</button>';
    }).join('') + '</div>';
  }
  function srcChips(ex, cur) {
    const list = sourcesOf(ex);
    if (list.length < 2) return '';
    const total = list.reduce(function (a, b) { return a + b.n; }, 0);
    const chip = function (key, label, n) {
      return '<button class="chip' + (cur === key ? ' on' : '') + '" data-act="pref-src" data-src="' + esc(key) + '">' + esc(label) + '<span class="n">' + n + '</span></button>';
    };
    const imps = list.filter(function (s) { return s.key.indexOf('imp:') === 0; });
    let h = '<div class="muted">출처</div><div class="chips">' + chip('all', '전체', total);
    list.forEach(function (s) { if (s.key.indexOf('imp:') !== 0) h += chip(s.key, srcLabel(s.key), s.n); });
    if (imps.length <= 6) {
      imps.forEach(function (s) { h += chip(s.key, srcLabel(s.key), s.n); });
      return h + '</div>';
    }
    // 가져온 회차가 많으면(기출 묶음) 연도별로 묶은 목록에서 고른다
    const impN = imps.reduce(function (a, b) { return a + b.n; }, 0);
    const isImp = cur === 'imp' || cur.indexOf('imp:') === 0 || cur.indexOf('yr:') === 0;
    h += '<button class="chip' + (isImp ? ' on' : '') + '" data-act="pref-src" data-src="imp">가져온 문제<span class="n">' + impN + '</span></button></div>';
    const years = {};
    imported.forEach(function (q) { if (q.exam === ex && q.year) years[q.year] = (years[q.year] || 0) + 1; });
    const ys = Object.keys(years).sort(function (a, b) { return b - a; });
    const byYear = {};
    imps.forEach(function (s) { const y = (srcLabel(s.key).match(/^(\d{4})/) || [])[1] || '기타'; (byYear[y] = byYear[y] || []).push(s); });
    let sel = '<select class="src-select" data-change="pref-src" aria-label="기출 회차"><option value="imp"' + (cur === 'imp' ? ' selected' : '') + '>가져온 문제 전체 (' + impN + ')</option>';
    Object.keys(byYear).sort(function (a, b) { return a === '기타' ? 1 : b === '기타' ? -1 : b - a; }).forEach(function (y) {
      sel += '<optgroup label="' + esc(y === '기타' ? '기타' : y + '년') + '">';
      if (years[y]) sel += '<option value="yr:' + esc(y) + '"' + (cur === 'yr:' + y ? ' selected' : '') + '>' + esc(y) + '년 전체 (' + years[y] + ')</option>';
      byYear[y].sort(function (a, b) { return srcLabel(a.key).localeCompare(srcLabel(b.key), 'ko', { numeric: true }); }).forEach(function (s) {
        sel += '<option value="' + esc(s.key) + '"' + (cur === s.key ? ' selected' : '') + '>' + esc(srcLabel(s.key)) + ' (' + s.n + ')</option>';
      });
      sel += '</optgroup>';
    });
    return h + (isImp ? sel + '</select>' : '');
  }
  function fixPrefSrc() {
    const p = store.pref;
    if (p.src === 'all') return;
    if (!pool(p.exam, 'all', p.src).length) p.src = 'all';
  }
  function currentWeek() {
    const t = today();
    const items = [];
    D.plan.forEach(function (ph) { ph.items.forEach(function (it) { items.push({ ph: ph, it: it }); }); });
    if (!items.length) return null;
    if (t < items[0].it.start) return items[0];
    for (let i = 0; i < items.length; i++) { if (items[i].it.start <= t && t <= items[i].it.end) return items[i]; }
    return null;
  }
  function checkRow(key, who, text) {
    if (!text) return '';
    const done = !!store.plan[key];
    return '<label class="check' + (done ? ' done' : '') + '"><input type="checkbox" data-act="plan-check" data-key="' + key + '"' + (done ? ' checked' : '') + '>' +
      '<span class="who">' + who + '</span><span class="txt">' + esc(text) + '</span></label>';
  }
  function weekCard(it, isNow, withTitle) {
    return '<section class="card' + (isNow ? ' now' : '') + '">' +
      '<div class="week-title"><h2>' + (withTitle ? '이번 주 계획 · ' : '') + esc(it.label) + '</h2>' +
      '<span class="muted">' + fmtDay(it.start) + ' ~ ' + fmtDay(it.end) + (isNow && !withTitle ? ' · <span class="now-badge">이번 주</span>' : '') + '</span></div>' +
      checkRow(it.key + '-elec', '전기', it.elec) +
      checkRow(it.key + '-energy', '에너지', it.energy) +
      checkRow(it.key + '-check', '점검', it.check) +
      '</section>';
  }
  function starBtn(q) {
    const on = !!store.marks[q.id];
    return '<button class="icon-btn star' + (on ? ' on' : '') + '" data-act="mark" data-id="' + esc(q.id) + '" aria-pressed="' + on + '" title="다시 볼 문제">' + (on ? '★' : '☆') + '</button>';
  }
  function metaLine(q, idxText) {
    return '<div class="quiz-head"><div class="row"><span class="pill">' + esc(examName(q.exam) + ' · ' + subjName(q.exam, q.subject)) + '</span>' +
      (q.src ? '<span class="src-tag">' + esc(q.src) + (q.no ? ' ' + q.no + '번' : '') + (q.osub ? ' · ' + esc(q.osub) : '') + '</span>' : (q.custom ? '<span class="src-tag">내 문제</span>' : '')) + '</div>' +
      '<div class="row">' + (idxText ? '<span class="muted">' + idxText + '</span>' : '') + starBtn(q) + '</div></div>';
  }
  // 보기 목록. reveal: 정답 표시 여부, actName: 누를 때 동작, extra: 추가 속성
  function optsHtml(it, reveal, actName, extra) {
    const q = it.q;
    const answered = it.pick !== null;
    return '<div class="opts">' + it.order.map(function (oi, k) {
      let cls = 'opt';
      if (reveal) { if (oi === q.a) cls += ' correct'; else if (answered && oi === it.pick) cls += ' wrong'; }
      else if (oi === it.pick) cls += ' sel';
      return '<button class="' + cls + '" data-act="' + actName + '" data-k="' + k + '"' + (extra || '') + (reveal ? ' disabled' : '') + '><span class="num">' + (k + 1) + '</span><span class="otxt">' + optHtml(q, oi) + '</span></button>';
    }).join('') + '</div>';
  }
  function explainHtml(it) {
    const q = it.q;
    const answered = it.pick !== null;
    let head;
    if (!answered) head = '<strong class="info-h">정답</strong>' + ansLabel(it) + optHtml(q, q.a);
    else head = it.pick === q.a ? '<strong>정답</strong>' : '<strong>오답</strong>' + '<span class="muted">정답: </span>' + ansLabel(it) + optHtml(q, q.a);
    const cls = !answered ? 'info' : (it.pick === q.a ? 'ok' : 'ng');
    const body = (q.e || q.ei || q.pg || q.old || q.note) ? expBody(q) : '<span class="muted">해설이 없습니다. 교재 해설을 보고 메모에 적어 두세요.</span>';
    return '<div class="explain ' + cls + '"><div class="exp-head">' + head + '</div><div class="exp-body">' + body + '</div></div>';
  }
  function memoHtml(it, idxAttr) {
    const q = it.q;
    const note = store.notes[q.id] || '';
    let h = '';
    if (note && !it.memoOpen) h += '<div class="memo"><span class="muted">내 메모</span><div>' + fmt(note) + '</div></div>';
    if (it.memoOpen) h += '<textarea class="memo-edit" data-input="memo" data-id="' + esc(q.id) + '" placeholder="외울 점이나 교재 해설을 적어 두세요.">' + esc(note) + '</textarea>';
    return h;
  }

  /* ───────── 홈 ───────── */
  R.home = function () {
    let h = vaultCard(false);
    const up = D.ddays.filter(function (d) { return daysUntil(d.date) >= 0; }).slice(0, 3);
    h += '<section class="card"><h2>다가오는 일정</h2>' + (up.length ? up.map(function (d) {
      const n = daysUntil(d.date);
      return '<div class="dday"><span>' + esc(d.label) + '<br><span class="muted">' + fmtDay(d.date) + '</span></span><b>' + (n === 0 ? 'D-DAY' : 'D-' + n) + '</b></div>';
    }).join('') : '<p class="empty">남은 일정이 없습니다.</p>') + '</section>';

    const reviewN = allQ().filter(function (q) { return needsReview(q.id); }).length;
    h += '<section class="card"><h2>틈새 5분</h2><p class="muted">틀린 문제·★ 문제와 안 푼 문제를 먼저 골라 5문제씩 냅니다.</p>' +
      '<div class="grid2"><button class="btn primary" data-act="quick" data-ex="elec">전기 5문제</button>' +
      '<button class="btn primary" data-act="quick" data-ex="energy">에너지 5문제</button></div>' +
      '<button class="btn block" data-act="wrong-all"' + (reviewN ? '' : ' disabled') + '>오답노트·★ 다시 풀기 (' + reviewN + ')</button>' +
      '<p class="muted" style="margin-top:10px">오늘 푼 문제 ' + (store.days[today()] || 0) + '개</p></section>';
    const kq = queueList(null);
    if (kq.length) {
      const top = kq.slice(0, 3).map(function (k) { return esc(cInfo(k).t); }).join(', ');
      h += '<section class="card"><h2>몰랐던 개념 <span class="muted">' + kq.length + '</span></h2><p class="muted">' + top + (kq.length > 3 ? ' 외' : '') + '</p>' +
        '<button class="btn primary block" data-act="home-learn">개념 토막으로 공부하기</button></section>';
    }
    if (books.length) {
      const b0 = curBook();
      const pos = (store.bookPos || {})[b0.id];
      h += '<section class="card"><h2>요약집</h2><div class="grid2"><button class="btn primary" data-act="bk-resume">' + (pos ? '이어 보기 · ' + pos + '쪽' : esc(b0.short) + ' 펴기') + '</button>' +
        '<button class="btn" data-act="bk-home-toc">목차·찾기</button></div></section>';
    }

    const w = currentWeek();
    if (w) h += weekCard(w.it, true, true);

    h += '<section class="card"><h2>과목별 진도</h2>' + EXAM_IDS.map(function (ex) {
      return '<h3>' + esc(examName(ex)) + '</h3>' + visSubs(ex).map(function (s) {
        const qs = pool(ex, s.id);
        let seen = 0, n = 0, c = 0;
        qs.forEach(function (q) { const x = st(q.id); if (x) { seen++; n += x.n; c += x.c; } });
        return '<div class="stat-row"><div class="between"><span>' + esc(s.name) + '</span><span class="muted">' + seen + '/' + qs.length + ' 풀이 · 정답률 ' + (n ? pct(c, n) + '%' : '-') + '</span></div>' +
          '<div class="bar"><div style="width:' + pct(seen, qs.length) + '%"></div></div></div>';
      }).join('');
    }).join('') + '</section>';
    view.innerHTML = h;
  };

  /* ───────── 문제풀이 ───────── */
  const MODES = [
    { id: 'random', name: '랜덤 10문제' },
    { id: 'unseen', name: '안 푼 문제' },
    { id: 'wrong', name: '오답노트·★' },
    { id: 'all', name: '전체' }
  ];
  function filtered(ex, sub, src, mode) {
    const qs = pool(ex, sub, src);
    if (mode === 'unseen') return qs.filter(function (q) { return unseen(q.id); });
    if (mode === 'wrong') return qs.filter(function (q) { return needsReview(q.id); });
    return qs;
  }
  function buildList(ex, sub, src, mode) {
    const qs = shuffle(filtered(ex, sub, src, mode));
    if (mode === 'random') return qs.slice(0, 10);
    if (mode === 'unseen') return qs.slice(0, 20);
    return qs;
  }
  function startQuiz(list, title) {
    if (!list.length) { toast('해당하는 문제가 없습니다.'); return; }
    endSession();
    const peek = store.pref.reveal === 'always';
    session = { tab: 'quiz', layout: 'one', title: title, items: list.map(function (q) { return makeItem(q, peek); }), i: 0, done: false };
    if (currentTab() !== 'quiz') location.hash = 'quiz'; else R.quiz();
  }
  function startList() {
    const p = store.pref;
    const list = filtered(p.exam, p.sub, p.src, p.mode === 'random' ? 'all' : p.mode);
    if (!list.length) { toast('해당하는 문제가 없습니다.'); return; }
    endSession();
    session = { tab: 'quiz', layout: 'list', items: list.map(function (q) { const it = makeItem(q, false); it.show = p.listShow; return it; }), page: 0, size: 20 };
    R.quiz();
    window.scrollTo(0, 0);
  }
  R.quiz = function () {
    if (session && session.tab === 'quiz') {
      if (session.layout === 'list') return listView();
      if (session.done) return quizResult();
      return quizItem();
    }
    fixPrefSrc();
    const p = store.pref;
    let h = '<section class="card"><h1>문제풀이</h1>' + examSeg(p.exam, 'pref-exam');
    h += srcChips(p.exam, p.src);
    const all = pool(p.exam, 'all', p.src);
    h += '<div class="muted">과목</div><div class="chips">' +
      '<button class="chip' + (p.sub === 'all' ? ' on' : '') + '" data-act="pref-sub" data-sub="all">전체<span class="n">' + all.length + '</span></button>' +
      visSubs(p.exam).map(function (s) {
        return '<button class="chip' + (p.sub === s.id ? ' on' : '') + (s.old ? ' old' : '') + '" data-act="pref-sub" data-sub="' + s.id + '">' + esc(s.name) + '<span class="n">' + pool(p.exam, s.id, p.src).length + '</span></button>';
      }).join('') + '</div>';
    const qs = pool(p.exam, p.sub, p.src);
    const cnt = {
      random: Math.min(10, qs.length),
      unseen: Math.min(20, qs.filter(function (q) { return unseen(q.id); }).length),
      wrong: qs.filter(function (q) { return needsReview(q.id); }).length,
      all: qs.length
    };
    h += '<div class="muted">방식</div><div class="chips">' + MODES.map(function (m) {
      return '<button class="chip' + (p.mode === m.id ? ' on' : '') + '" data-act="pref-mode" data-mode="' + m.id + '">' + m.name + '<span class="n">' + cnt[m.id] + '</span></button>';
    }).join('') + '</div>';
    h += '<label class="switch"><input type="checkbox" data-act="pref-reveal"' + (p.reveal === 'always' ? ' checked' : '') + '><span>정답·해설을 처음부터 펼쳐 두기</span></label>';
    h += '<button class="btn primary block" data-act="start-quiz"' + (cnt[p.mode] ? '' : ' disabled') + '>' + cnt[p.mode] + '문제 풀기</button>';
    const listN = filtered(p.exam, p.sub, p.src, p.mode === 'random' ? 'all' : p.mode).length;
    h += '<button class="btn block" data-act="start-list"' + (listN ? '' : ' disabled') + '>목록으로 보기 (' + listN + '문제, 정답·해설 함께)</button>';
    h += '<p class="muted" style="margin-top:10px">풀다가 언제든 "정답·해설 보기"로 확인하고 "숨기기"로 가릴 수 있습니다. 해설을 먼저 본 문제는 채점하지 않습니다. 틀린 문제와 ★ 표시한 문제는 오답노트에 모입니다. PC에서는 숫자키 1~4, Enter로 넘어갑니다.</p>';
    if (D.exams[p.exam].note) h += '<p class="muted">' + esc(D.exams[p.exam].note) + '</p>';
    h += '</section>';
    view.innerHTML = h;
  };
  function quizItem() {
    const it = session.items[session.i];
    const answered = it.pick !== null;
    const reveal = answered || it.peek;
    const showExp = answered ? !it.hideExp : it.peek;
    let h = '<section class="card">';
    h += metaLine(it.q, (session.i + 1) + ' / ' + session.items.length);
    h += '<div class="progress"><div style="width:' + pct(session.i + (answered ? 1 : 0), session.items.length) + '%"></div></div>';
    h += qHtml(it.q);
    h += optsHtml(it, reveal, 'pick');
    if (showExp) h += explainHtml(it);
    h += memoHtml(it);
    h += '<div class="tool-row">';
    if (!answered && !it.peek) h += '<button class="btn" data-act="peek">정답·해설 보기</button>';
    else if (!answered && it.peek) h += '<button class="btn" data-act="unpeek">숨기고 풀기</button>';
    else h += '<button class="btn" data-act="toggle-exp">' + (it.hideExp ? '해설 보기' : '해설 숨기기') + '</button>';
    h += '<button class="btn" data-act="memo-toggle">' + (it.memoOpen ? '메모 닫기' : '메모') + '</button></div>';
    if (reveal) h += '<button class="btn primary block" data-act="next">' + (session.i + 1 < session.items.length ? '다음 문제' : '결과 보기') + '</button>';
    else h += '<button class="btn ghost block" data-act="skip">건너뛰기</button>';
    h += '<button class="btn ghost block" data-act="quit">그만하기</button></section>';
    view.innerHTML = h;
  }
  function quizResult() {
    const items = session.items.filter(function (it) { return it.pick !== null; });
    const ok = items.filter(function (it) { return it.pick === it.q.a; }).length;
    const wrong = items.filter(function (it) { return it.pick !== it.q.a; });
    const peeked = session.items.filter(function (it) { return it.pick === null; }).length;
    let h = '<section class="card"><h1>결과</h1><div class="big-num">' + ok + ' / ' + items.length + '</div><p class="muted">정답률 ' + pct(ok, items.length) + '%' + (peeked ? ' · 채점 안 한 문제(해설 먼저 봄·건너뜀) ' + peeked : '') + '</p>';
    h += '<div class="grid2" style="margin-top:12px">' +
      '<button class="btn primary" data-act="retry-wrong"' + (wrong.length ? '' : ' disabled') + '>틀린 문제 다시 (' + wrong.length + ')</button>' +
      '<button class="btn" data-act="quit">처음으로</button></div></section>';
    if (wrong.length) h += '<section class="card"><h2>틀린 문제</h2>' + wrong.map(reviewHtml).join('') + '</section>';
    view.innerHTML = h;
  }
  function reviewHtml(it) {
    const q = it.q;
    return '<div class="review"><span class="muted">' + esc(subjName(q.exam, q.subject)) + (q.src ? ' · ' + esc(q.src) : '') + '</span>' + qHtml(q) +
      '<div class="ans"><span class="pass">정답</span> ' + ansLabel(it) + optHtml(q, q.a) + (it.pick !== null && it.pick !== q.a ? '<br><span class="fail">내 답</span> ' + pickLabel(it) + optHtml(q, it.pick) : (it.pick === null ? '<br><span class="fail">미응답</span>' : '')) + '</div>' +
      '<div class="explain ng"><div class="exp-body">' + ((q.e || q.ei || q.pg || q.note) ? expBody(q) : '<span class="muted">해설 없음</span>') + '</div></div></div>';
  }

  /* 목록 보기: 기출 책처럼 문제·정답·해설을 넘겨 보며 가렸다 펼쳤다 한다 */
  function listView() {
    const s = session;
    const n = s.items.length;
    const pages = Math.ceil(n / s.size);
    if (s.page >= pages) s.page = pages - 1;
    const from = s.page * s.size, to = Math.min(n, from + s.size);
    let h = '<section class="card sticky-tools"><div class="between"><h1 style="margin:0">목록 보기</h1><button class="btn ghost" data-act="quit">닫기</button></div>' +
      '<p class="muted">' + (from + 1) + '–' + to + ' / ' + n + '문제 · 보기를 누르면 바로 채점합니다.</p>' +
      '<div class="grid2"><button class="btn" data-act="list-all" data-show="1">정답 모두 보기</button><button class="btn" data-act="list-all" data-show="0">모두 숨기기</button></div></section>';
    for (let i = from; i < to; i++) {
      const it = s.items[i];
      const answered = it.pick !== null;
      const reveal = it.show || answered;
      h += '<section class="card list-item" id="li-' + i + '">';
      h += metaLine(it.q, (i + 1) + '번');
      h += qHtml(it.q);
      h += optsHtml(it, reveal, 'lpick', ' data-i="' + i + '"');
      if (it.show) h += explainHtml(it);
      h += memoHtml(it);
      h += '<div class="tool-row"><button class="btn" data-act="list-toggle" data-i="' + i + '">' + (it.show ? '숨기기' : '정답·해설 보기') + '</button>' +
        '<button class="btn" data-act="memo-toggle" data-i="' + i + '">' + (it.memoOpen ? '메모 닫기' : '메모') + '</button></div>';
      h += '</section>';
    }
    if (pages > 1) {
      h += '<div class="nav-row"><button class="btn" data-act="list-page" data-d="-1"' + (s.page === 0 ? ' disabled' : '') + '>이전 ' + s.size + '</button>' +
        '<span class="muted page-no">' + (s.page + 1) + ' / ' + pages + '</span>' +
        '<button class="btn" data-act="list-page" data-d="1"' + (s.page + 1 >= pages ? ' disabled' : '') + '>다음 ' + s.size + '</button></div>';
    }
    view.innerHTML = h;
  }

  /* ───────── 모의고사 ───────── */
  const SEC_PER_Q = 90; // 실제 시험과 같은 문항당 1분 30초
  function mockPer(src) {
    const p = store.pref.mockPer;
    if (p === 10 || p === 20) return p;
    return src && (src === 'imp' || src.indexOf('imp:') === 0 || src.indexOf('yr:') === 0) ? 20 : 10; // 고르지 않았으면: 가져온 기출 20, 그 밖 10
  }
  function mockPlan(ex, src) {
    const per = mockPer(src);
    return subjects(ex).filter(function (s) { return !s.old; }).map(function (s) { return { s: s, n: Math.min(per, pool(ex, s.id, src).length) }; });
  }
  R.mock = function () {
    if (session && session.tab === 'mock') { if (session.done) return mockResult(); return mockItem(); }
    fixPrefSrc();
    const ex = store.pref.exam, src = store.pref.src;
    const plan = mockPlan(ex, src);
    const total = plan.reduce(function (a, b) { return a + b.n; }, 0);
    const per = mockPer(src);
    let h = '<section class="card"><h1>CBT 모의고사</h1>' + examSeg(ex, 'pref-exam') + srcChips(ex, src);
    h += '<div class="seg"><button type="button" data-act="mock-per" data-n="10" class="' + (per === 10 ? 'on' : '') + '">과목당 10문항</button>' +
      '<button type="button" data-act="mock-per" data-n="20" class="' + (per === 20 ? 'on' : '') + '">과목당 20문항(실전)</button></div>';
    h += '<table class="tbl"><thead><tr><th>과목</th><th class="num">문항</th></tr></thead><tbody>' + plan.map(function (p) {
      return '<tr><td>' + esc(p.s.name) + '</td><td class="num">' + p.n + '</td></tr>';
    }).join('') + '<tr><th>합계 · 제한시간</th><th class="num">' + total + '문항 · ' + Math.round(total * SEC_PER_Q / 60) + '분</th></tr></tbody></table>';
    h += '<p class="muted" style="margin-top:10px">과목마다 40점 이상, 전체 평균 60점 이상이면 합격으로 판정합니다. 과목당 20문항은 실제 시험과 같은 분량이고(문제가 모자란 과목은 있는 만큼), 짧게 볼 때는 10문항을 고르세요. 답은 제출한 뒤에 보여 주고, 다른 메뉴로 나가면 모의고사가 끝납니다.</p>';
    h += '<button class="btn primary block" data-act="start-mock"' + (total ? '' : ' disabled') + '>시작</button></section>';
    const hist = store.mocks.filter(function (m) { return m.ex === ex; }).slice(-5).reverse();
    if (hist.length) {
      h += '<section class="card"><h2>최근 기록</h2><table class="tbl"><tbody>' + hist.map(function (m) {
        return '<tr><td>' + esc(m.date) + (m.src && m.src !== 'all' ? '<br><span class="muted">' + esc(srcLabel(m.src)) + '</span>' : '') + '</td><td class="num">평균 ' + m.avg + '점</td><td class="num ' + (m.pass ? 'pass' : 'fail') + '">' + (m.pass ? '합격' : '불합격') + '</td></tr>';
      }).join('') + '</tbody></table></section>';
    }
    view.innerHTML = h;
  };
  function startMock() {
    const ex = store.pref.exam, src = store.pref.src;
    const items = [];
    mockPlan(ex, src).forEach(function (p) {
      const pick = shuffle(pool(ex, p.s.id, src)).slice(0, p.n);
      // 한 회차를 통째로 풀면 원래 문항 번호 순서대로 낸다
      if (src.indexOf('imp:') === 0 && pick.every(function (q) { return q.no; })) pick.sort(function (a, b) { return a.no - b.no; });
      pick.forEach(function (q) { items.push(makeItem(q, false)); });
    });
    if (!items.length) return;
    endSession();
    session = { tab: 'mock', ex: ex, src: src, items: items, i: 0, done: false, endsAt: Date.now() + items.length * SEC_PER_Q * 1000 };
    timerId = setInterval(tickMock, 1000);
    R.mock();
  }
  function remainText() {
    const left = Math.max(0, Math.round((session.endsAt - Date.now()) / 1000));
    return { left: left, text: Math.floor(left / 60) + ':' + pad(left % 60) };
  }
  function tickMock() {
    if (!session || session.tab !== 'mock' || session.done) return;
    const r = remainText();
    const el = document.getElementById('timer');
    if (el) { el.textContent = r.text; el.classList.toggle('low', r.left <= 300); }
    if (r.left <= 0) { toast('시간이 끝나 자동 제출했습니다.'); submitMock(); }
  }
  function mockItem() {
    const it = session.items[session.i];
    const q = it.q;
    const answered = session.items.filter(function (x) { return x.pick !== null; }).length;
    const r = remainText();
    let h = '<section class="card">';
    h += '<div class="between"><span class="pill">' + esc(subjName(q.exam, q.subject)) + '</span><span id="timer" class="timer' + (r.left <= 300 ? ' low' : '') + '">' + r.text + '</span></div>';
    h += '<p class="muted">' + (session.i + 1) + ' / ' + session.items.length + ' · 답한 문항 ' + answered + '</p>';
    h += qHtml(q);
    h += optsHtml(it, false, 'pick');
    h += '<div class="nav-row"><button class="btn" data-act="mprev"' + (session.i === 0 ? ' disabled' : '') + '>이전</button>' +
      (session.i + 1 < session.items.length ? '<button class="btn primary" data-act="mnext">다음</button>' : '<button class="btn primary" data-act="msubmit">제출</button>') + '</div>';
    h += '<details><summary>문항 이동 · 제출</summary><div class="qnav">' + session.items.map(function (x, k) {
      return '<button data-act="mjump" data-k="' + k + '" class="' + (x.pick !== null ? 'done' : '') + (k === session.i ? ' cur' : '') + '">' + (k + 1) + '</button>';
    }).join('') + '</div><button class="btn block" data-act="msubmit">지금 제출 (미응답 ' + (session.items.length - answered) + ')</button></details>';
    h += '</section>';
    view.innerHTML = h;
  }
  function submitMock() {
    if (!session || session.done) return;
    if (timerId) { clearInterval(timerId); timerId = null; }
    session.done = true;
    const bySub = {};
    session.items.forEach(function (it) {
      const k = it.q.subject;
      bySub[k] = bySub[k] || { c: 0, t: 0 };
      bySub[k].t += 1;
      if (it.pick !== null) record(it.q, it.pick === it.q.a);
      if (it.pick === it.q.a) bySub[k].c += 1; else queueConcept(it.q, 'wrong');
    });
    const rows = subjects(session.ex).filter(function (s) { return bySub[s.id]; }).map(function (s) {
      return { id: s.id, name: s.name, c: bySub[s.id].c, t: bySub[s.id].t, score: pct(bySub[s.id].c, bySub[s.id].t) };
    });
    const avg = rows.length ? Math.round(rows.reduce(function (a, r) { return a + r.score; }, 0) / rows.length) : 0;
    const pass = rows.length > 0 && avg >= 60 && rows.every(function (r) { return r.score >= 40; });
    session.result = { rows: rows, avg: avg, pass: pass };
    store.mocks.push({ ex: session.ex, src: session.src, date: today(), avg: avg, pass: pass, subj: rows.map(function (r) { return { id: r.id, score: r.score }; }) });
    if (store.mocks.length > 50) store.mocks = store.mocks.slice(-50);
    save();
    if (currentTab() === 'mock') R.mock();
  }
  function mockResult() {
    const r = session.result;
    let h = '<section class="card"><h1>모의고사 결과</h1><div class="result-big ' + (r.pass ? 'pass' : 'fail') + '">' + (r.pass ? '합격' : '불합격') + '</div><p class="muted">평균 ' + r.avg + '점 · 과목당 40점 미만은 과락</p>';
    h += '<table class="tbl" style="margin-top:8px"><thead><tr><th>과목</th><th class="num">정답</th><th class="num">점수</th></tr></thead><tbody>' + r.rows.map(function (x) {
      return '<tr><td>' + esc(x.name) + '</td><td class="num">' + x.c + '/' + x.t + '</td><td class="num' + (x.score < 40 ? ' tag-ng' : '') + '">' + x.score + (x.score < 40 ? ' 과락' : '') + '</td></tr>';
    }).join('') + '</tbody></table>';
    h += '<div class="grid2" style="margin-top:12px"><button class="btn primary" data-act="retry-wrong">틀린 문제 다시</button><button class="btn" data-act="quit">처음으로</button></div></section>';
    const wrong = session.items.filter(function (it) { return it.pick !== it.q.a; });
    if (wrong.length) h += '<section class="card"><h2>틀린 문제 · 미응답 (' + wrong.length + ')</h2>' + wrong.map(reviewHtml).join('') + '</section>';
    view.innerHTML = h;
  }

  /* ───────── 암기 카드 ───────── */
  function buildCards() {
    const p = store.pref;
    let list = D.cards.filter(function (c) { return c.exam === p.exam && (p.cardSub === undefined || p.cardSub === 'all' || c.subject === p.cardSub); });
    if (p.cardUnknown) list = list.filter(function (c) { return store.cards[c.id] !== 'known'; });
    cardState = { key: p.exam + '|' + (p.cardSub || 'all') + '|' + (p.cardUnknown ? 1 : 0), list: list, i: 0, flipped: false };
  }
  /* ===== 요약집(책) 보기 =====
     가져온 책은 IndexedDB에 둔다. 'books' = 책 목록(목차·찾기용 글), 'bimg:<책>:<쪽>' = 그 쪽의 단 그림들. */
  let books = [];
  const bk = { mode: 'toc', n: null, q: '', anchor: null, open: {} };
  function idbPutMany(entries, dels) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        const tx = db.transaction('kv', 'readwrite');
        const os = tx.objectStore('kv');
        (entries || []).forEach(function (e) { os.put(e[1], e[0]); });
        (dels || []).forEach(function (k) { os.delete(k); });
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
        tx.onabort = function () { rej(tx.error || new Error('abort')); };
      });
    });
  }
  function loadBooks() {
    if (!idbOk) return Promise.resolve();
    return idbGet('books').then(function (b) { books = Array.isArray(b) ? b : []; }, function () { books = []; });
  }
  function bookMeta(id) { return books.filter(function (b) { return b.id === id; })[0] || null; }
  function curBook() {
    const p = store.pref;
    let b = bookMeta(p.bookId);
    if (!b && books.length) { b = books[0]; p.bookId = b.id; }
    return b;
  }
  function bookPages(b) { return b.pages.map(function (pg) { return pg.n; }); }
  function importBook(data, origin) {
    if (!idbOk) return Promise.resolve({ msg: '<span class="fail">' + origin + ': 이 브라우저는 요약집 저장(IndexedDB)을 지원하지 않습니다.</span>' });
    if (typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{3,40}$/.test(data.id) || !Array.isArray(data.pages)) {
      return Promise.resolve({ msg: '<span class="fail">' + origin + ': 요약집 형식이 올바르지 않습니다.</span>' });
    }
    const str = function (v, n) { return typeof v === 'string' ? v.slice(0, n) : ''; };
    let b = bookMeta(data.id);
    if (!b) {
      b = { id: data.id, pages: [] };
      books.push(b);
    }
    b.title = str(data.title, 80) || b.title || '요약집';
    b.short = str(data.short, 20) || b.short || '요약집';
    b.exam = D.exams[data.exam] ? data.exam : (b.exam || 'elec');
    b.mark = str(data.mark, 120) || b.mark || '';
    b.notice = str(data.notice, 120) || b.notice || '';
    b.pageCount = +data.pageCount > 0 ? +data.pageCount : (b.pageCount || 0);
    const puts = [];
    let n = 0, bad = 0;
    const byN = {};
    b.pages.forEach(function (pg) { byN[pg.n] = pg; });
    data.pages.forEach(function (pg) {
      const num = +pg.n;
      const cols = Array.isArray(pg.cols) ? pg.cols.slice(0, 3).map(function (u) { return okImg(u) ? u : null; }) : [];
      if (!(num > 0 && num < 5000) || !cols.some(Boolean)) { bad++; return; }
      const hs = (Array.isArray(pg.h) ? pg.h : []).slice(0, 40).filter(function (h) { return h && typeof h.t === 'string'; }).map(function (h) {
        const o = { c: Math.max(0, Math.min(2, +h.c || 0)), y: Math.max(0, Math.min(1, +h.y || 0)), l: h.l === 1 ? 1 : 2, t: h.t.slice(0, 80) };
        if (h.hot === 1 || h.hot === 2) o.hot = h.hot;
        return o;
      });
      byN[num] = { n: num, subj: typeof pg.subj === 'string' ? pg.subj : '', h: hs, text: str(pg.text, 8000), cols: cols.length };
      puts.push(['bimg:' + b.id + ':' + num, cols]);
      n++;
    });
    b.pages = Object.keys(byN).map(function (k) { return byN[k]; }).sort(function (x, y) { return x.n - y.n; });
    if (!n) return Promise.resolve({ msg: '<span class="fail">' + origin + ': 가져올 쪽이 없습니다.</span>' });
    puts.push(['books', books]);
    kReset();
    return idbPutMany(puts).then(function () {
      bk.search = null;
      return { msg: '<strong>' + origin + '</strong>에서 요약집 “' + esc(b.short) + '” ' + n + '쪽을 가져왔습니다 (지금 ' + b.pages.length + '쪽' + (b.pageCount ? ' / 원본 ' + b.pageCount + '쪽' : '') + ').' + (bad ? '<br>그림이 없는 쪽 ' + bad + '개는 건너뛰었습니다.' : '') + '<br><span class="muted">암기 → 요약집에서 봅니다.</span>', added: 0, booked: n };
    }, function () {
      return loadBooks().then(function () { return { msg: '<strong class="fail">' + origin + ': 저장 공간이 부족해 요약집을 가져오지 못했습니다.</strong>' }; });
    });
  }
  function deleteBook(id) {
    const b = bookMeta(id);
    if (!b) return Promise.resolve();
    const dels = b.pages.map(function (pg) { return 'bimg:' + id + ':' + pg.n; });
    books = books.filter(function (x) { return x.id !== id; });
    kReset();
    delete (store.bookPos || {})[id];
    delete (store.bookMarks || {})[id];
    save();
    return idbPutMany([['books', books]], dels);
  }
  // 그 쪽(n)·단(c)·높이(y) 바로 앞의 장·절 제목
  function whereOf(b, n, c, y) {
    let ch = null, sec = null;
    for (let i = 0; i < b.pages.length && b.pages[i].n <= n; i++) {
      const pg = b.pages[i];
      pg.h.forEach(function (h) {
        if (pg.n === n && (h.c > c || (h.c === c && h.y > y + 0.0001))) return;
        if (h.l === 1) { ch = h; sec = null; } else sec = h;
      });
    }
    return { ch: ch, sec: sec };
  }
  function hotBadge(h) { return h.hot === 2 ? '<span class="bk-hot hot2">최빈출</span>' : h.hot === 1 ? '<span class="bk-hot">빈출</span>' : ''; }
  function openBtn(n, c, y, inner, cls) {
    return '<button type="button" class="bk-row' + (cls ? ' ' + cls : '') + '" data-act="bk-open" data-n="' + n + '" data-c="' + (c || 0) + '" data-y="' + (y || 0) + '">' + inner + '</button>';
  }
  function bookTocHtml(b) {
    const p = store.pref;
    const sub = p.bookSub || 'all';
    const pos = (store.bookPos || {})[b.id];
    const marks = ((store.bookMarks || {})[b.id] || []).slice().sort(function (x, y) { return x - y; });
    let h = '';
    if (books.length > 1) {
      h += '<div class="chips">' + books.map(function (x) {
        return '<button class="chip' + (x.id === b.id ? ' on' : '') + '" data-act="bk-book" data-id="' + esc(x.id) + '">' + esc(x.short) + '<span class="n">' + x.pages.length + '쪽</span></button>';
      }).join('') + '</div>';
    }
    h += '<p class="muted bk-title">' + esc(b.title) + (b.pageCount && b.pages.length < b.pageCount - 8 ? ' · ' + b.pages.length + '쪽만 들어 있음' : '') + '</p>';
    h += '<div class="bk-search"><input type="search" id="bk-q" enterkeyhint="search" placeholder="찾을 낱말 (예: 정전 응력, 루스, 지지선)" value="' + esc(bk.q || '') + '"><button class="btn" data-act="bk-search">찾기</button></div>';
    if (pos) h += '<button class="btn primary block" data-act="bk-open" data-n="' + pos + '">이어 보기 · ' + pos + '쪽</button>';
    if (marks.length) h += '<div class="muted" style="margin-top:10px">★ 표시한 쪽</div><div class="chips">' + marks.map(function (n) { return '<button class="chip" data-act="bk-open" data-n="' + n + '">' + n + '쪽</button>'; }).join('') + '</div>';
    const subs = subjects(b.exam).filter(function (s) { return b.pages.some(function (pg) { return pg.subj === s.id; }); });
    h += '<div class="chips"><button class="chip' + (sub === 'all' ? ' on' : '') + '" data-act="bk-sub" data-sub="all">전체</button>' +
      subs.map(function (s) { return '<button class="chip' + (sub === s.id ? ' on' : '') + '" data-act="bk-sub" data-sub="' + s.id + '">' + esc(s.name) + '</button>'; }).join('') +
      '<button class="chip' + (p.bookHot ? ' on' : '') + '" data-act="bk-hot">빈출 절만</button></div></section>';
    // 목차
    const pages = b.pages.filter(function (pg) { return sub === 'all' || pg.subj === sub; });
    if (!pages.length) return h + '<section class="card"><p class="empty">이 과목 쪽이 없습니다.</p></section>';
    let out = '';
    let curSubj = null, chOpen = false;
    const closeCh = function () { if (chOpen) { out += '</div></details>'; chOpen = false; } };
    if (p.bookHot) {
      let rows = '';
      pages.forEach(function (pg) {
        if (pg.subj !== curSubj) { curSubj = pg.subj; rows += '<h2 class="bk-subj">' + esc(subjName(b.exam, pg.subj) || '') + '</h2>'; }
        pg.h.forEach(function (x) { if (x.l === 2 && x.hot) rows += openBtn(pg.n, x.c, x.y, '<span class="bk-t">' + esc(x.t) + hotBadge(x) + '</span><span class="bk-pg">' + pg.n + '</span>', 'bk-sec'); });
      });
      return h + '<section class="card bk-toc">' + (rows || '<p class="empty">빈출 표시가 없습니다.</p>') + '</section>';
    }
    let lead = true;
    pages.forEach(function (pg) {
      if (pg.subj !== curSubj) { closeCh(); curSubj = pg.subj; lead = true; out += '<h2 class="bk-subj">' + esc(subjName(b.exam, pg.subj) || '') + '</h2>'; }
      pg.h.forEach(function (x) {
        if (x.l === 1) {
          closeCh();
          const key = b.id + ':' + pg.n + ':' + x.c + ':' + x.y;
          const secN = 0;
          out += '<details class="bk-ch"' + (bk.open[key] ? ' open' : '') + ' data-key="' + esc(key) + '"><summary><span class="bk-t">' + esc(x.t) + '</span><span class="bk-pg">' + pg.n + '</span></summary><div class="bk-secs">' +
            openBtn(pg.n, x.c, x.y, '<span class="bk-t">이 장 처음부터 보기</span><span class="bk-pg">' + pg.n + '</span>', 'bk-sec bk-first');
          chOpen = true; lead = false;
        } else {
          if (!chOpen) { out += '<details class="bk-ch" open><summary><span class="bk-t">(앞쪽에서 이어짐)</span></summary><div class="bk-secs">'; chOpen = true; }
          out += openBtn(pg.n, x.c, x.y, '<span class="bk-t">' + esc(x.t) + hotBadge(x) + '</span><span class="bk-pg">' + pg.n + '</span>', 'bk-sec');
        }
      });
    });
    closeCh();
    return h + '<section class="card bk-toc">' + out + '</section>';
  }
  function bookSearch(b, q) {
    const chars = q.replace(/\s+/g, '').split('');
    if (!chars.length) return [];
    const re = new RegExp(chars.map(function (ch) { return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*'), 'i');
    const res = [];
    b.pages.forEach(function (pg) {
      pg.h.forEach(function (h) { if (re.test(h.t)) res.push({ kind: 'h', pg: pg, h: h }); });
    });
    b.pages.forEach(function (pg) {
      const m = re.exec(pg.text || '');
      if (!m) return;
      const s = Math.max(0, m.index - 28), e = Math.min(pg.text.length, m.index + m[0].length + 40);
      res.push({ kind: 't', pg: pg, snip: (s > 0 ? '…' : '') + esc(pg.text.slice(s, m.index)) + '<mark>' + esc(m[0]) + '</mark>' + esc(pg.text.slice(m.index + m[0].length, e)) + (e < pg.text.length ? '…' : '') });
    });
    return res;
  }
  function bookSearchHtml(b) {
    const res = bookSearch(b, bk.q);
    let h = '<section class="card"><div class="bk-bar"><button class="btn ghost" data-act="bk-toc">← 목차</button><span class="bk-pn">“' + esc(bk.q) + '” ' + res.length + '곳</span></div>' +
      '<div class="bk-search"><input type="search" id="bk-q" enterkeyhint="search" value="' + esc(bk.q) + '"><button class="btn" data-act="bk-search">찾기</button></div></section>';
    if (!res.length) return h + '<section class="card"><p class="empty">찾은 곳이 없습니다. 낱말을 짧게 바꿔 보세요(수식 기호는 찾기 어렵습니다).</p></section>';
    h += '<section class="card bk-toc">';
    res.slice(0, 80).forEach(function (r) {
      const sn = esc(subjName(b.exam, r.pg.subj) || '');
      if (r.kind === 'h') h += openBtn(r.pg.n, r.h.c, r.h.y, '<span class="bk-t"><b>' + esc(r.h.t) + '</b>' + hotBadge(r.h) + '<br><span class="muted">' + sn + (r.h.l === 1 ? ' · 장 제목' : ' · 절 제목') + '</span></span><span class="bk-pg">' + r.pg.n + '</span>', 'bk-sec');
      else {
        const w = whereOf(b, r.pg.n, 1, 1);
        h += openBtn(r.pg.n, 0, 0, '<span class="bk-t"><span class="muted">' + sn + (w.ch ? ' · ' + esc(w.ch.t) : '') + '</span><br>' + r.snip + '</span><span class="bk-pg">' + r.pg.n + '</span>', 'bk-sec');
      }
    });
    return h + (res.length > 80 ? '<p class="muted">앞 80곳만 보입니다.</p>' : '') + '</section>';
  }
  function bookPageHtml(b) {
    const ns = bookPages(b);
    let i = ns.indexOf(bk.n);
    if (i < 0) { i = 0; bk.n = ns[0]; }
    const pg = b.pages[i];
    const marked = ((store.bookMarks || {})[b.id] || []).indexOf(pg.n) >= 0;
    const w = whereOf(b, pg.n, 0, 0);
    const chs = pg.h.filter(function (x) { return x.l === 1; });
    const topCh = chs.length && chs[0].c === 0 && chs[0].y < 0.08 ? chs[0] : w.ch;
    const lastCh = chs.length ? chs[chs.length - 1] : null;
    const label = esc(subjName(b.exam, pg.subj) || '') + ' · ' + esc(topCh ? topCh.t : (lastCh ? lastCh.t : '')) + (lastCh && topCh && lastCh !== topCh ? ' → ' + esc(lastCh.t) : '');
    const bar = function (top) {
      return '<div class="bk-bar">' + (top ? '<button class="btn ghost" data-act="bk-toc">목차</button>' : '<span></span>') +
        '<button class="btn ghost" data-act="bk-go" data-d="-1"' + (i === 0 ? ' disabled' : '') + ' aria-label="이전 쪽">◀</button>' +
        '<span class="bk-pn">' + pg.n + '쪽 <span class="muted">(' + (i + 1) + '/' + ns.length + ')</span></span>' +
        '<button class="btn ghost" data-act="bk-go" data-d="1"' + (i === ns.length - 1 ? ' disabled' : '') + ' aria-label="다음 쪽">▶</button>' +
        (top ? '<button class="btn ghost star' + (marked ? ' on' : '') + '" data-act="bk-mark" aria-label="이 쪽 ★">' + (marked ? '★' : '☆') + '</button>' : '<span></span>') + '</div>';
    };
    let h = '<section class="card bk-head">' + bar(true) + '<div class="muted bk-where">' + label + '</div></section>';
    h += '<div class="bk-cols" id="bk-cols" data-n="' + pg.n + '">';
    for (let c = 0; c < (pg.cols || 2); c++) h += '<div class="bk-col loading" data-act="bk-zoom" data-c="' + c + '"></div>';
    h += '</div><section class="card bk-foot">' + bar(false) +
      '<p class="muted bk-mark-txt">원문 ' + pg.n + '쪽 · ' + esc(b.notice || '') + (b.mark ? '<br>' + esc(b.mark) : '') + '</p>' +
      '<p class="muted">그림을 누르면 크게 보고(가로로 밀기), 다시 누르면 돌아옵니다. 화면을 옆으로 밀어도 쪽이 넘어갑니다.</p></section>';
    return h;
  }
  function fillBookPage(b, n, anchor) {
    idbGet('bimg:' + b.id + ':' + n).then(function (cols) {
      const box = document.getElementById('bk-cols');
      if (!box || +box.getAttribute('data-n') !== n) return;
      const divs = box.querySelectorAll('.bk-col');
      let waiting = 0;
      const done = function () {
        if (--waiting > 0 || !anchor) return;
        const d = divs[anchor.c] || divs[0];
        const img = d && d.querySelector('img');
        if (!img) return;
        const y = d.getBoundingClientRect().top + window.scrollY + img.offsetHeight * anchor.y - 150;
        window.scrollTo(0, Math.max(0, y));
      };
      Array.prototype.forEach.call(divs, function (d, c) {
        d.classList.remove('loading');
        const u = cols && cols[c];
        if (!okImg(u)) { d.style.display = 'none'; return; }
        waiting++;
        const img = new Image();
        img.alt = n + '쪽 ' + (c + 1) + '단';
        img.onload = img.onerror = done;
        img.src = u;
        d.appendChild(img);
      });
      if (!waiting) done();
    }, function () { toast('그림을 불러오지 못했습니다.'); });
  }
  function bookView(head) {
    const b = curBook();
    if (!b) {
      view.innerHTML = head + '<p class="empty">아직 가져온 요약집이 없습니다.</p>' +
        '<p class="muted">설정 → 문제 묶음 가져오기 → <b>파일에서 가져오기</b>에서 요약집 파일(요약집_*.json)을 고르세요. 여러 파일을 한꺼번에 골라도 됩니다.</p>' +
        '<a class="btn block" href="#settings">설정으로 가기</a></section>';
      return;
    }
    if (bk.mode === 'page') {
      view.innerHTML = bookPageHtml(b);
      const a = bk.anchor; bk.anchor = null;
      if (!a) window.scrollTo(0, 0);
      fillBookPage(b, bk.n, a);
      store.bookPos = store.bookPos || {};
      if (store.bookPos[b.id] !== bk.n) { store.bookPos[b.id] = bk.n; save(); }
      return;
    }
    if (bk.mode === 'search' && bk.q) { view.innerHTML = head + '</section>' + bookSearchHtml(b); return; }
    bk.mode = 'toc';
    view.innerHTML = head + bookTocHtml(b);
    if (bk.tocY) { window.scrollTo(0, bk.tocY); bk.tocY = 0; }
  }
  function bookGo(d) {
    const b = curBook(); if (!b) return;
    const ns = bookPages(b);
    const i = ns.indexOf(bk.n) + d;
    if (i < 0 || i >= ns.length) return;
    bk.n = ns[i]; bk.anchor = null; R.cards();
  }
  const BK_ACT = {
    'bk-open': function (el) {
      if (bk.mode === 'toc') bk.tocY = window.scrollY;
      bk.mode = 'page';
      bk.n = +el.getAttribute('data-n');
      const c = +el.getAttribute('data-c') || 0, y = +el.getAttribute('data-y') || 0;
      bk.anchor = (c || y) ? { c: c, y: y } : null;
      R.cards();
    },
    'vault-open': function () { const el = document.getElementById('vault-pw'); openVault(el ? el.value : ''); },
    'bk-toc': function () { bk.mode = 'toc'; R.cards(); },
    'bk-home-toc': function () { store.pref.cardView = 'book'; bk.mode = 'toc'; save(); if (currentTab() === 'cards') R.cards(); else location.hash = 'cards'; },
    'bk-go': function (el) { bookGo(+el.getAttribute('data-d')); },
    'bk-mark': function (el) {
      const b = curBook(); if (!b) return;
      store.bookMarks = store.bookMarks || {};
      const m = store.bookMarks[b.id] || (store.bookMarks[b.id] = []);
      const k = m.indexOf(bk.n);
      if (k >= 0) m.splice(k, 1); else m.push(bk.n);
      save();
      el.classList.toggle('on', k < 0); el.textContent = k < 0 ? '★' : '☆';
      toast(k < 0 ? bk.n + '쪽에 ★ 표시' : '★ 표시를 뺐습니다');
    },
    'bk-zoom': function (el) { el.classList.toggle('zoom'); },
    'bk-book': function (el) { store.pref.bookId = el.getAttribute('data-id'); bk.mode = 'toc'; save(); R.cards(); },
    'bk-sub': function (el) { store.pref.bookSub = el.getAttribute('data-sub'); save(); R.cards(); },
    'bk-hot': function () { store.pref.bookHot = !store.pref.bookHot; save(); R.cards(); },
    'bk-search': function () {
      const inp = document.getElementById('bk-q');
      bk.q = inp ? inp.value.trim() : '';
      bk.mode = bk.q ? 'search' : 'toc';
      R.cards(); window.scrollTo(0, 0);
    },
    'bk-resume': function () { store.pref.cardView = 'book'; save(); const b = curBook(); if (b) { bk.mode = 'page'; bk.n = (store.bookPos || {})[b.id] || b.pages[0].n; } if (currentTab() === 'cards') R.cards(); else location.hash = 'cards'; },
    'del-book': function (el) {
      const id = el.getAttribute('data-id');
      armOnce('book:' + id, function () { deleteBook(id).then(function () { toast('요약집을 지웠습니다.'); R.settings(); }); });
    }
  };
  /* ===== 개념 토막 =====
     개념 열쇠(key): 't:<id>' = 직접 쓴 개념 토막(D.concepts), '<책id>|<쪽>|<제목 순번>' = 가져온 요약집의 한 절.
     문제마다 q.k(가져온 기출) 또는 D.klinks[q.id](기본 문제)에 관련 개념 열쇠가 최대 3개 붙어 있다. */
  const CONCEPTS = {};
  (D.concepts || []).forEach(function (c) { CONCEPTS['t:' + c.id] = c; });
  const KEY_RE = /^(t:[A-Za-z0-9_-]{2,40}|[A-Za-z0-9_-]{3,40}\|\d{1,4}\|\d{1,3})$/;
  const lr = { mode: 'home', key: null, list: null, listName: '', q: '' };
  let kIdx = null;
  function kReset() { kIdx = null; }
  function bookSec(key) {
    const p = key.split('|');
    const b = bookMeta(p[0]);
    if (!b) return null;
    const n = +p[1], hi = +p[2];
    const pg = b.pages.filter(function (x) { return x.n === n; })[0];
    if (!pg || !pg.h[hi]) return null;
    return { b: b, pg: pg, h: pg.h[hi], hi: hi };
  }
  function cInfo(key) {
    if (!key) return null;
    if (key.indexOf('t:') === 0) {
      const c = CONCEPTS[key];
      return c ? { key: key, kind: 'text', t: c.t, exam: c.exam, subject: c.subject, ch: c.ch, hot: 0, c: c } : null;
    }
    const s = bookSec(key);
    if (!s) return null;
    const w = whereOf(s.b, s.pg.n, s.h.c, s.h.y);
    return { key: key, kind: 'book', t: s.h.t, exam: s.b.exam, subject: s.pg.subj, ch: w.ch ? w.ch.t : '', hot: s.h.hot || 0, s: s };
  }
  function qKeys(q) {
    const k = Array.isArray(q.k) ? q.k : ((D.klinks && D.klinks[q.id]) || []);
    return k.filter(function (x) { return typeof x === 'string' && KEY_RE.test(x) && cInfo(x); });
  }
  // 개념 → 관련 문제 목록(all), 그 개념이 첫째로 붙은 문제 수(top)
  function kIndex() {
    if (kIdx) return kIdx;
    kIdx = {};
    allQ().forEach(function (q) {
      const ks = Array.isArray(q.k) ? q.k : ((D.klinks && D.klinks[q.id]) || []);
      ks.forEach(function (k, i) {
        const e = kIdx[k] || (kIdx[k] = { all: [], top: 0 });
        e.all.push(q);
        if (i === 0) e.top += 1;
      });
    });
    return kIdx;
  }
  function kCount(key) { const e = kIndex()[key]; return e ? e.all.length : 0; }
  function kTop(key) { const e = kIndex()[key]; return e ? e.top : 0; }
  // 몰랐던 개념에 담기: 해설을 먼저 봤거나 틀린 문제의 첫째 개념
  function queueConcept(q, why) {
    const ks = qKeys(q);
    if (!ks.length) return;
    const k = ks[0];
    store.learnQ = store.learnQ || {};
    store.learned = store.learned || {};
    const e = store.learnQ[k] || (store.learnQ[k] = { n: 0, t: 0 });
    e.n += 1; e.t = Date.now(); e.why = why;
    if (store.learned[k]) delete store.learned[k];
    save();
  }
  function queueList(exam) {
    const Q = store.learnQ || {};
    return Object.keys(Q).filter(function (k) { const i = cInfo(k); return i && (!exam || i.exam === exam); })
      .sort(function (a, b) { return (Q[b].n - Q[a].n) || (Q[b].t - Q[a].t); });
  }
  function hotTag(info) {
    if (info.hot === 2) return '<span class="bk-hot hot2">최빈출</span>';
    if (info.hot === 1) return '<span class="bk-hot">빈출</span>';
    return '';
  }
  function conceptChips(q) {
    const ks = qKeys(q);
    if (!ks.length) return '';
    const Q = store.learnQ || {};
    return '<div class="kc-row"><span class="kc-lab">관련 개념</span>' + ks.map(function (k) {
      const i = cInfo(k);
      return '<button type="button" class="kc' + (Q[k] ? ' queued' : '') + '" data-act="kc-open" data-key="' + esc(k) + '">' + esc(i.t) + '</button>';
    }).join('') + '</div>';
  }
  function textBiteHtml(c) {
    let h = '<div class="kb"><p class="kb-b">' + fmt(c.b) + '</p>';
    if (c.f) h += '<div class="kb-f"><div class="kb-lab">공식·핵심 정리</div>' + fmt(c.f) + '</div>';
    if (c.ex) h += '<details class="kb-ex"><summary>예제 보기</summary><div>' + fmt(c.ex) + '</div></details>';
    if (c.tr) h += '<div class="kb-tr"><span class="kb-lab">주의</span>' + fmt(c.tr) + '</div>';
    return h + '</div>';
  }
  // 요약집 한 절 = 그 제목부터 다음 제목 앞까지(단·쪽을 넘어갈 수 있음)
  function secSegments(s) {
    const b = s.b, segs = [];
    let pi = b.pages.indexOf(s.pg), c = s.h.c, y0 = s.h.y;
    for (let guard = 0; guard < 4 && pi < b.pages.length; guard++) {
      const pg = b.pages[pi];
      const nexts = pg.h.filter(function (h) { return h.c === c && h.y > y0 + 0.001; }).sort(function (a, x) { return a.y - x.y; });
      if (nexts.length) { segs.push({ n: pg.n, c: c, y0: y0, y1: nexts[0].y }); break; }
      segs.push({ n: pg.n, c: c, y0: y0, y1: 1 });
      if (c + 1 < (pg.cols || 2)) c += 1; else { pi += 1; c = 0; }
      y0 = 0;
      if (pi >= b.pages.length) break;
      const first = b.pages[pi].h.filter(function (h) { return h.c === c; }).sort(function (a, x) { return a.y - x.y; })[0];
      if (first && first.y < 0.02) break;
    }
    return segs;
  }
  function bookSecHtml(info) {
    const segs = secSegments(info.s);
    return '<div class="kc-crops" data-book="' + esc(info.s.b.id) + '">' + segs.map(function (g) {
      return '<div class="kc-crop loading" data-n="' + g.n + '" data-c="' + g.c + '" data-y0="' + g.y0 + '" data-y1="' + g.y1 + '"></div>';
    }).join('') + '</div><p class="muted bk-mark-txt">요약집 ' + segs.map(function (g) { return g.n; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).join('·') + '쪽 · ' + esc(info.s.b.notice || '') + (info.s.b.mark ? '<br>' + esc(info.s.b.mark) : '') + '</p>';
  }
  function fillCrops(root) {
    const boxes = root.querySelectorAll('.kc-crops');
    Array.prototype.forEach.call(boxes, function (box) {
      const id = box.getAttribute('data-book');
      Array.prototype.forEach.call(box.querySelectorAll('.kc-crop'), function (d) {
        const n = +d.getAttribute('data-n'), c = +d.getAttribute('data-c');
        const y0 = +d.getAttribute('data-y0'), y1 = +d.getAttribute('data-y1');
        idbGet('bimg:' + id + ':' + n).then(function (cols) {
          const u = cols && cols[c];
          d.classList.remove('loading');
          if (!okImg(u)) { d.style.display = 'none'; return; }
          const img = new Image();
          img.alt = n + '쪽';
          img.onload = function () {
            const r = img.naturalHeight / img.naturalWidth;
            d.style.paddingBottom = Math.max(2, (y1 - y0) * r * 100) + '%';
            img.style.transform = 'translateY(' + (-y0 * 100) + '%)';
          };
          img.src = u;
          d.appendChild(img);
        }, function () { d.classList.remove('loading'); d.style.display = 'none'; });
      });
    });
  }
  function conceptBodyHtml(info) {
    return info.kind === 'text' ? textBiteHtml(info.c) : bookSecHtml(info);
  }
  function crumb(info) {
    return esc(examName(info.exam)) + ' · ' + esc(subjName(info.exam, info.subject) || '') + (info.ch ? ' · ' + esc(info.ch) : '');
  }
  /* 문제 화면 위에 띄우는 개념 창(풀던 문제는 그대로) */
  let sheet = null;
  function sheetEl() {
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'sheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="sheet-bg" data-act="sheet-close"></div><div class="sheet-body" role="dialog" aria-modal="true" aria-label="개념"></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (ev) {
      const el = ev.target.closest('[data-act]');
      if (!el || el.disabled) return;
      const act = el.getAttribute('data-act');
      if (ACT[act]) { ev.preventDefault(); ACT[act](el, ev); }
    });
    return sheet;
  }
  function openSheet(key) {
    const info = cInfo(key);
    if (!info) { toast('이 개념을 열 수 없습니다.'); return; }
    const s = sheetEl();
    const learned = !!(store.learned || {})[key];
    s.querySelector('.sheet-body').innerHTML =
      '<div class="sheet-head"><div><div class="muted kc-crumb">' + crumb(info) + '</div><h2>' + esc(info.t) + hotTag(info) + '</h2></div>' +
      '<button class="icon-btn" data-act="sheet-close" aria-label="닫기">✕</button></div>' +
      '<div class="sheet-scroll">' + conceptBodyHtml(info) +
      '<p class="muted" style="margin-top:10px">이 개념과 이어진 기출 ' + kCount(key) + '문제 · 개념 탭에서 모아 풀 수 있습니다.</p></div>' +
      '<div class="sheet-foot"><button class="btn' + (learned ? '' : ' primary') + '" data-act="kc-learned" data-key="' + esc(key) + '">' + (learned ? '이해함 ✓ (취소)' : '이해했어요 ✓') + '</button><button class="btn" data-act="sheet-close">닫기</button></div>';
    s.hidden = false;
    document.body.classList.add('sheet-open');
    s.querySelector('.sheet-scroll').scrollTop = 0;
    fillCrops(s);
  }
  function closeSheet() {
    if (!sheet || sheet.hidden) return false;
    sheet.hidden = true;
    document.body.classList.remove('sheet-open');
    return true;
  }
  /* 개념 탭 */
  function learnRow(key, extra) {
    const i = cInfo(key);
    if (!i) return '';
    const L = (store.learned || {})[key];
    const n = kCount(key);
    return '<button type="button" class="bk-row bk-sec kc-item' + (L ? ' done' : '') + '" data-act="learn-open" data-key="' + esc(key) + '">' +
      '<span class="bk-t">' + (L ? '<span class="kc-ok">✓</span> ' : '') + esc(i.t) + hotTag(i) + (extra ? '<br><span class="muted">' + extra + '</span>' : '') + '</span>' +
      '<span class="bk-pg">' + (n ? '기출 ' + n : '') + '</span></button>';
  }
  function learnKeysFor(ex, sub) {
    // 과목·장 순서대로 개념 열쇠 목록과 장 이름
    const out = [];
    if (ex === 'energy') {
      const chs = (D.chapters.energy || {})[sub] || [];
      chs.forEach(function (ch) {
        const ks = D.concepts.filter(function (c) { return c.exam === ex && c.subject === sub && c.ch === ch; }).map(function (c) { return 't:' + c.id; });
        if (ks.length) out.push({ ch: ch, keys: ks });
      });
      return out;
    }
    // 같은 시험의 책이 여럿이면(압축판·전체) 가장 두꺼운 책 하나로 목록을 만든다
    books.filter(function (b) { return b.exam === ex; }).sort(function (a, b) { return b.pages.length - a.pages.length; }).slice(0, 1).forEach(function (b) {
      let cur = null;
      b.pages.forEach(function (pg) {
        if (pg.subj !== sub) return;
        pg.h.forEach(function (h, hi) {
          if (h.l === 1) { cur = { ch: h.t, keys: [] }; out.push(cur); }
          else { if (!cur) { cur = { ch: '', keys: [] }; out.push(cur); } cur.keys.push(b.id + '|' + pg.n + '|' + hi); }
        });
      });
    });
    return out.filter(function (g) { return g.keys.length; });
  }
  function learnHome() {
    const p = store.pref;
    const ex = p.learnExam || p.exam;
    const subs = subjects(ex).filter(function (s) { return !s.old; });
    let sub = p.learnSub && subs.some(function (s) { return s.id === p.learnSub; }) ? p.learnSub : subs[0].id;
    let h = '<section class="card"><h1>개념 토막</h1>' + examSeg(ex, 'learn-exam');
    const hasBook = ex !== 'elec' || books.some(function (b) { return b.exam === 'elec'; });
    const q = queueList(ex);
    h += '<p class="muted">문제를 풀다 "정답·해설 보기"를 누르거나 틀리면, 그 문제의 핵심 개념이 아래 <b>몰랐던 개념</b>에 모입니다. 해설 아래 <b>관련 개념</b> 단추로 바로 볼 수도 있습니다.</p>';
    h += '<div class="bk-search"><input type="search" id="kc-q" enterkeyhint="search" placeholder="개념 찾기 (예: 엔트로피, 공기비, 정전 응력)" value="' + esc(lr.q || '') + '"><button class="btn" data-act="learn-search">찾기</button></div></section>';
    // 몰랐던 개념
    h += '<section class="card"><div class="between"><h2>몰랐던 개념 <span class="muted">' + q.length + '</span></h2>' +
      (q.length ? '<button class="btn primary" data-act="learn-queue">차례로 공부</button>' : '') + '</div>';
    if (!q.length) h += '<p class="empty">아직 없습니다. 문제를 풀다 모르는 문제가 나오면 여기에 쌓입니다.</p>';
    else {
      const Q = store.learnQ;
      h += q.slice(0, 30).map(function (k) {
        const e = Q[k];
        return learnRow(k, esc(subjName(cInfo(k).exam, cInfo(k).subject) || '') + ' · ' + e.n + '번 놓침');
      }).join('');
      if (q.length > 30) h += '<p class="muted">앞 30개만 보입니다. "차례로 공부"로 모두 넘겨 볼 수 있습니다.</p>';
      h += '<button class="btn ghost block" data-act="learn-clear">' + (resetArmed === 'learnq' ? '한 번 더 누르면 비웁니다' : '이해한 개념 정리(목록 비우기)') + '</button>';
    }
    h += '</section>';
    // 과목별 개념
    h += '<section class="card"><h2>과목별 개념</h2>';
    if (!hasBook) {
      h += '<p class="empty">전기기사 개념 토막은 요약집에서 가져옵니다. 홈의 <b>🔒 잠긴 학습 자료</b>를 열거나 설정 → 가져오기에서 요약집 파일을 넣으세요.</p></section>';
      view.innerHTML = h; return;
    }
    h += '<div class="chips">' + subs.map(function (s) {
      return '<button class="chip' + (sub === s.id ? ' on' : '') + '" data-act="learn-sub" data-sub="' + s.id + '">' + esc(s.name) + '</button>';
    }).join('') + '<button class="chip' + (p.learnFreq ? ' on' : '') + '" data-act="learn-freq">자주 나온 순</button></div>';
    const groups = learnKeysFor(ex, sub);
    const allKeys = [].concat.apply([], groups.map(function (g) { return g.keys; }));
    if (p.learnFreq) {
      const ranked = allKeys.slice().sort(function (a, b) { return kTop(b) - kTop(a) || kCount(b) - kCount(a); }).slice(0, 40);
      h += '<p class="muted">이 과목 기출에서 핵심 개념으로 가장 많이 걸린 순서입니다(위 40개).</p>' + ranked.map(function (k) { return learnRow(k, cInfo(k).ch ? esc(cInfo(k).ch) : ''); }).join('');
    } else {
      h += groups.map(function (g) {
        const done = g.keys.filter(function (k) { return (store.learned || {})[k]; }).length;
        return '<details class="bk-ch"' + (lr.open && lr.open[ex + sub + g.ch] ? ' open' : '') + ' data-lkey="' + esc(ex + sub + g.ch) + '"><summary><span class="bk-t">' + esc(g.ch || '(앞쪽)') + '</span><span class="bk-pg">' + done + '/' + g.keys.length + '</span></summary><div class="bk-secs">' +
          g.keys.map(function (k) { return learnRow(k); }).join('') + '</div></details>';
      }).join('');
    }
    h += '</section>';
    view.innerHTML = h;
    if (lr.y) { window.scrollTo(0, lr.y); lr.y = 0; }
  }
  function learnSearch() {
    const p = store.pref;
    const ex = p.learnExam || p.exam;
    const chars = lr.q.replace(/\s+/g, '').split('');
    const re = new RegExp(chars.map(function (ch) { return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*'), 'i');
    const hits = [];
    subjects(ex).forEach(function (s) {
      learnKeysFor(ex, s.id).forEach(function (g) {
        g.keys.forEach(function (k) {
          const i = cInfo(k);
          const body = i.kind === 'text' ? (i.c.b + ' ' + i.c.f) : '';
          if (re.test(i.t)) hits.push({ k: k, w: 2 }); else if (body && re.test(body)) hits.push({ k: k, w: 1 });
        });
      });
    });
    hits.sort(function (a, b) { return b.w - a.w || kCount(b.k) - kCount(a.k); });
    let h = '<section class="card"><div class="bk-bar"><button class="btn ghost" data-act="learn-home">← 개념</button><span class="bk-pn">“' + esc(lr.q) + '” ' + hits.length + '개</span></div>' +
      '<div class="bk-search"><input type="search" id="kc-q" enterkeyhint="search" value="' + esc(lr.q) + '"><button class="btn" data-act="learn-search">찾기</button></div></section>';
    h += '<section class="card bk-toc">' + (hits.length ? hits.slice(0, 60).map(function (x) {
      const i = cInfo(x.k);
      return learnRow(x.k, esc(subjName(ex, i.subject) || '') + (i.ch ? ' · ' + esc(i.ch) : ''));
    }).join('') : '<p class="empty">찾은 개념이 없습니다. 더 짧은 낱말로 찾아보세요.</p>') + '</section>';
    lr.list = hits.map(function (x) { return x.k; }); lr.listName = '찾기 결과';
    view.innerHTML = h;
  }
  function learnView() {
    const key = lr.key;
    const info = cInfo(key);
    if (!info) { lr.mode = 'home'; return learnHome(); }
    const list = lr.list || [key];
    const i = list.indexOf(key);
    const learned = !!(store.learned || {})[key];
    const rel = (kIndex()[key] || { all: [] }).all;
    const seen = rel.filter(function (q) { return st(q.id); }).length;
    let h = '<section class="card"><div class="bk-bar kc-bar"><button class="btn ghost" data-act="learn-home">← ' + esc(lr.listName || '개념') + '</button>' +
      '<button class="btn ghost" data-act="learn-go" data-d="-1"' + (i <= 0 ? ' disabled' : '') + ' aria-label="이전 개념">◀</button>' +
      '<span class="bk-pn">' + (i >= 0 ? (i + 1) + ' / ' + list.length : '') + '</span>' +
      '<button class="btn ghost" data-act="learn-go" data-d="1"' + (i < 0 || i >= list.length - 1 ? ' disabled' : '') + ' aria-label="다음 개념">▶</button><span></span></div>' +
      '<div class="muted kc-crumb">' + crumb(info) + '</div><h1 class="kc-title">' + esc(info.t) + hotTag(info) + '</h1></section>';
    h += '<section class="card">' + conceptBodyHtml(info) + '</section>';
    h += '<section class="card"><div class="grid2"><button class="btn' + (learned ? '' : ' primary') + '" data-act="kc-learned" data-key="' + esc(key) + '">' + (learned ? '이해함 ✓ (취소)' : '이해했어요 ✓') + '</button>' +
      '<button class="btn" data-act="learn-practice" data-key="' + esc(key) + '"' + (rel.length ? '' : ' disabled') + '>관련 기출 풀기 (' + rel.length + ')</button></div>' +
      (rel.length ? '<p class="muted" style="margin-top:8px">이 개념과 이어진 문제 ' + rel.length + '개 중 ' + seen + '개를 풀어 봤습니다. 틀린 문제·안 푼 문제부터 최대 10개를 냅니다.</p>' : '') +
      (info.kind === 'book' ? '<button class="btn ghost block" data-act="learn-page" data-key="' + esc(key) + '">요약집 ' + info.s.pg.n + '쪽 전체 보기</button>' : '') +
      '</section>';
    view.innerHTML = h;
    fillCrops(view);
  }
  R.learn = function () {
    if (lr.mode === 'view' && lr.key) return learnView();
    if (lr.mode === 'search' && lr.q) return learnSearch();
    lr.mode = 'home';
    return learnHome();
  };
  function learnOpen(key, list, name) {
    lr.key = key; lr.mode = 'view';
    if (list) { lr.list = list; lr.listName = name || '개념'; }
    if (currentTab() === 'learn') { R.learn(); window.scrollTo(0, 0); } else location.hash = 'learn';
  }
  const LR_ACT = {
    'kc-open': function (el) { openSheet(el.getAttribute('data-key')); },
    'home-learn': function () { lr.mode = 'home'; location.hash = 'learn'; },
    'sheet-close': function () { closeSheet(); },
    'kc-learned': function (el) {
      const k = el.getAttribute('data-key');
      store.learned = store.learned || {}; store.learnQ = store.learnQ || {};
      if (store.learned[k]) { delete store.learned[k]; toast('이해함 표시를 뺐습니다.'); }
      else { store.learned[k] = Date.now(); delete store.learnQ[k]; toast('이해함으로 표시하고 몰랐던 개념에서 뺐습니다.'); }
      save();
      if (sheet && !sheet.hidden) { openSheet(k); return; }
      if (currentTab() === 'learn') rerenderKeep();
    },
    'learn-open': function (el) {
      const k = el.getAttribute('data-key');
      if (lr.mode === 'home') {
        lr.y = window.scrollY;
        // 같은 목록(장 또는 몰랐던 개념) 안에서 앞뒤로 넘길 수 있게
        const row = el.closest('.bk-secs');
        const keys = Array.prototype.map.call((row || el.parentNode).querySelectorAll('[data-act=learn-open]'), function (b) { return b.getAttribute('data-key'); });
        learnOpen(k, keys, row ? '개념 목록' : '목록');
      } else learnOpen(k, lr.mode === 'search' ? lr.list : null, '찾기 결과');
    },
    'learn-home': function () { lr.mode = 'home'; R.learn(); },
    'learn-go': function (el) {
      const list = lr.list || [];
      const i = list.indexOf(lr.key) + +el.getAttribute('data-d');
      if (i >= 0 && i < list.length) { lr.key = list[i]; R.learn(); window.scrollTo(0, 0); }
    },
    'learn-exam': function (el) { store.pref.learnExam = el.getAttribute('data-ex'); store.pref.learnSub = null; save(); R.learn(); },
    'learn-sub': function (el) { store.pref.learnSub = el.getAttribute('data-sub'); save(); R.learn(); },
    'learn-freq': function () { store.pref.learnFreq = !store.pref.learnFreq; save(); R.learn(); },
    'learn-queue': function () {
      const ex = store.pref.learnExam || store.pref.exam;
      const q = queueList(ex);
      if (q.length) { lr.y = window.scrollY; learnOpen(q[0], q, '몰랐던 개념'); }
    },
    'learn-clear': function () { armOnce('learnq', function () { const ex = store.pref.learnExam || store.pref.exam; queueList(ex).forEach(function (k) { delete store.learnQ[k]; }); save(); R.learn(); }); },
    'learn-search': function () {
      const inp = document.getElementById('kc-q');
      lr.q = inp ? inp.value.trim() : '';
      lr.mode = lr.q ? 'search' : 'home';
      R.learn(); window.scrollTo(0, 0);
    },
    'learn-practice': function (el) {
      const k = el.getAttribute('data-key');
      const rel = (kIndex()[k] || { all: [] }).all;
      const pri = shuffle(rel.filter(function (q) { return needsReview(q.id); }))
        .concat(shuffle(rel.filter(function (q) { return unseen(q.id) && !needsReview(q.id); })))
        .concat(shuffle(rel.filter(function (q) { return !needsReview(q.id) && !unseen(q.id); })));
      startQuiz(pri.slice(0, 10), '개념: ' + cInfo(k).t);
    },
    'learn-page': function (el) {
      const info = cInfo(el.getAttribute('data-key'));
      if (!info || info.kind !== 'book') return;
      store.pref.cardView = 'book'; store.pref.bookId = info.s.b.id; save();
      bk.mode = 'page'; bk.n = info.s.pg.n; bk.anchor = { c: info.s.h.c, y: info.s.h.y };
      location.hash = 'cards';
    }
  };
  R.cards = function () {
    const p = store.pref;
    const seg3 = function (v) {
      return '<div class="seg seg3"><button type="button" data-act="card-view" data-v="one" class="' + (v === 'one' ? 'on' : '') + '">한 장씩</button>' +
        '<button type="button" data-act="card-view" data-v="list" class="' + (v === 'list' ? 'on' : '') + '">공식 노트</button>' +
        '<button type="button" data-act="card-view" data-v="book" class="' + (v === 'book' ? 'on' : '') + '">요약집</button></div>';
    };
    if (p.cardView === 'book') { bookView('<section class="card"><h1>요약집</h1>' + seg3('book')); return; }
    if (p.cardSub === undefined) p.cardSub = 'all';
    const key = p.exam + '|' + p.cardSub + '|' + (p.cardUnknown ? 1 : 0);
    if (!cardState || cardState.key !== key) buildCards();
    const all = D.cards.filter(function (c) { return c.exam === p.exam; });
    const known = all.filter(function (c) { return store.cards[c.id] === 'known'; }).length;
    let h = '<section class="card' + (p.cardView === 'list' ? ' no-print' : '') + '"><h1>암기 카드</h1>' + examSeg(p.exam, 'pref-exam');
    h += '<div class="chips"><button class="chip' + (p.cardSub === 'all' ? ' on' : '') + '" data-act="card-sub" data-sub="all">전체</button>' +
      subjects(p.exam).filter(function (s) { return !s.old; }).map(function (s) { return '<button class="chip' + (p.cardSub === s.id ? ' on' : '') + '" data-act="card-sub" data-sub="' + s.id + '">' + esc(s.name) + '</button>'; }).join('') +
      '<button class="chip' + (p.cardUnknown ? ' on' : '') + '" data-act="card-unknown">모르는 카드만</button></div>';
    h += '<p class="muted">외운 카드 ' + known + ' / ' + all.length + '</p>';
    const listMode = p.cardView === 'list';
    h += seg3(listMode ? 'list' : 'one');
    const cs = cardState;
    if (!cs.list.length) {
      h += '<p class="empty">' + (p.cardUnknown ? '모르는 카드가 없습니다. 잘하셨어요.' : '카드가 없습니다.') + '</p></section>';
      view.innerHTML = h; return;
    }
    if (listMode) { view.innerHTML = h + noteListHtml(cs, p); return; }
    if (cs.i >= cs.list.length) cs.i = 0;
    const c = cs.list[cs.i];
    h += '<div class="flash" data-act="flip" role="button" tabindex="0" aria-label="카드 뒤집기">' +
      '<span class="muted">' + esc(subjName(c.exam, c.subject)) + ' · ' + (cs.i + 1) + '/' + cs.list.length + (store.cards[c.id] === 'known' ? ' · 외움' : '') + '</span>' +
      (cs.flipped ? '<div class="front" style="font-size:15px;color:var(--muted)">' + fmt(c.front) + '</div><div class="back">' + fmt(c.back) + '</div>'
        : '<div class="front">' + fmt(c.front) + '</div><div class="hint">눌러서 뒤집기</div>') + '</div>';
    h += '<div class="grid2" style="margin-top:10px"><button class="btn" data-act="card-again">다시 볼게요</button><button class="btn primary" data-act="card-known">외웠어요</button></div>';
    h += '<div class="nav-row"><button class="btn ghost" data-act="card-prev">이전</button><button class="btn ghost" data-act="card-shuffle">섞기</button><button class="btn ghost" data-act="card-next">다음</button></div>';
    h += '</section>';
    view.innerHTML = h;
  };
  /* 공식 노트: 고른 과목의 카드를 한 화면에 모아 본다. 줄을 누르면 답을 가리거나 보인다. */
  function noteListHtml(cs, p) {
    const showAll = p.noteShow !== false;
    const flip = cs.noteFlip || (cs.noteFlip = {});
    let h = '<div class="grid2"><button class="btn" data-act="note-all" data-show="1">답 모두 보기</button>' +
      '<button class="btn" data-act="note-all" data-show="0">답 모두 가리기</button></div>' +
      '<button class="btn block" data-act="note-print" style="margin-top:8px">인쇄 · PDF 저장 (필기용)</button>' +
      '<p class="muted" style="margin:10px 0 0">' + cs.list.length + '개 · 항목을 누르면 답이 보였다 가려집니다.</p></section>';
    const list = sortNotes(cs.list, p.exam);
    let lastHead = null;
    const title = esc((D.exams[p.exam] || {}).name || '') + ' 공식 노트' + (p.cardSub !== 'all' ? ' · ' + esc(subjName(p.exam, p.cardSub)) : '');
    h += '<section class="card notes"><h2 class="print-only">' + title + '</h2>' + list.map(function (c) {
      const show = showAll !== !!flip[c.id];
      const known = store.cards[c.id] === 'known';
      const head = (p.cardSub === 'all' ? subjName(c.exam, c.subject) : '') + (c.ch ? (p.cardSub === 'all' ? ' · ' : '') + c.ch : '');
      let out = '';
      if (head && head !== lastHead) { out += '<div class="note-ch">' + esc(head) + '</div>'; lastHead = head; }
      return out + '<div class="note-row' + (known ? ' known' : '') + '" data-act="note-flip" data-id="' + esc(c.id) + '" role="button" tabindex="0" aria-expanded="' + show + '">' +
        '<div class="note-head"><span class="note-front">' + fmt(c.front) + '</span>' +
        '<button type="button" class="note-mark' + (known ? ' on' : '') + '" data-act="note-known" data-id="' + esc(c.id) + '" aria-pressed="' + known + '">' + (known ? '✓ 외움' : '외웠어요') + '</button></div>' +
        (show ? '<div class="note-back">' + fmt(c.back) + '</div>' : '<div class="note-hint">눌러서 답 보기</div>') +
        '</div>';
    }).join('') + '</section>';
    return h;
  }
  /* 과목 순서 → 단원 순서(D.chapters) → 원래 순서로 정렬. 단원이 없는 카드는 과목 끝에 둔다. */
  function sortNotes(cards, ex) {
    const subs = subjects(ex).map(function (s) { return s.id; });
    const chs = (D.chapters && D.chapters[ex]) || {};
    return cards.map(function (c, i) { return { c: c, i: i }; }).sort(function (x, y) {
      const sa = subs.indexOf(x.c.subject), sb = subs.indexOf(y.c.subject);
      if (sa !== sb) return sa - sb;
      const order = chs[x.c.subject] || [];
      let ca = order.indexOf(x.c.ch), cb = order.indexOf(y.c.ch);
      if (ca < 0) ca = 999; if (cb < 0) cb = 999;
      return ca !== cb ? ca - cb : x.i - y.i;
    }).map(function (o) { return o.c; });
  }
  function cardsKeep() { const y = window.scrollY; R.cards(); window.scrollTo(0, y); }
  function cardMove(d) {
    const cs = cardState;
    if (!cs || !cs.list.length) return;
    cs.i = (cs.i + d + cs.list.length) % cs.list.length;
    cs.flipped = false;
    R.cards();
  }

  /* ───────── 계획 ───────── */
  R.plan = function (keepScroll) {
    let total = 0, done = 0;
    D.plan.forEach(function (ph) { ph.items.forEach(function (it) {
      ['elec', 'energy', 'check'].forEach(function (w) { if (it[w]) { total++; if (store.plan[it.key + '-' + w]) done++; } });
    }); });
    const cur = currentWeek();
    let h = '<section class="card"><h1>학습 계획</h1><p class="muted">체크 ' + done + ' / ' + total + ' (' + pct(done, total) + '%) · 이번 주는 파란 테두리로 표시됩니다.</p><div class="bar"><div style="width:' + pct(done, total) + '%"></div></div></section>';
    D.plan.forEach(function (ph) {
      h += '<h2 style="margin:18px 4px 10px">' + esc(ph.title) + '</h2>';
      ph.items.forEach(function (it) { h += weekCard(it, !!(cur && cur.it.key === it.key), false); });
    });
    view.innerHTML = h;
    if (cur && keepScroll !== true) {
      const el = view.querySelector('.card.now');
      if (el && el.scrollIntoView) setTimeout(function () { el.scrollIntoView({ block: 'center' }); }, 0);
    }
  };

  /* ───────── 문제 묶음 가져오기 (엑셀 붙여넣기 · CSV · JSON) ───────── */
  const IMPORT_COLS = ['시험', '과목', '출처', '문제', '보기1', '보기2', '보기3', '보기4', '정답', '해설'];
  const EXAM_ALIASES = { '전기기사': 'elec', '전기': 'elec', 'elec': 'elec', '에너지관리기사': 'energy', '에너지관리': 'energy', '에너지': 'energy', 'energy': 'energy' };
  const SUBJ_ALIASES = {
    elec: { '전기자기학': 'emag', '자기학': 'emag', '전력공학': 'power', '전기기기': 'machine', '회로이론및제어공학': 'circuit', '회로이론': 'circuit', '제어공학': 'circuit', '전기설비기술기준': 'kec', '전기설비기술기준및판단기준': 'kec', '기술기준': 'kec', 'kec': 'kec' },
    energy: { '열및에너지관리': 'heat', '열역학': 'heat', '열설비설계': 'heat', '연소설비': 'comb', '연소공학': 'comb', '열설비운영관리': 'oper', '계측방법': 'oper', '열설비안전및관계법규': 'law', '열설비재료및관계법규': 'law', '관계법규': 'law', '법규': 'law' }
  };
  const ANSWER_MAP = { '1': 0, '2': 1, '3': 2, '4': 3, '①': 0, '②': 1, '③': 2, '④': 3, '가': 0, '나': 1, '다': 2, '라': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3 };
  let importReport = '';

  function mapExam(s) { return EXAM_ALIASES[normKey(s)] || null; }
  function mapSubject(ex, s) {
    const k = normKey(s);
    if (!k || !D.exams[ex]) return null;
    if (subjects(ex).some(function (x) { return x.id === k; })) return k;
    if (SUBJ_ALIASES[ex] && SUBJ_ALIASES[ex][k]) return SUBJ_ALIASES[ex][k];
    const byName = subjects(ex).filter(function (x) { return normKey(x.name) === k; })[0];
    return byName ? byName.id : null;
  }
  function mapAnswer(s) {
    const k = normKey(s).replace(/[번.()]/g, '');
    return ANSWER_MAP[k] !== undefined ? ANSWER_MAP[k] : null;
  }
  // 따옴표·줄바꿈을 지원하는 CSV/TSV 파서. 엑셀에서 복사해 붙이면 탭 구분이 된다.
  function parseDelimited(text) {
    text = String(text).replace(/^﻿/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const delim = first.indexOf('\t') >= 0 ? '\t' : ',';
    const rows = []; let row = []; let field = ''; let inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text.charAt(i);
      if (inQ) {
        if (c === '"') { if (text.charAt(i + 1) === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"' && field === '') { inQ = true; }
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') { field += c; }
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  function rowToQuestion(r) {
    const ex = mapExam(r[0]);
    if (!ex) return { err: '시험 이름(전기기사/에너지관리기사)을 알 수 없음' };
    const sub = mapSubject(ex, r[1]);
    if (!sub) return { err: '과목 이름을 알 수 없음: ' + (r[1] || '(빈칸)') };
    const q = String(r[3] || '').trim();
    const o = [4, 5, 6, 7].map(function (i) { return String(r[i] || '').trim(); });
    const a = mapAnswer(r[8]);
    if (!q) return { err: '문제 칸이 비어 있음' };
    if (o.some(function (x) { return !x; })) return { err: '보기 4개 중 빈칸 있음' };
    if (a === null) return { err: '정답은 1~4로 적어야 함' };
    return { q: { exam: ex, subject: sub, src: String(r[2] || '').trim() || '가져온 문제', q: q, o: o, a: a, e: String(r[9] || '').trim() } };
  }
  function objToQuestion(x) {
    if (!x || typeof x !== 'object') return { err: '형식이 다름' };
    const ex = D.exams[x.exam] ? x.exam : mapExam(x.exam || x['시험']);
    if (!ex) return { err: '시험 이름을 알 수 없음' };
    const sub = mapSubject(ex, x.subject || x['과목']);
    if (!sub) return { err: '과목 이름을 알 수 없음' };
    const o = Array.isArray(x.o) ? x.o.map(function (s) { return String(s == null ? '' : s).trim(); }) : [];
    const oi = Array.isArray(x.oi) && x.oi.length === 4 ? x.oi.map(function (u) { return okImg(u) ? u : null; }) : null;
    const qi = Array.isArray(x.qi) ? x.qi.filter(okImg) : [];
    const ei = Array.isArray(x.ei) ? x.ei.filter(okImg) : [];
    let a = typeof x.a === 'number' ? x.a : (x.answer !== undefined ? mapAnswer(x.answer) : null);
    if (o.length !== 4 || o.some(function (s, i) { return !s && !(oi && oi[i]); })) return { err: '보기는 4개여야 함' };
    if (a === null || a < 0 || a > 3) return { err: '정답 형식이 다름' };
    if (!x.q && !qi.length) return { err: '문제 칸이 비어 있음' };
    const q = { exam: ex, subject: sub, src: String(x.src || x['출처'] || '가져온 문제').trim(), q: String(x.q || '').trim(), o: o, a: a, e: String(x.e || '').trim() };
    if (typeof x.id === 'string' && /^[A-Za-z0-9_-]{3,40}$/.test(x.id)) q.id = 'imp-' + x.id;
    if (qi.length) q.qi = qi;
    if (oi && oi.some(Boolean)) q.oi = oi;
    if (ei.length) q.ei = ei;
    if (x.fixed) q.fixed = true;
    if (x.year && /^\d{4}$/.test(String(x.year))) q.year = +x.year;
    if (x.no && +x.no > 0 && +x.no < 1000) q.no = +x.no;
    if (x.pg && +x.pg > 0) q.pg = +x.pg;
    if (x.chk) q.chk = true;
    if (x.old) q.old = true;
    if (typeof x.osub === 'string' && x.osub.trim()) q.osub = x.osub.trim().slice(0, 20);
    if (typeof x.note === 'string' && x.note.trim()) q.note = x.note.trim().slice(0, 160);
    if (typeof x.tag === 'string' && x.tag.trim()) q.tag = x.tag.trim().slice(0, 80);
    if (Array.isArray(x.k)) { const ks = x.k.filter(function (k) { return typeof k === 'string' && KEY_RE.test(k); }).slice(0, 3); if (ks.length) q.k = ks; }
    return { q: q };
  }
  function dupKey(q) { return q.exam + '|' + q.src + '|' + normKey(q.q) + '|' + q.o.map(normKey).join('|'); }
  function importItems(results, origin) {
    const exists = {};
    const ids = {};
    imported.forEach(function (q, i) { exists[dupKey(q)] = true; ids[q.id] = i + 1; });
    const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    const added = [];
    let dup = 0, upd = 0;
    const repl = {};
    const errs = [];
    const bySrc = {};
    results.forEach(function (res, i) {
      if (res.skip) return;
      if (res.err) { errs.push((res.line || i + 1) + '행: ' + res.err); return; }
      const q = res.q;
      const k = dupKey(q);
      // 고정 번호(id)가 같은 문제는 새 내용(해설 손질·개념 연결 등)으로 바꿔 넣는다. 풀이 기록은 id로 이어진다.
      if (q.id && ids[q.id]) { q.imp = true; repl[ids[q.id] - 1] = q; upd++; return; }
      if (exists[k]) { dup++; return; }
      exists[k] = true;
      if (!q.id) q.id = 'imp-' + stamp + '-' + (added.length + 1);
      ids[q.id] = true;
      q.imp = true;
      added.push(q);
      bySrc[q.src] = (bySrc[q.src] || 0) + 1;
    });
    const report = { origin: origin, added: added.length, dup: dup, upd: upd, errs: errs, bySrc: bySrc };
    if (!added.length && !upd) return Promise.resolve(report);
    const before = imported;
    imported = imported.map(function (q, i) { return repl[i] || q; }).concat(added);
    return saveImported().then(function (ok) {
      if (!ok) { imported = before; report.fail = true; report.added = 0; }
      return report;
    });
  }
  function reportHtml(reps) {
    return reps.map(function (r) {
      if (r.msg) return r.msg;
      if (r.fail) return '<strong class="fail">' + r.origin + ': 저장 공간이 부족해 가져오지 못했습니다.</strong> 쓰지 않는 묶음을 지우거나 나눠서 가져오세요.';
      const srcs = Object.keys(r.bySrc);
      return '<strong>' + r.origin + '</strong>에서 ' + r.added + '문제를 가져왔습니다' +
        (srcs.length ? ' (' + (srcs.length > 6 ? srcs.length + '개 묶음' : srcs.map(function (s) { return esc(s) + ' ' + r.bySrc[s]; }).join(', ')) + ')' : '') + '.' +
        (r.upd ? '<br>이미 있던 문제 ' + r.upd + '개는 새 내용으로 바꿨습니다(풀이 기록 유지).' : '') +
        (r.dup ? '<br>이미 있는 문제 ' + r.dup + '개는 건너뛰었습니다.' : '') +
        (r.errs.length ? '<br><span class="fail">건너뛴 행 ' + r.errs.length + '개</span><br><span class="muted">' + r.errs.slice(0, 8).map(esc).join('<br>') + (r.errs.length > 8 ? '<br>…' : '') + '</span>' : '');
    }).join('<hr>');
  }
  // 글 하나를 읽어 가져온다. 결과 보고(객체)를 돌려준다.
  function importOne(text, origin) {
    const t = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!t) return Promise.resolve({ msg: '<span class="fail">' + origin + ': 가져올 내용이 없습니다.</span>' });
    if (t.charAt(0) === '[' || t.charAt(0) === '{') {
      let data;
      try { data = JSON.parse(t); } catch (e) { return Promise.resolve({ msg: '<span class="fail">' + origin + ': JSON 형식이 올바르지 않습니다.</span>' }); }
      if (data && data.stats && data.pref) return Promise.resolve({ msg: '<span class="fail">' + origin + '은(는) 학습 기록 백업입니다. 아래 "백업 불러오기"를 쓰세요.</span>' });
      return importData(data, origin);
    }
    const rows = parseDelimited(t);
    return importItems(rows.map(function (r, i) {
      if (i === 0 && ['시험', 'exam', '종목'].indexOf(normKey(r[0])) >= 0) return { skip: true };
      const res = rowToQuestion(r); res.line = i + 1; return res;
    }), origin);
  }
  function importData(data, origin) {
    if (data && data.format === 'kisa-study-book') return importBook(data, origin);
    const arr = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
    if (!arr) return Promise.resolve({ msg: '<span class="fail">' + origin + ': 문제 배열을 찾지 못했습니다.</span>' });
    return importItems(arr.map(function (x, i) { const r = objToQuestion(x); r.line = i + 1; return r; }), origin);
  }
  /* ===== 잠긴 자료(vault): 사이트와 같은 곳에 둔 암호화 파일을 비밀번호로 풀어 이 기기에 저장 =====
     vault.json(목록·소금값·확인용 암호문) + vault-N.bin(각각 IV 12바이트 + AES-GCM 암호문, 속은 gzip JSON {parts:[…]}) */
  let vault = null;
  let vaultBusy = false;
  function b64Bytes(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function checkVault() {
    if (!window.fetch) return Promise.resolve();
    return fetch('vault.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (m && m.format === 'kisa-vault' && Array.isArray(m.files) && m.kdf && m.check) vault = m;
    }).catch(function () {});
  }
  function vaultPending() { return !!vault && store.vaultDone !== vault.id; }
  function vaultDecrypt(key, bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
  }
  function vaultMsg(t, bad) {
    const el = document.getElementById('vault-msg');
    if (el) { el.innerHTML = t; el.className = 'vault-msg' + (bad ? ' fail' : ''); }
  }
  function openVault(pw) {
    if (vaultBusy || !vault) return;
    if (!window.crypto || !crypto.subtle) { vaultMsg('이 브라우저에서는 잠긴 자료를 열 수 없습니다(https 주소로 여세요).', true); return; }
    if (typeof DecompressionStream === 'undefined') { vaultMsg('브라우저가 오래되어 열 수 없습니다. 크롬·사파리를 최신으로 업데이트해 주세요.', true); return; }
    if (!idbOk) { vaultMsg('이 브라우저는 큰 자료 저장(IndexedDB)을 지원하지 않습니다.', true); return; }
    pw = String(pw || '').normalize('NFC').trim();
    if (!pw) { vaultMsg('비밀번호를 넣으세요.', true); return; }
    vaultBusy = true;
    const man = vault;
    const btns = document.querySelectorAll('[data-act=vault-open]');
    Array.prototype.forEach.call(btns, function (b) { b.disabled = true; });
    vaultMsg('비밀번호 확인 중…');
    let key;
    const reps = [];
    crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64Bytes(man.kdf.salt), iterations: man.kdf.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    }).then(function (k) {
      key = k;
      return vaultDecrypt(k, b64Bytes(man.check)).then(function (p) {
        if (new TextDecoder().decode(p) !== 'kisa-vault-ok') throw new Error('pw');
      }, function () { throw new Error('pw'); });
    }).then(function () {
      let chain = Promise.resolve();
      man.files.forEach(function (f, i) {
        chain = chain.then(function () {
          vaultMsg('자료 받는 중 ' + (i + 1) + ' / ' + man.files.length + ' … 화면을 끄지 마세요.');
          return fetch(f.f, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('fetch:' + f.f); return r.arrayBuffer(); })
            .then(function (buf) { return vaultDecrypt(key, buf); })
            .then(function (plain) { return new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); })
            .then(function (t) {
              const data = JSON.parse(t);
              let c2 = Promise.resolve();
              (Array.isArray(data.parts) ? data.parts : [data]).forEach(function (obj) {
                c2 = c2.then(function () { return importData(obj, esc(obj.label || '잠긴 자료')); }).then(function (r) { reps.push(r); });
              });
              return c2;
            });
        });
      });
      return chain;
    }).then(function () {
      vaultBusy = false;
      store.vaultDone = man.id; save();
      const n = imported.length, pages = books.reduce(function (a, b) { return a + b.pages.length; }, 0);
      importReport = reportHtml(reps);
      toast('이 기기에 저장했습니다 · 기출 ' + n + '문제 · 요약집 ' + pages + '쪽');
      rerender();
    }, function (e) {
      vaultBusy = false;
      Array.prototype.forEach.call(document.querySelectorAll('[data-act=vault-open]'), function (b) { b.disabled = false; });
      if (e && e.message === 'pw') vaultMsg('비밀번호가 맞지 않습니다. 하이픈(-)까지 그대로 넣어 보세요.', true);
      else if (e && String(e.message).indexOf('fetch:') === 0) vaultMsg('자료 파일을 받지 못했습니다(' + esc(e.message.slice(6)) + '). GitHub에 vault 파일을 모두 올렸는지 확인하세요.', true);
      else vaultMsg('여는 중에 문제가 생겼습니다. 저장 공간이 부족하거나 파일이 손상됐을 수 있습니다.', true);
      if (reps.length) importReport = reportHtml(reps);
    });
  }
  function vaultCard(inSettings) {
    if (!vault) return '';
    const done = store.vaultDone === vault.id;
    if (done && !inSettings) return '';
    return '<section class="card vault"><h2>' + (done ? '잠긴 자료 (이 기기에 받음)' : '🔒 잠긴 학습 자료가 있습니다') + '</h2>' +
      '<p class="muted">' + (done ? '다른 자료로 바뀌었거나 다시 받고 싶을 때만 비밀번호를 넣으세요.' : '기출문제·요약집이 암호로 잠겨 있습니다. 비밀번호를 한 번 넣으면 이 기기에 저장되고, 다음부터는 바로 열립니다.') + '</p>' +
      '<div class="bk-search"><input type="password" id="vault-pw" autocomplete="current-password" autocapitalize="none" spellcheck="false" placeholder="비밀번호 (예: abcd-efgh-…)"><button class="btn primary" data-act="vault-open">' + (done ? '다시 받기' : '열기') + '</button></div>' +
      '<div id="vault-msg" class="vault-msg"></div></section>';
  }
  function showImportReport(reps) {
    importReport = reportHtml(reps);
    const n = reps.reduce(function (a, r) { return a + (r.added || 0); }, 0);
    const nb = reps.reduce(function (a, r) { return a + (r.booked || 0); }, 0);
    if (n) toast(n + '문제를 가져왔습니다.');
    else if (nb) toast('요약집 ' + nb + '쪽을 가져왔습니다.');
    if (currentTab() === 'settings') R.settings();
    const box = document.getElementById('import-report'); if (box) box.scrollIntoView({ block: 'center' });
  }
  function importText(text, origin) {
    if (!String(text || '').trim()) { toast('가져올 내용이 없습니다.'); return Promise.resolve(); }
    return importOne(text, origin).then(function (r) { showImportReport([r]); });
  }
  function readFile(file) {
    return new Promise(function (res, rej) {
      const fr = new FileReader();
      fr.onload = function () { res(decodeFile(fr.result)); };
      fr.onerror = function () { rej(fr.error); };
      fr.readAsArrayBuffer(file);
    });
  }
  let importing = false;
  function importFiles(files) {
    if (!files.length || importing) return;
    importing = true;
    toast('가져오는 중…');
    const reps = [];
    let chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () { return readFile(f); }).then(function (t) { return importOne(t, esc(f.name)); })
        .then(function (r) { reps.push(r); }, function () { reps.push({ msg: '<span class="fail">' + esc(f.name) + ': 읽지 못했습니다.</span>' }); });
    });
    return chain.then(function () { importing = false; showImportReport(reps); });
  }
  function decodeFile(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) {
      try { return new TextDecoder('euc-kr').decode(buf); } catch (e2) { return new TextDecoder('utf-8').decode(buf); }
    }
  }
  function templateCsv() {
    const q = function (s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rows = [
      IMPORT_COLS,
      ['전기기사', '전기기기', '예시', '60 Hz, 4극 3상 유도전동기의 동기속도는?', '1,800 rpm', '1,200 rpm', '3,600 rpm', '900 rpm', '1', 'N_{s} = 120f/p = 120×60/4 = 1,800 rpm'],
      ['에너지관리기사', '연소설비', '예시', '탄소 1 kg을 완전연소시키는 데 필요한 이론 산소량은?', '약 2.67 kg', '약 1.33 kg', '8 kg', '약 3.67 kg', '1', 'C + O_{2} → CO_{2}: 32/12 ≈ 2.67 kg']
    ];
    return '﻿' + rows.map(function (r) { return r.map(q).join(','); }).join('\r\n') + '\r\n';
  }

  /* ───────── 설정 · 내 문제 ───────── */
  let resetArmed = false;
  let exportText = '';
  R.settings = function () {
    tabs.forEach(function (b) { b.classList.remove('on'); });
    const f = store.pref.formExam || 'elec';
    const mine = store.custom.filter(function (q) { return !q.imp; });

    let h = vaultCard(true) + '<section class="card" id="import"><h1>문제 묶음 가져오기</h1>' +
      '<p class="small">기출·교재 문제를 엑셀로 정리해 두었다면 한 번에 가져올 수 있습니다. 가져온 문제는 <b>이 브라우저에만</b> 저장되고, 출처(예: 2021년 1회)별로 묶여 문제풀이·목록 보기·회차 모의고사에 나옵니다.</p>' +
      '<p class="small warn">기출문제와 교재 문제·해설은 저작권이 있습니다. 개인 학습용으로 이 브라우저에만 두고, 공개 저장소의 data.js에는 올리지 마세요.</p>' +
      '<div class="cols-hint">' + IMPORT_COLS.map(function (c, i) { return '<span>' + (i + 1) + '. ' + c + '</span>'; }).join('') + '</div>' +
      '<p class="muted">정답은 1~4(①~④도 됨), 해설은 비워도 됩니다. 과목은 새 과목명이나 예전 과목명(열역학, 연소공학, 계측방법 등) 모두 됩니다.</p>' +
      '<button class="btn block" data-act="template">양식 받기 (CSV, 엑셀에서 열림)</button>' +
      '<label class="f">엑셀에서 행을 복사해 붙여 넣기</label><textarea id="import-text" placeholder="시험[탭]과목[탭]출처[탭]문제[탭]보기1 … 순서로 붙여 넣으세요."></textarea>' +
      '<div class="grid2"><button class="btn primary" data-act="import-paste">가져오기</button><label class="btn" for="import-file">파일에서 가져오기</label></div>' +
      '<p class="muted">파일은 여러 개를 한꺼번에 골라도 됩니다(기출 묶음 JSON 등). 그림이 든 문제도 가져옵니다.</p>' +
      '<input type="file" id="import-file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" data-change="import-file" multiple hidden>' +
      (importReport ? '<div id="import-report" class="report">' + importReport + '</div>' : '');
    if (imported.length) {
      h += '<p class="muted">저장 위치: ' + (idbOk ? '브라우저 IndexedDB' : 'localStorage(용량이 작음)') + ' · 가져온 문제 ' + imported.length + '개</p>';
      const groups = {};
      imported.forEach(function (q) { const k = q.exam + '|' + q.src; groups[k] = groups[k] || { ex: q.exam, src: q.src, n: 0 }; groups[k].n++; });
      h += '<h3>가져온 묶음</h3>' + Object.keys(groups).sort(function (a, b) { return a.localeCompare(b, 'ko', { numeric: true }); }).map(function (k) {
        const g = groups[k];
        return '<div class="my-q between"><span>' + esc(g.src) + ' <span class="muted">· ' + esc(examName(g.ex)) + ' · ' + g.n + '문제</span></span>' +
          '<button class="btn ghost danger" data-act="del-src" data-ex="' + g.ex + '" data-src="' + esc(g.src) + '">' + (resetArmed === 'src:' + k ? '한 번 더 누르면 삭제' : '삭제') + '</button></div>';
      }).join('');
      h += '<button class="btn danger block" data-act="del-imp-all">' + (resetArmed === 'imp-all' ? '정말 모두 지울까요? 한 번 더 누르세요' : '가져온 문제 모두 삭제') + '</button>';
    }
    if (books.length) {
      h += '<h3 style="margin-top:14px">가져온 요약집</h3>' + books.map(function (b) {
        return '<div class="my-q between"><span>' + esc(b.short) + ' <span class="muted">' + b.pages.length + '쪽' + (b.pageCount ? ' / 원본 ' + b.pageCount + '쪽' : '') + '</span></span>' +
          '<button class="btn ghost danger" data-act="del-book" data-id="' + esc(b.id) + '">' + (resetArmed === 'book:' + b.id ? '한 번 더 누르면 삭제' : '삭제') + '</button></div>';
      }).join('');
    }
    h += '</section>';

    h += '<section class="card"><h1>내 문제 추가</h1><p class="muted">틀린 문제를 한 문제씩 직접 입력합니다. 이 브라우저에만 저장됩니다.</p>';
    h += '<label class="f">시험</label><select id="f-exam" data-change="form-exam">' + EXAM_IDS.map(function (ex) { return '<option value="' + ex + '"' + (ex === f ? ' selected' : '') + '>' + esc(examName(ex)) + '</option>'; }).join('') + '</select>';
    h += '<label class="f">과목</label><select id="f-sub">' + subjects(f).map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + '</option>'; }).join('') + '</select>';
    h += '<label class="f">출처 (선택)</label><input type="text" id="f-src" placeholder="예: 교재 p.123, 2021년 1회">';
    h += '<label class="f">문제</label><textarea id="f-q" placeholder="아래첨자는 _{1}, 위첨자는 ^{2} 처럼 씁니다."></textarea>';
    h += '<label class="f">보기 (정답에 표시)</label>' + [0, 1, 2, 3].map(function (i) {
      return '<div class="opt-input"><input type="radio" name="f-a" value="' + i + '"' + (i === 0 ? ' checked' : '') + ' aria-label="보기 ' + (i + 1) + ' 정답"><input type="text" id="f-o' + i + '" placeholder="보기 ' + (i + 1) + '"></div>';
    }).join('');
    h += '<label class="f">해설 (선택)</label><textarea id="f-e" placeholder="왜 이 답인지 한두 줄로 적어 두면 복습할 때 좋습니다."></textarea>';
    h += '<button class="btn primary block" data-act="add-q">저장</button></section>';

    h += '<section class="card"><h2>직접 입력한 문제 (' + mine.length + ')</h2>';
    if (mine.length) {
      h += mine.slice().reverse().map(function (q) {
        return '<div class="my-q"><div class="between"><span class="muted">' + esc(examName(q.exam) + ' · ' + subjName(q.exam, q.subject)) + (q.src ? ' · ' + esc(q.src) : '') + '</span><button class="btn ghost" data-act="del-q" data-id="' + esc(q.id) + '">삭제</button></div><div>' + fmt(q.q) + '</div></div>';
      }).join('');
      h += '<button class="btn block" data-act="export-custom">data.js에 붙여 넣을 형식으로 보기</button>';
      if (exportText) h += '<label class="f">직접 만든 문제만 data.js의 questions 배열 끝에 붙여 넣으세요(기출·교재 문제는 올리지 마세요).</label><textarea id="export-box" readonly style="min-height:160px;font-family:monospace;font-size:12px">' + esc(exportText) + '</textarea><button class="btn block" data-act="copy-export">복사</button>';
    } else {
      h += '<p class="empty">아직 직접 입력한 문제가 없습니다.</p>';
    }
    h += '</section>';

    h += '<section class="card"><h2>기록 백업 · 복원</h2><p class="muted">풀이 기록, ★, 메모, 직접 입력한 문제를 파일 하나로 옮깁니다. 회사 PC와 휴대폰을 오갈 때 쓰세요. 가져온 기출은 백업에 넣지 않으니 다른 기기에서는 같은 기출 파일을 한 번 더 가져오세요(문제 번호가 같아 풀이 기록이 그대로 이어집니다).</p>' +
      '<div class="grid2"><button class="btn" data-act="backup">백업 파일 받기</button><label class="btn" for="restore-file">백업 불러오기</label></div>' +
      '<input type="file" id="restore-file" accept="application/json,.json" data-change="restore" hidden></section>';

    h += '<section class="card"><h2>초기화</h2><p class="muted">풀이 기록·오답노트·모의고사 기록·외운 카드 표시를 지웁니다. 문제, ★, 메모, 계획 체크는 남습니다.</p>' +
      '<button class="btn danger block" data-act="reset">' + (resetArmed === 'reset' ? '정말 지울까요? 한 번 더 누르세요' : '풀이 기록 초기화') + '</button></section>';

    h += '<section class="card"><h2>이 사이트에 대해</h2>' +
      '<p class="small">기본 문제와 해설은 출제기준 항목을 바탕으로 새로 만든 연습문제이며 기출문제를 옮긴 것이 아닙니다.</p>' +
      '<p class="small">전기설비기술기준(KEC)과 에너지 관계 법규는 개정이 잦습니다. 시험 전에 최신 원문으로 수치를 확인하세요.</p>' +
      '<p class="muted">기본 문제 ' + D.questions.length + '개 · 직접 입력 ' + mine.length + '개 · 가져온 문제 ' + imported.length + '개 · 암기 카드 ' + D.cards.length + '장</p></section>';
    view.innerHTML = h;
  };
  function addCustom() {
    const ex = document.getElementById('f-exam').value;
    const sub = document.getElementById('f-sub').value;
    const src = document.getElementById('f-src').value.trim();
    const q = document.getElementById('f-q').value.trim();
    const o = [0, 1, 2, 3].map(function (i) { return document.getElementById('f-o' + i).value.trim(); });
    const aEl = document.querySelector('input[name="f-a"]:checked');
    const a = aEl ? +aEl.value : 0;
    const e = document.getElementById('f-e').value.trim();
    if (!q) { toast('문제를 입력하세요.'); return; }
    if (o.some(function (x) { return !x; })) { toast('보기 4개를 모두 입력하세요.'); return; }
    const item = { id: 'my-' + Date.now(), exam: ex, subject: sub, q: q, o: o, a: a, e: e, custom: true };
    if (src) item.src = src;
    store.custom.push(item);
    store.pref.formExam = ex;
    save();
    exportText = '';
    toast('저장했습니다.');
    const y = window.scrollY; R.settings(); window.scrollTo(0, y);
  }
  function backup() {
    // 가져온 문제 중 고정 번호가 없는 것(엑셀·CSV로 넣은 작은 묶음)만 함께 담는다
    const small = imported.filter(function (q) { return !q.fixed; });
    const data = Object.assign({}, store, { custom: store.custom.concat(small) });
    download('kisa-study-backup-' + today() + '.json', JSON.stringify(data, null, 1), 'application/json');
  }
  function restore(file) {
    if (!file) return;
    const fr = new FileReader();
    fr.onload = function () {
      try {
        const data = JSON.parse(decodeFile(fr.result));
        if (!data || typeof data !== 'object' || !data.stats) throw new Error('형식이 다릅니다');
        store = normalize(data);
        const imp = store.custom.filter(function (q) { return q.imp; });
        store.custom = store.custom.filter(function (q) { return !q.imp; });
        const have = {};
        imported.forEach(function (q) { have[q.id] = true; });
        imp.forEach(function (q) { if (!have[q.id]) imported.push(q); });
        save();
        cardState = null;
        (imp.length ? saveImported() : Promise.resolve(true)).then(function () { toast('백업을 불러왔습니다.'); R.settings(); });
      } catch (e) { toast('불러오지 못했습니다: 백업 파일이 맞는지 확인하세요.'); }
    };
    fr.readAsArrayBuffer(file);
  }

  /* ───────── 이벤트 ───────── */
  function itemFor(el) {
    if (!session) return null;
    const i = el && el.getAttribute && el.getAttribute('data-i');
    if (i !== null && i !== undefined && i !== '') return session.items[+i];
    return session.items[session.i];
  }
  function dropImported(gone) {
    if (!gone.length) return;
    const ids = {};
    gone.forEach(function (q) { ids[q.id] = true; delete store.stats[q.id]; delete store.marks[q.id]; delete store.notes[q.id]; });
    imported = imported.filter(function (q) { return !ids[q.id]; });
    save();
    saveImported().then(function () { toast(gone.length + '문제를 지웠습니다.'); if (currentTab() === 'settings') R.settings(); });
  }
  function armOnce(key, fn) {
    if (resetArmed !== key) { resetArmed = key; rerenderKeep(); setTimeout(function () { if (resetArmed === key) { resetArmed = false; } }, 5000); return; }
    resetArmed = false; fn();
  }
  const ACT = {
    'pref-exam': function (el) { store.pref.exam = el.getAttribute('data-ex'); store.pref.sub = 'all'; store.pref.cardSub = 'all'; store.pref.src = 'all'; save(); rerender(); },
    'pref-src': function (el) { store.pref.src = el.getAttribute('data-src'); save(); rerender(); },
    'pref-sub': function (el) { store.pref.sub = el.getAttribute('data-sub'); save(); rerender(); },
    'pref-mode': function (el) { store.pref.mode = el.getAttribute('data-mode'); save(); rerender(); },
    'start-quiz': function () {
      const p = store.pref;
      const modeName = MODES.filter(function (m) { return m.id === p.mode; })[0].name;
      startQuiz(buildList(p.exam, p.sub, p.src, p.mode), modeName);
    },
    'start-list': startList,
    'quick': function (el) {
      const ex = el.getAttribute('data-ex');
      const qs = pool(ex, 'all');
      const pri = shuffle(qs.filter(function (q) { return needsReview(q.id); }))
        .concat(shuffle(qs.filter(function (q) { return unseen(q.id) && !needsReview(q.id); })))
        .concat(shuffle(qs.filter(function (q) { return !needsReview(q.id) && !unseen(q.id); })));
      startQuiz(pri.slice(0, 5), '틈새 5분');
    },
    'wrong-all': function () { startQuiz(shuffle(allQ().filter(function (q) { return needsReview(q.id); })), '오답노트'); },
    'pick': function (el) {
      const it = session.items[session.i];
      const k = +el.getAttribute('data-k');
      if (session.tab === 'quiz') {
        if (it.pick !== null || it.peek) return;
        it.pick = it.order[k];
        record(it.q, it.pick === it.q.a);
        if (it.pick !== it.q.a) queueConcept(it.q, 'wrong');
        quizItem();
      } else {
        it.pick = it.order[k];
        mockItem();
      }
    },
    'lpick': function (el) {
      const it = itemFor(el);
      if (!it || it.pick !== null || it.show) return;
      it.pick = it.order[+el.getAttribute('data-k')];
      record(it.q, it.pick === it.q.a);
      if (it.pick !== it.q.a) queueConcept(it.q, 'wrong');
      it.show = true;
      rerenderKeep();
    },
    'peek': function () { const it = itemFor(); if (it) { it.peek = true; queueConcept(it.q, 'peek'); quizItem(); } },
    'unpeek': function () { const it = itemFor(); if (it) { it.peek = false; quizItem(); } },
    'toggle-exp': function () { const it = itemFor(); if (it) { it.hideExp = !it.hideExp; quizItem(); } },
    'list-toggle': function (el) { const it = itemFor(el); if (it) { it.show = !it.show; rerenderKeep(); } },
    'list-all': function (el) {
      const show = el.getAttribute('data-show') === '1';
      session.items.forEach(function (it) { it.show = show; });
      store.pref.listShow = show; save();
      rerenderKeep();
    },
    'list-page': function (el) { session.page += +el.getAttribute('data-d'); listView(); window.scrollTo(0, 0); },
    'mark': function (el) {
      const id = el.getAttribute('data-id');
      if (store.marks[id]) delete store.marks[id]; else store.marks[id] = true;
      save();
      const on = !!store.marks[id];
      el.classList.toggle('on', on); el.textContent = on ? '★' : '☆'; el.setAttribute('aria-pressed', String(on));
      toast(on ? '다시 볼 문제로 표시했습니다.' : '표시를 뺐습니다.');
    },
    'memo-toggle': function (el) {
      const it = itemFor(el); if (!it) return;
      if (it.memoOpen) { // 닫을 때 바로 저장
        const open = view.querySelector('textarea.memo-edit[data-id="' + CSS.escape(it.q.id) + '"]');
        if (open) { clearTimeout(memoTimer); if (open.value.trim()) store.notes[it.q.id] = open.value; else delete store.notes[it.q.id]; save(); }
      }
      it.memoOpen = !it.memoOpen;
      if (session.layout === 'list') rerenderKeep(); else quizItem();
      if (it.memoOpen) { const ta = view.querySelector('textarea.memo-edit[data-id="' + CSS.escape(it.q.id) + '"]'); if (ta) ta.focus(); }
    },
    'next': function () {
      if (session.i + 1 < session.items.length) { session.i += 1; quizItem(); window.scrollTo(0, 0); }
      else { session.done = true; quizResult(); window.scrollTo(0, 0); }
    },
    'skip': function () { ACT.next(); },
    'quit': function () { endSession(); rerender(); window.scrollTo(0, 0); },
    'retry-wrong': function () {
      const wrong = session.items.filter(function (it) { return it.pick !== null && it.pick !== it.q.a || (session.tab === 'mock' && it.pick === null); }).map(function (it) { return it.q; });
      const back = session.tab;
      endSession();
      if (!wrong.length) { rerender(); return; }
      session = { tab: 'quiz', layout: 'one', title: '틀린 문제 다시', items: shuffle(wrong).map(function (q) { return makeItem(q, false); }), i: 0, done: false };
      if (back === 'quiz') R.quiz(); else location.hash = 'quiz';
    },
    'start-mock': startMock,
    'mprev': function () { if (session.i > 0) { session.i -= 1; mockItem(); } },
    'mnext': function () { if (session.i + 1 < session.items.length) { session.i += 1; mockItem(); window.scrollTo(0, 0); } },
    'mjump': function (el) { session.i = +el.getAttribute('data-k'); mockItem(); window.scrollTo(0, 0); },
    'msubmit': function () { submitMock(); window.scrollTo(0, 0); },
    'flip': function () { if (cardState) { cardState.flipped = !cardState.flipped; R.cards(); } },
    'card-sub': function (el) { store.pref.cardSub = el.getAttribute('data-sub'); save(); R.cards(); },
    'card-unknown': function () { store.pref.cardUnknown = !store.pref.cardUnknown; save(); R.cards(); },
    'card-view': function (el) { store.pref.cardView = el.getAttribute('data-v'); if (store.pref.cardView === 'book') bk.mode = 'toc'; save(); R.cards(); window.scrollTo(0, 0); },
    'mock-per': function (el) { store.pref.mockPer = +el.getAttribute('data-n'); save(); R.mock(); },
    'note-all': function (el) {
      store.pref.noteShow = el.getAttribute('data-show') === '1'; save();
      if (cardState) cardState.noteFlip = {};
      cardsKeep();
    },
    'note-print': function () {
      store.pref.noteShow = true; save();
      if (cardState) cardState.noteFlip = {};
      R.cards();
      setTimeout(function () { window.print(); }, 60);
    },
    'note-flip': function (el) {
      if (!cardState) return;
      const id = el.getAttribute('data-id');
      const f = cardState.noteFlip || (cardState.noteFlip = {});
      f[id] = !f[id];
      cardsKeep();
    },
    'note-known': function (el) {
      const id = el.getAttribute('data-id');
      if (store.cards[id] === 'known') delete store.cards[id]; else store.cards[id] = 'known';
      save(); cardsKeep();
    },
    'card-known': function () {
      const cs = cardState; if (!cs || !cs.list.length) return;
      const c = cs.list[cs.i];
      store.cards[c.id] = 'known'; save();
      if (store.pref.cardUnknown) { cs.list.splice(cs.i, 1); cs.flipped = false; R.cards(); } else cardMove(1);
    },
    'card-again': function () {
      const cs = cardState; if (!cs || !cs.list.length) return;
      delete store.cards[cs.list[cs.i].id]; save(); cardMove(1);
    },
    'card-prev': function () { cardMove(-1); },
    'card-next': function () { cardMove(1); },
    'card-shuffle': function () { if (cardState) { cardState.list = shuffle(cardState.list); cardState.i = 0; cardState.flipped = false; R.cards(); } },
    'plan-check': function (el) {
      const k = el.getAttribute('data-key');
      if (el.checked) store.plan[k] = true; else delete store.plan[k];
      save();
      const row = el.closest('.check'); if (row) row.classList.toggle('done', el.checked);
      if (currentTab() === 'plan') { const y = window.scrollY; R.plan(true); window.scrollTo(0, y); }
    },
    'add-q': addCustom,
    'del-q': function (el) {
      const id = el.getAttribute('data-id');
      store.custom = store.custom.filter(function (q) { return q.id !== id; });
      delete store.stats[id]; delete store.marks[id]; delete store.notes[id];
      save(); exportText = ''; toast('삭제했습니다.');
      const y = window.scrollY; R.settings(); window.scrollTo(0, y);
    },
    'del-src': function (el) {
      const ex = el.getAttribute('data-ex'), src = el.getAttribute('data-src');
      armOnce('src:' + ex + '|' + src, function () {
        const gone = imported.filter(function (q) { return q.exam === ex && q.src === src; });
        dropImported(gone);
      });
    },
    'del-imp-all': function () { armOnce('imp-all', function () { dropImported(imported.slice()); }); },
    'template': function () { download('문제_가져오기_양식.csv', templateCsv(), 'text/csv;charset=utf-8'); },
    'import-paste': function () { importText(document.getElementById('import-text').value, '붙여 넣은 내용'); },
    'export-custom': function () {
      exportText = store.custom.filter(function (q) { return !q.imp; }).map(function (q) {
        return '    ' + JSON.stringify({ id: q.id, exam: q.exam, subject: q.subject, q: q.q, o: q.o, a: q.a, e: q.e || '' }) + ',';
      }).join('\n');
      R.settings();
      const box = document.getElementById('export-box'); if (box) box.scrollIntoView({ block: 'center' });
    },
    'copy-export': function () {
      const box = document.getElementById('export-box'); if (!box) return;
      const done = function () { toast('복사했습니다.'); };
      const fallback = function () { box.select(); document.execCommand('copy'); done(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, fallback);
      else fallback();
    },
    'backup': backup,
    'reset': function () {
      armOnce('reset', function () {
        store.stats = {}; store.days = {}; store.mocks = []; store.cards = {};
        save(); cardState = null; toast('풀이 기록을 지웠습니다.'); R.settings();
      });
    }
  };
  Object.keys(BK_ACT).forEach(function (k) { ACT[k] = BK_ACT[k]; });
  Object.keys(LR_ACT).forEach(function (k) { ACT[k] = LR_ACT[k]; });
  view.addEventListener('click', function (ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.getAttribute('data-act');
    if (act === 'plan-check' || act === 'pref-reveal') return; // change 이벤트에서 처리
    if (ACT[act]) { ev.preventDefault(); ACT[act](el, ev); }
  });
  view.addEventListener('change', function (ev) {
    const el = ev.target;
    const act = el.getAttribute('data-act');
    if (act === 'plan-check') { ACT['plan-check'](el); return; }
    if (act === 'pref-reveal') { store.pref.reveal = el.checked ? 'always' : 'after'; save(); return; }
    const ch = el.getAttribute('data-change');
    if (ch === 'form-exam') {
      store.pref.formExam = el.value; save();
      const sub = document.getElementById('f-sub');
      sub.innerHTML = subjects(el.value).map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + '</option>'; }).join('');
    } else if (ch === 'restore') {
      restore(el.files && el.files[0]);
      el.value = '';
    } else if (ch === 'import-file') {
      const files = Array.prototype.slice.call(el.files || []);
      el.value = '';
      importFiles(files);
    } else if (ch === 'pref-src') {
      store.pref.src = el.value; save(); rerender();
    }
  });
  let memoTimer = null;
  view.addEventListener('input', function (ev) {
    const el = ev.target;
    if (el.getAttribute('data-input') !== 'memo') return;
    const id = el.getAttribute('data-id');
    const v = el.value;
    clearTimeout(memoTimer);
    memoTimer = setTimeout(function () {
      if (v.trim()) store.notes[id] = v; else delete store.notes[id];
      save();
    }, 300);
  });
  view.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && ev.target.id === 'bk-q') { ev.preventDefault(); ACT['bk-search'](); return; }
    if (ev.key === 'Enter' && ev.target.id === 'kc-q') { ev.preventDefault(); ACT['learn-search'](); return; }
    if (ev.key === 'Enter' && ev.target.id === 'vault-pw') { ev.preventDefault(); ACT['vault-open'](); return; }
    if (ev.key !== 'Enter' || !ev.target.getAttribute) return;
    const act = ev.target.getAttribute('data-act');
    if (act === 'flip') { ev.preventDefault(); ACT.flip(); }
    else if (act === 'note-flip') { ev.preventDefault(); ACT['note-flip'](ev.target); }
  });
  view.addEventListener('toggle', function (ev) {
    const d = ev.target;
    if (d && d.classList && d.classList.contains('bk-ch')) {
      const k = d.getAttribute('data-key'); if (k) bk.open[k] = d.open;
      const lk = d.getAttribute('data-lkey'); if (lk) { lr.open = lr.open || {}; lr.open[lk] = d.open; }
    }
  }, true);
  // 요약집 쪽 넘기기: 옆으로 밀기·화살표 키
  let touch0 = null;
  view.addEventListener('touchstart', function (ev) {
    touch0 = (currentTab() === 'cards' && store.pref.cardView === 'book' && bk.mode === 'page' && ev.touches.length === 1 && !view.querySelector('.bk-col.zoom'))
      ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: Date.now() } : null;
  }, { passive: true });
  view.addEventListener('touchend', function (ev) {
    if (!touch0 || !ev.changedTouches.length) return;
    const dx = ev.changedTouches[0].clientX - touch0.x, dy = ev.changedTouches[0].clientY - touch0.y;
    const quick = Date.now() - touch0.t < 700;
    touch0 = null;
    if (quick && Math.abs(dx) > 70 && Math.abs(dy) < 45) bookGo(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && closeSheet()) return;
    if (sheet && !sheet.hidden) return;
    if (currentTab() === 'cards' && store.pref.cardView === 'book' && bk.mode === 'page' && !session) {
      const tg = (ev.target.tagName || '').toLowerCase();
      if (tg !== 'input' && tg !== 'textarea') {
        if (ev.key === 'ArrowRight') { bookGo(1); return; }
        if (ev.key === 'ArrowLeft') { bookGo(-1); return; }
      }
    }
    if (!session || session.done || session.layout === 'list') return;
    const tag = (ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (ev.key === 'Enter' && tag === 'button') return; // 버튼에 포커스가 있으면 기본 클릭에 맡긴다
    const it = session.items[session.i];
    if (/^[1-4]$/.test(ev.key)) {
      const k = +ev.key - 1;
      if (k >= it.order.length) return;
      if (session.tab === 'quiz' && (it.pick !== null || it.peek)) return;
      ACT.pick({ getAttribute: function () { return String(k); } });
    } else if (ev.key === 'Enter' || ev.key === 'ArrowRight') {
      if (session.tab === 'quiz') { if (it.pick !== null || it.peek) ACT.next(); }
      else if (ev.key === 'ArrowRight') ACT.mnext();
    } else if (ev.key === 'ArrowLeft' && session.tab === 'mock') {
      ACT.mprev();
    }
  });

  view.innerHTML = '<section class="card"><p class="muted">불러오는 중…</p></section>';
  loadImported().then(loadBooks).then(function () { kReset(); route(); return checkVault(); }).then(function () { if (vaultPending() && currentTab() === 'home') R.home(); }, route);
})();
