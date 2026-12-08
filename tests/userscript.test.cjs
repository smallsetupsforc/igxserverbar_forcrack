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

(async () => {
  assert.equal(meta.trim(), code.match(/^\/\/ ==UserScript==[\s\S]*?^\/\/ ==\/UserScript==/m)[0]);
  assert.ok(meta.includes('@version      1.2.0'));
  assert.ok(meta.includes('@updateURL    ' + rawRoot + 'crack-igx-lite.meta.js'));
  assert.ok(meta.includes('@downloadURL  ' + rawRoot + 'crack-igx-lite.user.js'));
  const snapshot = vm.runInNewContext(code.match(/const MODEL_SNAPSHOT = (\[[\s\S]*?\]);/)[1]);
  assert.deepEqual(Array.from(snapshot), models);
  assert.ok(code.includes('// @connect      igx-radiosonde-api-striker.b-cdn.net'));
  assert.ok(!/@(?:require|resource)\b|@connect\s+\*/.test(meta));
  console.log('PASS metadata, update URLs, exact verified model snapshot, restricted connections');

  const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
  async function harness(options = {}) {
    const page = await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
    const errors=[]; page.on('pageerror', error => errors.push(String(error)));
    const url = new URL(options.url ?? 'https://crack.wrtn.ai/stories/test/episodes/testchat');
    await page.route(`${url.origin}/**`, route => route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body><textarea>KEEP INPUT</textarea><div id="existing-extension">KEEP EXTENSION</div></body>'}));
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
  try {
    // Fixture URLs use fictional IDs. Storage is carried across pages as Tampermonkey does.
    const legacyKey = 'crack-igx-lite.selection.v1';
    const storage = {[legacyKey]: ['claude-opus-5']};
    const cases = [
      ['https://caveduck.io', '/ko/recent-chats', '/ko/talk/example-chat', 56, 'caveduck', 'gemini-4-hydrogen'],
      ['https://teapotchat.com', '/', '/chat/12345678-1234-4123-8123-123456789012', 49, 'teapotchat', 'gemini-4-argon'],
      ['https://www.plaitoon.com', '/ko/rooms', '/ko/rooms/example-room', 60, 'plaitoon', 'gpt-6-sol'],
      ['https://rofan.ai', '/chat-list', '/chat/example-chat', 64, 'rofan', 'deepseek-v4-pro']
    ];
    for (const [origin, listPath, chatPath, offset, id, model] of cases) {
      assert.ok(meta.includes(`@match        ${origin}/*`));
      const h = await harness({url: origin + listPath, storage});
      assert.equal(await h.host.isVisible(), false);
      assert.equal(await h.page.evaluate(() => calls.length), 0);
      await h.page.evaluate(path => go(path), chatPath + '?fixture=1');
      await h.advance(10);
      assert.equal(await h.host.isVisible(), true);
      assert.equal(await h.host.evaluate(el => el.getBoundingClientRect().top), offset);
      assert.equal(await h.page.evaluate(() => calls.length), 1);
      await h.host.getByRole('button',{name:'표시할 모델 선택'}).click();
      await h.host.locator('input').first().waitFor();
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
    for (const [origin, , chatPath, , , model] of cases) {
      const h = await harness({url: origin + chatPath, storage});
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
    console.log('PASS four new chat routes, list navigation, distinct stored choices, and Playtoon aliases');

    let h=await harness({storage});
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
