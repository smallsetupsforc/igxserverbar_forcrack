const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'crack-igx-lite.user.js'), 'utf8');
const meta = fs.readFileSync(path.join(root, 'crack-igx-lite.meta.js'), 'utf8');
const models = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/models.json'), 'utf8')).data;
const T0 = Date.parse('2026-12-02T08:00:00Z');
const CDN = 'https://igx-radiosonde-api-striker.b-cdn.net';
const rawRoot = 'https://raw.githubusercontent.com/smallsetupsforc/igxserverbar_forcrack/main/';

// Simplified layouts use only the structural anchors read from the five live sites.
function fixtureLayout(hostname) {
  const header = '<header id="fixture-header">Chat controls</header>';
  const messages = '<div id="fixture-messages"><p>Example message</p></div>';
  const footer = '<footer><textarea>KEEP INPUT</textarea><div id="existing-extension">KEEP EXTENSION</div></footer>';
  switch (hostname) {
    case 'caveduck.io':
      return '<main><div class="fixture-column">' + header + '<div class="fixture-column" data-panel-group-id="main-vertical-group">' + messages + footer + '</div></div></main>';
    case 'teapotchat.com':
      return '<div class="fixture-column">' + header.replace('<header ', '<header class="fixed" ') + '<div class="flex flex-col fixture-column">' + messages + footer + '</div></div>';
    case 'plaitoon.com':
    case 'www.plaitoon.com':
      return '<main class="fixture-column" data-testid="chat-layout-root"><div style="display:contents">' + header + '</div>' + messages + footer + '</main>';
    case 'rofan.ai':
      return '<div id="__next"><div class="fixture-column">' + header + '<main class="fixture-column">' + messages + footer + '</main></div></div>';
    default:
      return '<div class="flex flex-col fixture-column">' + header + '<main class="flex-1 overflow-hidden fixture-column">' + messages + footer + '</main></div>';
  }
}
const fixtureCSS = `
  html,body{margin:0}
  #fixture-root{height:100vh}
  #fixture-root > main,#fixture-root > #__next{height:100%}
  .fixture-column{display:flex;flex-direction:column;min-height:0;flex:1}
  #fixture-root > .fixture-column,#fixture-root > main > .fixture-column,#__next > .fixture-column{height:100%}
  #fixture-header{height:48px;flex:none;background:#ddd}
  #fixture-header.fixed{position:fixed;inset:0 0 auto}
  #fixture-header.fixed + .flex-col{padding-top:48px}
  #fixture-messages{overflow:auto;min-height:0;flex:1}
  footer{flex:none}
`;

(async () => {
  assert.equal(meta.trim(), code.match(/^\/\/ ==UserScript==[\s\S]*?^\/\/ ==\/UserScript==/m)[0]);
  assert.ok(meta.includes('@version      1.3.0'));
  assert.ok(meta.includes('@updateURL    ' + rawRoot + 'crack-igx-lite.meta.js'));
  assert.ok(meta.includes('@downloadURL  ' + rawRoot + 'crack-igx-lite.user.js'));
  const snapshot = vm.runInNewContext(code.match(/const MODEL_SNAPSHOT = (\[[\s\S]*?\]);/)[1]);
  assert.deepEqual(Array.from(snapshot), models);
  assert.ok(code.includes('// @connect      igx-radiosonde-api-striker.b-cdn.net'));
  assert.ok(!/@(?:require|resource)\b|@connect\s+\*/.test(meta));
  console.log('PASS metadata, update URLs, exact verified model snapshot, restricted connections');

  const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
  async function harness(options = {}) {
    const page = await browser.newPage({viewport:{width:options.width ?? 320,height:640},isMobile:true,hasTouch:true});
    const errors=[]; page.on('pageerror', error => errors.push(String(error)));
    const url = new URL(options.url ?? 'https://crack.wrtn.ai/stories/test/episodes/testchat');
    const markup = options.delayLayout ? '' : fixtureLayout(url.hostname);
    const html = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${fixtureCSS}</style><body><div id="fixture-root">${markup}</div></body>`;
    await page.route(`${url.origin}/**`, route => route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
    await page.goto(url.href);
    await page.clock.install({time:T0}); await page.clock.pauseAt(T0+60000);
    await page.evaluate(({models,options,CDN}) => {
      window.catalogModels=models.slice();window.calls=[];window.saved=options.selected ?? null;
      window.catalogFailure=options.catalogFailure ?? 0;window.mode=options.mode || 'direct';window.aborted=0;
      window.storage={...options.storage};
      window.GM_getValue=(key,fallback)=>Object.hasOwn(storage,key)?storage[key]:(options.selected??fallback);
      window.GM_setValue=(key,value)=>{storage[key]=value;saved=value;};
      const payload = url => url.endsWith('/models') ? {success:true,data:catalogModels} : {success:true,data:Object.fromEntries(new URL(url).searchParams.get('models').split(',').map(id=>[id,{score:80,measuredAt:Date.now(),status:'OPERATIONAL'}]))};
      window.fetch=async(url,opts)=>{
        calls.push({url,transport:'fetch',credentials:opts.credentials,referrerPolicy:opts.referrerPolicy,at:Date.now()});
        if(mode==='fallback'||mode==='both-fail')throw new TypeError('Simulated network failure');
        if(mode==='timeout'||mode==='cancel')return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>{aborted++;reject(new DOMException('Aborted','AbortError'));}));
        const status=url.endsWith('/models')&&catalogFailure?catalogFailure:mode==='http429'?429:200;
        const response=new Response(mode==='invalid'?'<html>Invalid API response</html>':JSON.stringify(payload(url)),{status,headers:{'Retry-After':'900'}});
        Object.defineProperty(response,'url',{value:(mode==='unknown-origin'?'https://unexpected.example':CDN)+'/v2/models'});
        return response;
      };
      window.originalFetch=window.fetch;window.originalPush=history.pushState;
      window.GM_xmlhttpRequest=opts=>{
        calls.push({url:opts.url,transport:'gm',anonymous:opts.anonymous,at:Date.now()});
        const timer=setTimeout(()=>mode==='both-fail'?opts.onerror():opts.onload({status:200,finalUrl:CDN+'/v2/models',responseText:JSON.stringify(payload(opts.url))}),0);
        return{abort(){clearTimeout(timer);opts.onabort();}};
      };
      window.setHidden=value=>{Object.defineProperty(document,'hidden',{configurable:true,value});document.dispatchEvent(new Event('visibilitychange'));};
      window.go=path=>{history.pushState({},'',path);dispatchEvent(new Event('urlchange'));};
    },{models,options,CDN});
    await page.addScriptTag({content:code}); await page.clock.runFor(10);
    const host=page.locator('#crack-igx-lite-v1');
    return {page,host,errors,advance:async ms=>{await page.clock.runFor(ms);await page.evaluate(()=>Promise.resolve());}};
  }
  async function assertInFlow(h, {expanded = false} = {}) {
    const geometry = await h.host.evaluate(el => {
      const header = document.getElementById('fixture-header');
      const rect = el.getBoundingClientRect();
      return {
        position:getComputedStyle(el).position,
        y:rect.top, height:rect.height, headerTop:header.getBoundingClientRect().top,
        headerBottom:header.getBoundingClientRect().bottom,
        messagesTop:document.getElementById('fixture-messages').getBoundingClientRect().top,
        footerBottom:document.querySelector('footer').getBoundingClientRect().bottom,
        viewportHeight:innerHeight, viewportWidth:innerWidth, documentWidth:document.documentElement.scrollWidth
      };
    });
    assert.equal(geometry.position, 'static');
    assert.equal(geometry.y, 0);
    if (expanded) assert.ok(geometry.height > 26);
    else assert.equal(geometry.height, 26);
    assert.equal(geometry.headerTop, geometry.height);
    assert.equal(geometry.messagesTop, geometry.headerBottom);
    assert.ok(geometry.footerBottom <= geometry.viewportHeight);
    assert.equal(geometry.documentWidth, geometry.viewportWidth);
  }
  try {
    // Fixture URLs use fictional IDs. Storage is carried across pages as Tampermonkey does.
    const legacyKey = 'crack-igx-lite.selection.v1';
    const storage = {[legacyKey]: ['claude-opus-5']};
    const cases = [
      ['https://caveduck.io', '/ko/recent-chats', '/ko/talk/example-chat', 'caveduck', 'gemini-4-hydrogen'],
      ['https://teapotchat.com', '/', '/chat/12345678-1234-4123-8123-123456789012', 'teapotchat', 'gemini-4-argon'],
      ['https://www.plaitoon.com', '/ko/rooms', '/ko/rooms/example-room', 'plaitoon', 'gpt-6-sol'],
      ['https://rofan.ai', '/chat-list', '/chat/example-chat', 'rofan', 'deepseek-v4-pro']
    ];
    for (const [origin, listPath, chatPath, id, model] of cases) {
      assert.ok(meta.includes(`@match        ${origin}/*`));
      const h = await harness({url: origin + listPath, storage});
      assert.equal(await h.host.isVisible(), false);
      assert.equal(await h.page.evaluate(() => calls.length), 0);
      await h.page.evaluate(path => go(path), chatPath + '?fixture=1');
      await h.advance(10);
      assert.equal(await h.host.isVisible(), true);
      await assertInFlow(h);
      assert.equal(await h.page.evaluate(() => calls.length), 1);
      await h.host.getByRole('button',{name:'표시할 모델 선택'}).click();
      await h.host.locator('input').first().waitFor();
      await assertInFlow(h, {expanded:true});
      await h.host.locator('input:checked').evaluateAll(nodes => nodes.forEach(n => { n.checked = false; }));
      await h.host.locator(`input[value="${model}"]`).check();
      await h.host.getByRole('button',{name:'저장',exact:true}).click();
      Object.assign(storage, await h.page.evaluate(() => window.storage));
      assert.deepEqual(storage[`crack-igx-lite.selection.${id}.v1`], [model]);
      assert.deepEqual(storage[legacyKey], ['claude-opus-5']);
      await h.page.evaluate(path => go(path), listPath);
      await h.advance(300010);
      assert.equal(await h.host.isVisible(), false);
      assert.equal(await h.page.evaluate(() => calls.length), 2);
      assert.deepEqual(h.errors, []);
      await h.page.close();
    }
    for (const [origin, , chatPath, , model] of cases) {
      const h = await harness({url: origin + chatPath, storage, width:1440});
      await assertInFlow(h);
      assert.equal(await h.page.evaluate(() => new URL(calls[0].url).searchParams.get('models')), model);
      await h.page.close();
    }
    const alias = await harness({url:'https://plaitoon.com/ko/rooms/example-room',storage});
    assert.equal(await alias.page.evaluate(() => new URL(calls[0].url).searchParams.get('models')), 'gpt-6-sol');
    await alias.page.close();
    const teapotNew = await harness({url:'https://teapotchat.com/chat/new/example-character',storage});
    assert.equal(await teapotNew.host.isVisible(), true);
    await teapotNew.page.close();
    const outside = await harness({url:'https://example.com/chat/example-chat',storage});
    assert.equal(await outside.host.count(), 0);
    assert.equal(await outside.page.evaluate(() => calls.length), 0);
    await outside.page.close();
    const late = await harness({url:'https://rofan.ai/chat/example-chat',storage,delayLayout:true});
    assert.equal(await late.host.count(),0);
    assert.equal(await late.page.evaluate(() => calls.length),0);
    await late.page.locator('#fixture-root').evaluate((el,html) => {el.innerHTML=html;},fixtureLayout('rofan.ai'));
    await late.advance(110);
    await assertInFlow(late);
    await late.page.locator('#fixture-root').evaluate((el,html) => {el.innerHTML=html;},fixtureLayout('rofan.ai'));
    await late.advance(10);
    await assertInFlow(late);
    assert.equal(await late.host.count(),1);
    assert.equal(await late.page.evaluate(() => calls.length),1);
    assert.deepEqual(late.errors,[]);
    await late.page.close();
    console.log('PASS in-flow top row, expanded settings, five chat layouts, delayed mount and remount, and distinct saved choices');

    let h=await harness({storage});
    await assertInFlow(h);
    await h.host.locator('.item b').filter({hasText:'80'}).waitFor();
    assert.equal(await h.host.locator('.item').count(),1);
    assert.equal(await h.page.locator('textarea').inputValue(),'KEEP INPUT');
    assert.equal(await h.page.locator('#existing-extension').innerText(),'KEEP EXTENSION');
    assert.equal(await h.host.locator('.bar').evaluate(el=>el.getBoundingClientRect().height),26);
    assert.ok(await h.page.evaluate(()=>fetch===originalFetch&&history.pushState===originalPush));
    await h.host.getByRole('button',{name:'표시할 모델 선택'}).click();
    await h.host.locator('input').first().waitFor();
    assert.equal(await h.host.locator('input').count(),27);
    assert.equal(await h.host.locator('input:checked').count(),1);
    assert.equal(await h.host.locator('input[value="gemini-4-hydrogen"]').count(),1);
    await h.host.getByRole('button',{name:'취소',exact:true}).click();
    await h.host.getByRole('button',{name:'표시할 모델 선택'}).click();
    assert.equal(await h.page.evaluate(()=>calls.filter(c=>c.url.endsWith('/models')).length),1);
    await h.host.getByRole('button',{name:'취소',exact:true}).click();
    // Synthetic ID checks future discoveries; it is never shipped as a real model.
    await h.page.evaluate(()=>{catalogModels.push('synthetic-future-model');catalogModels=catalogModels.filter(id=>id!=='claude-opus-5');});
    await h.advance(300010);
    await h.host.getByRole('button',{name:'표시할 모델 선택'}).click();
    await h.host.locator('input[value="synthetic-future-model"]').waitFor();
    assert.equal(await h.page.evaluate(()=>calls.filter(c=>c.url.endsWith('/models')).length),2);
    assert.ok((await h.host.locator('label').filter({hasText:'claude-opus-5 ('}).innerText()).includes('목록에서 사라짐'));
    assert.equal(await h.host.locator('input[value="synthetic-future-model"]').isChecked(),false);
    await h.host.locator('input:checked').evaluateAll(nodes=>nodes.forEach(n=>n.checked=false));
    await h.host.locator('input[value="gemini-4-hydrogen"]').check();
    await h.host.getByRole('button',{name:'저장',exact:true}).click();await h.advance(60010);
    assert.deepEqual(await h.page.evaluate(()=>saved),['gemini-4-hydrogen']);
    assert.equal(await h.page.evaluate(()=>calls.at(-1).url),'https://rs.igx.kr/api/v2/simple/bulk?models=gemini-4-hydrogen');
    assert.deepEqual(h.errors,[]);await h.page.close();
    console.log('PASS 27 models including Hydrogen, preserved selection, five-minute catalog refresh, future discovery, removed-model visibility, save');

    h=await harness({selected:models});await h.host.locator('.item b').first().filter({hasText:'80'}).waitFor();
    assert.equal(await h.page.evaluate(()=>calls.length),2);
    assert.deepEqual(await h.page.evaluate(()=>calls.map(c=>new URL(c.url).searchParams.get('models').split(',').length)),[20,7]);
    assert.equal(await h.host.locator('.item').count(),27);
    assert.ok(await h.host.locator('.scores').evaluate(el=>el.scrollWidth>el.clientWidth));
    assert.ok(await h.page.evaluate(()=>calls.every(c=>c.credentials==='omit'&&c.referrerPolicy==='no-referrer')));
    await h.page.evaluate(()=>setHidden(true));let before=await h.page.evaluate(()=>calls.length);await h.advance(600000);
    assert.equal(await h.page.evaluate(()=>calls.length),before);
    await h.page.evaluate(()=>setHidden(false));await h.advance(10);
    assert.equal(await h.page.evaluate(()=>calls.length),before+2);
    await h.page.evaluate(()=>go('/'));before=await h.page.evaluate(()=>calls.length);await h.advance(600000);
    assert.equal(await h.page.evaluate(()=>calls.length),before);assert.equal(await h.host.isVisible(),false);
    assert.deepEqual(h.errors,[]);await h.page.close();
    console.log('PASS all-model batching 20+7, mobile overflow, no credentials/referrer, hidden/non-chat suspension');

    h=await harness({selected:[]});await h.advance(600000);assert.equal(await h.page.evaluate(()=>calls.length),0);await h.page.close();
    h=await harness({selected:['claude-opus-5'],catalogFailure:503});
    await h.host.getByRole('button',{name:'표시할 모델 선택'}).click();await h.host.locator('input').first().waitFor();
    assert.equal(await h.host.locator('input').count(),27);
    assert.ok((await h.host.locator('.notice').innerText()).includes('2026-12-02 확인 목록'));
    assert.equal(await h.host.getByRole('button',{name:'저장',exact:true}).isEnabled(),true);await h.page.close();
    console.log('PASS persisted empty selection, explicit dated fallback catalog on API failure');

    for(const mode of ['fallback','both-fail','http429','invalid','unknown-origin','cancel','timeout']){
      h=await harness({selected:['claude-opus-5'],mode});
      if(mode==='cancel'){
        await h.page.evaluate(()=>setHidden(true));await h.advance(20000);
        assert.equal(await h.page.evaluate(()=>calls.filter(c=>c.transport==='gm').length),0);
        assert.equal(await h.page.evaluate(()=>aborted),1);
      }else if(mode==='timeout'||mode==='fallback'){
        if(mode==='timeout')await h.advance(12000);
        await h.host.locator('.item b').filter({hasText:'80'}).waitFor();
        assert.ok(await h.page.evaluate(()=>calls.filter(c=>c.transport==='gm').every(c=>c.anonymous===true)));
      }else{
        await h.page.waitForFunction(()=>document.getElementById('crack-igx-lite-v1').shadowRoot.querySelector('.state').textContent==='IGX 오류');
        if(mode!=='both-fail')assert.equal(await h.page.evaluate(()=>calls.filter(c=>c.transport==='gm').length),0);
        if(mode==='http429'){await h.advance(300000);assert.equal(await h.page.evaluate(()=>calls.length),1);}
      }
      assert.deepEqual(h.errors,[]);await h.page.close();console.log('PASS transport:',mode);
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
