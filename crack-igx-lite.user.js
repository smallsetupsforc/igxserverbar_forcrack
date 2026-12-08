// ==UserScript==
// @name         크랙 IGX 점수 바 Lite
// @namespace    local.crack-igx-lite
// @version      1.3.0
// @description  크랙·케이브덕·티팟·플레이툰·로판에서 IGX 모델 점수를 표시합니다. 사이트별 모델 선택, 5분 갱신.
// @homepageURL  https://github.com/smallsetupsforc/igxserverbar_forcrack
// @supportURL   https://github.com/smallsetupsforc/igxserverbar_forcrack/issues
// @updateURL    https://raw.githubusercontent.com/smallsetupsforc/igxserverbar_forcrack/main/crack-igx-lite.meta.js
// @downloadURL  https://raw.githubusercontent.com/smallsetupsforc/igxserverbar_forcrack/main/crack-igx-lite.user.js
// @match        https://crack.wrtn.ai/*
// @match        https://caveduck.io/*
// @match        https://teapotchat.com/*
// @match        https://plaitoon.com/*
// @match        https://www.plaitoon.com/*
// @match        https://rofan.ai/*
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        window.onurlchange
// @connect      rs.igx.kr
// @connect      igx-radiosonde-api-striker.b-cdn.net
// @license      MIT
// ==/UserScript==

(() => {
  'use strict';

  // 확인: 2026-12-02 KST / https://rs.igx.kr/openapi.json
  // 채팅 레이아웃의 맨 앞 또는 헤더 앞에 삽입합니다.
  const sites = {
    'https://crack.wrtn.ai': {
      id: 'crack', slot: '.flex.flex-col:has(> main.flex-1.overflow-hidden)', prepend: true,
      route: /^\/(?:characters\/[^/]+\/chats(?:\/[^/]+)?|stories\/[^/]+\/episodes(?:\/[^/]+)?)\/?$/
    },
    'https://caveduck.io': {
      id: 'caveduck', slot: 'main header:has(+ [data-panel-group-id="main-vertical-group"])',
      route: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?talk\/[\w-]+\/?$/i
    },
    'https://teapotchat.com': {
      id: 'teapotchat', slot: 'header.fixed:has(+ div.flex.flex-col)',
      route: /^\/chat\/(?:new\/[\w-]+|[a-f0-9-]{36})\/?$/i
    },
    'https://www.plaitoon.com': {
      id: 'plaitoon', slot: 'main[data-testid="chat-layout-root"]', prepend: true,
      route: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?rooms\/[\w-]+\/?$/i
    },
    'https://rofan.ai': {
      id: 'rofan', slot: '#__next header:has(+ main)',
      route: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?chat\/[\w-]+\/?$/i
    }
  };
  // 플레이툰은 두 주소에서 같은 선택을 사용합니다.
  sites['https://plaitoon.com'] = sites['https://www.plaitoon.com'];
  const site = sites[location.origin];
  if (!site) return;
  const PERIOD = 5 * 60 * 1000;
  const CATALOG_TTL = 5 * 60 * 1000;
  const MIN_GAP = 60 * 1000;
  const STALE_AFTER = 15 * 60 * 1000;
  const API = 'https://rs.igx.kr/api/v2';
  // 공식 API의 HTTP 307 이동 목적지를 재확인했습니다 (2026-12-02).
  const RESPONSE_ORIGINS = new Set(['https://rs.igx.kr', 'https://igx-radiosonde-api-striker.b-cdn.net']);
  const HOST_ID = 'crack-igx-lite-v1';
  const KEY = site.id === 'crack' ? 'crack-igx-lite.selection.v1' : `crack-igx-lite.selection.${site.id}.v1`;
  // /models 응답을 그대로 기록한 장애 시 대체 목록. 점수는 항상 API에서만 가져옵니다.
  const MODEL_SNAPSHOT = [
    'claude-fable-5.1', 'claude-fable-5', 'claude-opus-5.5', 'claude-opus-5',
    'claude-opus-4.8', 'claude-opus-4.7', 'claude-opus-4.6',
    'claude-sonnet-5.5', 'claude-sonnet-5', 'claude-haiku-5.5',
    'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-2.5-pro',
    'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash',
    'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gpt-6-sol', 'gpt-6-luna',
    'gpt-6.1-terra', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna',
    'deepseek-v4.1-flash', 'deepseek-v4-pro'
  ];
  // 새 설치의 기본 선택. 기존 선택은 KEY를 유지하여 그대로 불러옵니다.
  // 새 사이트도 이 기본 선택에서 시작하며 선택을 따로 저장합니다.
  const DEFAULTS = ['claude-fable-5.1', 'claude-fable-5', 'claude-opus-5.5',
    'claude-opus-5', 'claude-sonnet-5.5', 'claude-sonnet-5',
    'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-2.5-pro'];
  const validID = value => typeof value === 'string' && /^[a-zA-Z0-9.-]{1,100}$/.test(value);
  const uniqueIDs = values => [...new Set(values.filter(validID))].slice(0, 100);
  const isChat = () => site.route.test(location.pathname);
  const shortName = id => id.replace(/^claude-/, '').replace(/-preview$/, '').replace(/-/g, ' ');
  if (document.getElementById(HOST_ID)) return;

  let selected;
  try {
    const saved = GM_getValue(KEY, null);
    selected = Array.isArray(saved) ? uniqueIDs(saved) : DEFAULTS.slice();
  } catch { selected = DEFAULTS.slice(); }
  const records = new Map();
  let timer = 0, inFlight = false, dueAt = 0, lastAttempt = 0;
  let lastError = '', cycleFailed = false, catalog = null, catalogBusy = false;
  let catalogLoadedAt = 0;
  let active = false, generation = 0, editorGeneration = 0;
  let preferredTransport = 'fetch';
  const pendingRequests = new Set();
  const mountDelays = [100, 250, 500, 1000, 2000, 4000];
  let mountTimer, mountObserver;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all:initial!important;display:block!important;flex:none!important;align-self:stretch!important;min-width:0!important;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    :host{color-scheme:light dark}
    *{box-sizing:border-box}
    .bar,.panel{font:11px/1.3 system-ui,sans-serif;color:#e5e7eb;background:#171b24;pointer-events:auto}
    .bar{height:26px;display:flex;align-items:center;gap:5px;padding:0 max(4px,env(safe-area-inset-right,0px)) 0 max(6px,env(safe-area-inset-left,0px));border-bottom:1px solid #3b4251}
    .state{flex:none;font-size:10px;color:#c1c7d0;white-space:nowrap}
    .scores{display:flex;gap:10px;align-items:center;flex:1;min-width:0;height:100%;overflow-x:auto;overflow-y:hidden;white-space:nowrap;scrollbar-width:none;touch-action:pan-x pan-y}
    .scores::-webkit-scrollbar{display:none}
    .scores:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid #8dbbff;outline-offset:-2px}
    .item{flex:none;font-variant-numeric:tabular-nums}
    .item.stale{color:#bec4cd}
    b{font-weight:700;color:#c1d9ff}
    button{font:inherit;cursor:pointer;border:1px solid #515c70;border-radius:4px;background:#252d3c;color:#fff;padding:7px 10px;min-height:36px}
    button:disabled{opacity:.6;cursor:default}
    .settings{height:24px;min-height:24px;min-width:30px;padding:0 5px;flex:none;font-size:14px}
    .panel{max-height:40vh;max-height:min(40dvh,340px);display:flex;flex-direction:column;border-bottom:1px solid #515c70;padding:10px;font-size:13px}
    [hidden]{display:none!important}
    h2{font-size:14px;margin:0 0 5px}
    p{margin:0 0 8px;color:#c1c7d0}
    .list{overflow-y:auto;min-height:0;overscroll-behavior:contain;flex:1}
    label{display:flex;align-items:center;gap:8px;min-height:36px;padding:4px;overflow-wrap:anywhere}
    input{margin:0;flex:none;width:18px;height:18px;accent-color:#8dbbff}
    .actions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px;flex:none}
    .notice{font-size:12px;color:#f4d79a}
    @media(prefers-color-scheme:light){.bar,.panel{background:#f8fafc;color:#172033;border-color:#aeb9c9}.state,p{color:#455168}.item.stale{color:#586174}b{color:#184d8f}button{background:#e8edf5;color:#172033}.notice{color:#7c4700}}
  `;
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const bar = make('div', 'bar');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'IGX 모델 점수, 참고용');
  const state = make('span', 'state', 'IGX');
  state.setAttribute('aria-live', 'polite');
  const scores = make('div', 'scores');
  scores.tabIndex = 0;
  scores.setAttribute('aria-label', '모델별 점수, 좌우로 밀어 보기');
  const settings = make('button', 'settings', '⚙');
  settings.type = 'button';
  settings.setAttribute('aria-label', '표시할 모델 선택');
  settings.setAttribute('aria-expanded', 'false');
  const panel = make('section', 'panel');
  panel.hidden = true;
  panel.setAttribute('aria-label', '표시할 모델 선택');
  panel.append(make('h2', '', '표시할 모델 선택'), make('p', '', 'IGX 모델명 기준 · 바는 좌우로 밀어 보세요.'));
  const notice = make('p', 'notice');
  notice.setAttribute('role', 'status');
  const list = make('div', 'list');
  const actions = make('div', 'actions');
  const cancel = make('button', '', '취소');
  const apply = make('button', '', '저장');
  cancel.type = apply.type = 'button';
  actions.append(cancel, apply);
  panel.append(notice, list, actions);
  bar.append(state, scores, settings);
  shadow.append(style, bar, panel);

  // 티팟은 평소 고정 헤더의 높이를 본문 패딩으로 예약합니다. 바가 있는
  // 레이아웃에서는 헤더가 직접 높이를 차지하므로 그 패딩을 해제합니다.
  const teapotStyle = site.id === 'teapotchat' ? document.createElement('style') : null;
  if (teapotStyle) {
    host.style.setProperty('padding-top', 'env(safe-area-inset-top, 0px)', 'important');
    teapotStyle.textContent = `
      #${HOST_ID} + header.fixed {position:relative!important;inset:auto!important;flex:none!important}
      #${HOST_ID} + header.fixed + div.flex.flex-col {padding-top:0!important;transition-property:none!important}
    `;
  }

  function stopMountWatch() {
    clearTimeout(mountTimer);
    mountObserver?.disconnect();
  }

  function mount(attempt = 0) {
    stopMountWatch();
    if (!active || document.hidden) return;

    const slot = document.querySelector(site.slot);
    if (!slot) {
      host.remove();
      if (attempt < mountDelays.length) {
        mountTimer = setTimeout(() => mount(attempt + 1), mountDelays[attempt]);
      }
      return;
    }

    if (teapotStyle && !teapotStyle.isConnected) document.head.append(teapotStyle);
    const isPlaced = () => site.prepend ? slot.firstElementChild === host : host.nextElementSibling === slot;
    if (!isPlaced()) {
      if (site.prepend) slot.prepend(host);
      else slot.before(host);
    }

    // 상위 레이아웃이 교체될 때만 다시 붙입니다. 채팅 본문은 감시하지 않습니다.
    mountObserver = new MutationObserver(() => {
      if (!host.isConnected || !isPlaced()) mount();
    });
    for (let node = host.parentElement; node && node !== document.documentElement; node = node.parentElement) {
      mountObserver.observe(node, {childList:true});
    }
    schedule();
  }

  function render() {
    const now = Date.now();
    const fragment = document.createDocumentFragment();
    for (const id of selected) {
      const data = records.get(id);
      const stale = !!data && (cycleFailed || now - data.time > STALE_AFTER);
      const item = make('span', 'item' + (stale ? ' stale' : ''));
      item.append(document.createTextNode(shortName(id) + ' '), make('b', '', data ? Math.round(data.score) + (stale ? '*' : '') : '—'));
      item.title = id + (data ? ` / IGX 측정 ${new Date(data.time).toLocaleString()}${stale ? ' / 이전 값' : ''}` : ' / 데이터 없음');
      item.setAttribute('aria-label', item.title + (data ? ` / ${Math.round(data.score)}점` : ''));
      fragment.append(item);
    }
    if (!selected.length) fragment.append(make('span', '', '⚙에서 모델을 선택하세요'));
    const scroll = scores.scrollLeft;
    scores.replaceChildren(fragment);
    scores.scrollLeft = scroll;
    state.textContent = lastError ? 'IGX 오류' : inFlight ? 'IGX 조회' : selected.some(id => !records.has(id)) ? 'IGX —' : 'IGX';
    state.title = lastError || 'IGX 참고 점수 / 5분 갱신 / * 이전 값 / — 데이터 없음 또는 갱신 대기';
  }

  // 공개 API의 CORS(*)를 이용해 브라우저에서 먼저 조회합니다.
  // HTTP/API 오류는 재요청하지 않으며, 네트워크 실패에만 GM 경로를 한 번 시도합니다.
  async function request(path) {
    if (preferredTransport === 'gm') return requestGM(path);
    try { return await requestFetch(path); }
    catch (error) {
      if (!error.networkFailure) throw error;
      try {
        const result = await requestGM(path);
        preferredTransport = 'gm';
        return result;
      } catch (fallbackError) {
        if (!fallbackError.networkFailure) throw fallbackError;
        throw new Error('직접 조회·확장 조회 모두 연결 실패: IGX 연결 권한 또는 브라우저 차단 확인');
      }
    }
  }

  function decodeResponse(response) {
    if (response.finalUrl && !RESPONSE_ORIGINS.has(new URL(response.finalUrl).origin)) throw new Error('예상하지 않은 응답 주소');
    if (response.status !== 200) {
      const error = new Error(`HTTP ${response.status}`);
      if (response.status === 429) {
        const match = /^retry-after:\s*(.+)$/im.exec(response.responseHeaders || '');
        const value = match && match[1].trim();
        error.retryAfter = value ? (/^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value)) : 0;
      }
      throw error;
    }
    let body;
    try { body = JSON.parse(response.responseText); }
    catch { throw new Error('API 응답 형식 변경 또는 실패'); }
    if (!body || body.success !== true || body.data == null) throw new Error('API 응답 형식 변경 또는 실패');
    return body.data;
  }

  async function requestFetch(path) {
    const controller = new AbortController();
    let cancelled = false;
    const stop = () => { cancelled = true; controller.abort(); };
    pendingRequests.add(stop);
    const watchdog = setTimeout(() => controller.abort(), 12000);
    try {
      let response, responseText;
      try {
        response = await fetch(API + path, {
          method: 'GET', mode: 'cors', credentials: 'omit',
          referrerPolicy: 'no-referrer', signal: controller.signal
        });
        responseText = response.status === 200 ? await response.text() : '';
      } catch {
        const error = new Error(cancelled ? '요청 취소' : controller.signal.aborted ? '직접 조회 시간 초과' : '직접 조회 연결 실패');
        if (!cancelled) error.networkFailure = true;
        throw error;
      }
      return decodeResponse({status:response.status, finalUrl:response.url,
        responseText, responseHeaders:'Retry-After: ' + (response.headers.get('Retry-After') || '')});
    } finally {
      clearTimeout(watchdog);
      pendingRequests.delete(stop);
    }
  }

  // 인증·쿠키·채팅 정보 없이 IGX로 GET. 공식 API의 CDN 이동만 허용합니다.
  // anonymous가 fetch 모드를 강제할 때 TM 내장 timeout이 무시될 수 있어 별도 타이머도 둡니다.
  function requestGM(path) {
    return new Promise((resolve, reject) => {
      let handle, watchdog, finished = false;
      const finish = (error, value) => {
        if (finished) return;
        finished = true;
        clearTimeout(watchdog);
        pendingRequests.delete(stop);
        error ? reject(error) : resolve(value);
      };
      const stop = () => {
        finish(new Error('요청 취소'));
        if (handle) handle.abort();
      };
      pendingRequests.add(stop);
      watchdog = setTimeout(() => {
        finish(Object.assign(new Error('확장 조회 시간 초과'), {networkFailure:true}));
        if (handle) handle.abort();
      }, 12000);
      try {
        handle = GM_xmlhttpRequest({
          method: 'GET', url: API + path, anonymous: true, timeout: 12000,
          onload(response) {
            if (response.status === 0) { finish(Object.assign(new Error('확장 조회 연결 실패'), {networkFailure:true})); return; }
            try { finish(null, decodeResponse(response)); }
            catch (error) { finish(error); }
          },
          onerror: () => finish(Object.assign(new Error('확장 조회 연결 실패'), {networkFailure:true})),
          ontimeout: () => finish(Object.assign(new Error('확장 조회 시간 초과'), {networkFailure:true})),
          onabort: () => finish(new Error('요청 취소'))
        });
      } catch { finish(Object.assign(new Error('Tampermonkey 요청 기능을 사용할 수 없음'), {networkFailure:true})); }
    });
  }

  function normalize(value) {
    if (!value || typeof value !== 'object' || typeof value.score !== 'number' || !Number.isFinite(value.score) || value.score < 0 || value.score > 100) return null;
    const time = typeof value.measuredAt === 'number' ? value.measuredAt : typeof value.measuredAt === 'string' ? Date.parse(value.measuredAt) : NaN;
    if (!Number.isFinite(time) || time <= 0 || time > Date.now() + MIN_GAP) return null;
    return { score: value.score, time };
  }

  function schedule() {
    clearTimeout(timer);
    timer = 0;
    if (!active || !host.isConnected || document.hidden || !selected.length || inFlight) return;
    timer = setTimeout(refresh, Math.min(2147483647, Math.max(0, dueAt - Date.now())));
  }

  async function refresh() {
    timer = 0;
    if (!active || !host.isConnected || document.hidden || inFlight || !selected.length) return;
    if (Date.now() < dueAt) { schedule(); return; }
    const token = generation;
    const ids = selected.slice();
    lastAttempt = Date.now();
    dueAt = lastAttempt + PERIOD;
    inFlight = true;
    lastError = '';
    render();
    try {
      const next = new Map();
      // 공식 JS 클라이언트의 최대 20개/요청 제한을 따릅니다.
      // 기본 10개는 1회. 21개 이상 선택한 경우에만 순차 분할합니다.
      for (let i = 0; i < ids.length; i += 20) {
        if (token !== generation || !active || !host.isConnected || document.hidden) return;
        const chunk = ids.slice(i, i + 20);
        const data = await request('/simple/bulk?models=' + chunk.map(encodeURIComponent).join(','));
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('묶음 응답 형식 변경');
        for (const id of chunk) next.set(id, Object.hasOwn(data, id) ? normalize(data[id]) : null);
      }
      if (token !== generation) return;
      for (const [id, value] of next) value ? records.set(id, value) : records.delete(id);
      cycleFailed = false;
    } catch (error) {
      if (token !== generation) return;
      lastError = error.message;
      cycleFailed = true;
      if (Number.isFinite(error.retryAfter)) dueAt = Math.max(dueAt, error.retryAfter);
    } finally {
      inFlight = false;
      render();
      schedule();
    }
  }

  function closeEditor(restoreFocus = true) {
    ++editorGeneration;
    panel.hidden = true;
    settings.setAttribute('aria-expanded', 'false');
    if (restoreFocus) settings.focus();
  }

  async function openEditor() {
    if (!panel.hidden) { closeEditor(); return; }
    if (catalogBusy) return;
    const token = ++editorGeneration;
    panel.hidden = false;
    settings.setAttribute('aria-expanded', 'true');
    list.replaceChildren();
    apply.disabled = true;
    notice.textContent = catalog ? '' : 'IGX 모델 목록 조회 중…';
    cancel.focus();
    try {
      let catalogWarning = '';
      // 설정을 열 때만 목록을 조회하며, 5분 동안 재사용합니다. 별도 폴링 없음.
      if (!catalog || Date.now() - catalogLoadedAt >= CATALOG_TTL) {
        catalogBusy = true;
        try {
          const data = await request('/models');
          if (!Array.isArray(data) || !data.length || !data.every(validID) || data.length > 100) throw new Error('모델 목록 형식 변경');
          catalog = uniqueIDs(data);
          catalogLoadedAt = Date.now();
        } catch (error) {
          if (token !== editorGeneration) return;
          catalogWarning = `모델 목록 갱신 실패 (${error.message}). ${catalog ? '이전 목록' : '2026-12-02 확인 목록'}을 표시합니다.`;
          if (!catalog) catalog = MODEL_SNAPSHOT.slice();
        }
      }
      if (token !== editorGeneration) return;
      const missing = selected.filter(id => !catalog.includes(id));
      const fragment = document.createDocumentFragment();
      for (const id of [...catalog, ...missing]) {
        const label = make('label');
        const box = make('input');
        box.type = 'checkbox'; box.value = id; box.checked = selected.includes(id);
        label.append(box, document.createTextNode(id + (missing.includes(id) ? ' (목록에서 사라짐)' : '')));
        fragment.append(label);
      }
      list.replaceChildren(fragment);
      notice.textContent = catalogWarning || lastError || '이 사이트에서 볼 모델을 선택하세요.';
      apply.disabled = false;
    } catch (error) {
      if (token === editorGeneration) notice.textContent = error.message + ' · 닫은 뒤 다시 열어주세요.';
    } finally { catalogBusy = false; }
  }

  settings.addEventListener('click', openEditor);
  cancel.addEventListener('click', () => closeEditor());
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); closeEditor(); } });
  apply.addEventListener('click', () => {
    const next = [...list.querySelectorAll('input:checked')].map(box => box.value);
    try { GM_setValue(KEY, next); }
    catch { notice.textContent = '선택을 저장하지 못했습니다. Tampermonkey 저장 권한을 확인해주세요.'; return; }
    if (JSON.stringify(next) !== JSON.stringify(selected)) {
      ++generation;
      for (const stop of pendingRequests) stop();
      selected = next;
      lastError = '';
      // 설정을 연속 변경해도 점수 요청은 최소 1분 간격.
      dueAt = Math.max(Date.now(), lastAttempt + MIN_GAP);
    }
    closeEditor(); render(); schedule();
  });

  function syncRoute() {
    const next = isChat();
    if (active !== next) {
      active = next;
      ++generation;
      clearTimeout(timer);
      for (const stop of pendingRequests) stop();
      if (!active) closeEditor(false);
    }
    if (!active) {
      stopMountWatch();
      host.remove();
      teapotStyle?.remove();
      return;
    }
    render();
    mount();
  }
  // Tampermonkey의 SPA 이벤트 사용. history/fetch/XHR를 재정의하지 않습니다.
  window.addEventListener('urlchange', syncRoute);
  window.addEventListener('popstate', syncRoute);
  window.addEventListener('pageshow', syncRoute);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ++generation;
      clearTimeout(timer);
      stopMountWatch();
      closeEditor(false);
      for (const stop of pendingRequests) stop();
    } else syncRoute();
  });
  window.addEventListener('pagehide', () => {
    ++generation;
    clearTimeout(timer);
    stopMountWatch();
    closeEditor(false);
    for (const stop of pendingRequests) stop();
  });
  syncRoute();
})();
