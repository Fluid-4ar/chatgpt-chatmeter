"""Offline browser regression. Real HTML, JavaScript, CSS and fetch, synthetic
chat records, simulated chrome.* messaging/storage/notification APIs.
Run with Python Playwright. Optionally set CHROME_BIN to chrome-headless-shell.
Set METER_SHOTS to a directory to keep panel screenshots from synthetic data.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os

root=Path(__file__).resolve().parents[1]
shots=os.getenv('METER_SHOTS')
def read(p):return (root/p).read_text(encoding='utf8')
def js(name):return '\n;(()=>{\n'+read('src/'+name+'.js')+'\n})();\n'
def msg(i,role,text):return dict(id=str(i),author=dict(role=role),content=dict(content_type='text',parts=[text]))
def tree(cid,records):
    obj=dict(conversation_id=cid,mapping={'root':dict(parent=None,message=None)},current_node='root')
    for m in records:
        obj['mapping'][m['id']]=dict(parent=obj['current_node'],message=m)
        obj['current_node']=m['id']
    obj['mapping']['unused']=dict(parent='root',message=msg('unused','assistant','discarded branch '*1000))
    return obj

mock=r"""
const roots=window.roots=new Map(),attach=Element.prototype.attachShadow;
Element.prototype.attachShadow=function(o){const r=attach.call(this,o);roots.set(this,r);return r;};
window.panel=()=>roots.get(document.querySelector('chat-meter-panel'));
window.$=id=>panel().getElementById(id);
window.pill=()=> $('pill').click();
window.readUI=()=>Object.fromEntries(['used','left','pct','messages','stage','source','problem','pillValue','flash','alarm','userTokens','replyTokens','limit'].map(id=>[id,$(id).textContent]));
window.test={local:{},session:{},listeners:[],changes:[],notifications:[],badge:'',sent:[],permission:false};
const T=window.test;
const store=area=>({
 get:async k=>({[k]:T[area][k]}),remove:async keys=>{for(const k of keys)delete T[area][k];},
 set:async obj=>{Object.assign(T[area],obj);for(const fn of T.changes)fn(Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,{newValue:v}])),area);}
});
window.sendTo=(i,m,url)=>new Promise((resolve,reject)=>{
 const sender={id:'test',frameId:0,origin:new URL(url).origin,url,tab:{id:4}};
 if(T.listeners[i](structuredClone(m),sender,v=>resolve(structuredClone(v)))!==true)reject(Error('Ignored message '+m.op));
});
window.chrome={
 runtime:{id:'test',getURL:p=>'https://extension.invalid/'+p,openOptionsPage:async()=>{T.backup=true;},onMessage:{addListener:fn=>T.listeners.push(fn)},
 sendMessage:m=>sendTo(0,m,location.href)},
 storage:{local:store('local'),session:store('session'),onChanged:{addListener:fn=>T.changes.push(fn)}},
 action:{setBadgeText:async v=>{T.badge=v.text;},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
 tabs:{onUpdated:{addListener:()=>{}},create:async v=>{T.opened=v.url;},query:async()=>[{id:4}],sendMessage:async(id,m)=>sendTo(1,m,'https://extension.invalid/popup.html')},
 permissions:{contains:async()=>T.permission,request:async()=>{T.permission=true;return true;}},
 notifications:{create:async(id,v)=>T.notifications.push(v)}
};
window.importScripts=()=>{};
window.view=()=>sendTo(1,{op:'state'},'https://extension.invalid/popup.html').then(x=>x.value);
window.command=action=>sendTo(1,{op:'command',action},'https://extension.invalid/popup.html');
window.turn=(id,index,role,text)=>'<article data-testid="conversation-turn-'+index+'" data-turn="'+role+'"><div data-message-author-role="'+role+'" data-message-id="'+id+'"><div class="'+(role==='user'?'whitespace-pre-wrap':'markdown')+'">'+text+'</div><button>ignore me</button></div></article>';
window.inject=html=>{document.querySelector('main').innerHTML=html;};
window.go=(id,html)=>{history.pushState({},'', '/g/g-p-project/c/'+id);inject(html);};
"""
def run(browser):
    errors=[];requests=[]; responses={}
    ctx=browser.new_context(viewport=dict(width=1080,height=900),device_scale_factor=2,color_scheme='light')
    def handler(route):
        url=route.request.url;requests.append(url)
        if url=='https://chatgpt.com/c/main':
            return route.fulfill(content_type='text/html; charset=utf-8',body='<!doctype html><html class="light"><meta charset="utf-8"><style>body{margin:0;background:#f4f6f5}main{height:540px;overflow-y:auto;width:520px}article{padding:14px}</style><body><main></main></body></html>')
        if url=='https://extension.invalid/data/o200k_base.tiktoken':
            return route.fulfill(path=str(root/'data/o200k_base.tiktoken'),headers={'Access-Control-Allow-Origin':'*'})
        if url in responses:return route.fulfill(json=responses[url])
        return route.fulfill(status=404,body='offline test')
    ctx.route('**/*',handler)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script(script=mock+js('core')+js('tokenizer')+js('background')+js('bridge')+js('dom')+js('ui')+js('content'))
    page.goto('https://chatgpt.com/c/main')
    ev=page.evaluate
    def wait(cond,ms=8500):
        try:page.wait_for_function(cond,timeout=ms)
        except Exception:
            print('ERRORS',errors,'UI',ev("panel()?readUI():null"),'requests',requests);raise
    def load(path,obj):
        responses['https://chatgpt.com'+path]=obj
        assert ev('async path=>(await (await fetch(path)).json()).conversation_id',path)==obj['conversation_id']
    def shot(name,selector='card'):
        if not shots:return
        d=Path(shots);d.mkdir(exist_ok=True,parents=True)
        page.wait_for_timeout(300)
        rect=ev("id=>{const {x,y,width,height}=$(id).getBoundingClientRect();return {x:x-13,y:y-12,width:width+26,height:height+24}}",selector)
        page.screenshot(path=str(d/(name+'.png')),clip=rect)
    records=[]
    for n in range(72):
        records.append(msg('u'+str(n),'user',('请核对这组实验的指标和数据来源。'*(7+n%4))))
        records.append(msg('a'+str(n),'assistant',('实验结果按验证集与测试集分别汇总，表中同时列出均值与标准差。\n'*(20+n%7))))
    records[0]['metadata']={'attachments':[{'name':'example'}]}
    records.insert(2,msg('t','tool','excluded'))
    obj=tree('main',records)
    wait('!!panel()')
    ev("inject(turn('u71',143,'user','最后一问')+turn('a71',144,'assistant','最后一答'))")
    load('/backend-api/conversation/main',obj)
    wait("readUI().source==='Branch verified' && test.badge.includes('%')")
    ev("command({type:'profile',choice:'chat'})")
    ev('pill()'); print('full branch',ev('readUI()'))
    assert ev("readUI().messages")== '144 messages'
    assert ev("(async()=>{const r=(await view()).report;return [r.tools,r.media]})()")==[1,1]
    assert ev("$('card').scrollWidth===$('card').clientWidth")
    assert ev("$('ticks').querySelectorAll('.lit').length>1 && $('ticks').querySelectorAll('.lit').length<81")
    assert ev("$('dial').getAttribute('role') === 'progressbar' && $('ticks').children.length === 81 && $('miniTicks').children.length === 31")
    assert ev("""() => ['ticks', 'miniTicks'].map(id => $(id)).every(group => {
      const mark = group.firstElementChild, path = mark.getAttribute('d').split(/[ML ]+/).filter(Boolean);
      return group.querySelectorAll('.major').length === 11 && path[0] === path[2];
    })""")
    assert ev("!$('needle').hasAttribute('hidden') && $('miniTicks').querySelectorAll('.lit').length===0")
    assert ev("!/[\u4e00-\u9fff]/.test($('card').innerText)")
    shot('panel')
    ev("document.documentElement.className='dark'")
    wait("document.querySelector('chat-meter-panel').dataset.theme==='dark'")
    shot('dark');ev("document.documentElement.className='light';$('settings').click()")
    wait("document.querySelector('chat-meter-panel').dataset.theme==='light'")
    shot('settings')
    ev("""async()=>{const n=(await view()).report.tokens;$('mode').value='manual';$('mode').dispatchEvent(new Event('input'));$('number').value=Math.floor(n/.85);$('form').requestSubmit();}""")
    wait("!$('toast').hidden && readUI().stage==='Early alert' && test.local.prefs.profiles.chat.mode==='manual'")
    shot('alert','toast')
    ev("$('dismiss').click();document.querySelector('main').className='refresh'")
    page.wait_for_timeout(550);assert ev("$('toast').hidden")
    ev("$('calibrate').click();$('accept').click()")
    wait("test.local.prefs.profiles.chat.mode==='sample' && test.local.prefs.profiles.chat.samples.length===1 && test.badge==='100%'")
    assert ev("!JSON.stringify([test.local,test.session]).includes('实验结果')")
    ev("$('dismiss').click();document.querySelector('.markdown').innerHTML='<span role=alert>You’ve reached the maximum length for this conversation</span>'")
    page.wait_for_timeout(520);assert ev("test.badge")=='100%'
    ev("document.body.insertAdjacentHTML('beforeend','<div role=alert>你已达到此对话的长度上限，但可以开始新聊天。</div>')")
    wait("test.badge==='FULL' && readUI().pct==='Full' && !$('toast').hidden")
    ev("document.body.lastElementChild.remove();go('pages',turn('b',22,'assistant','Hello, world!'))")
    wait("readUI().messages==='1 message' && $('toast').hidden && readUI().left==='—'")
    page1=dict(conversation_id='pages',messages=[msg('b','assistant','Hello, world!')],page_info=dict(start_cursor='b',has_previous_page=True,has_next_page=False))
    load('/backend-api/conversations/pages?num_turns=100',page1)
    wait("readUI().problem.includes('Earlier turns')")
    assert ev('readUI().left')=='—'
    ev('pill()');shot('partial')
    page2=dict(conversation_id='pages',messages=[msg('a','user','你好')],page_info=dict(start_cursor='a',has_previous_page=False,has_next_page=True))
    load('/backend-api/conversations/pages?before=b',page2)
    wait("readUI().source==='History verified' && readUI().used==='5'")
    ev("document.querySelector('main').insertAdjacentHTML('beforeend',turn('c',23,'user','Hello')+turn('d',24,'assistant','Hello'))")
    wait("readUI().used==='7' && readUI().source.includes('rendered text')")
    ev("document.querySelectorAll('.markdown')[1].textContent='Hello, world!'")
    wait("readUI().used==='10'")
    ev("go('scroll',Array.from({length:32},(_,i)=>turn('n'+i,i+1,i%2?'assistant':'user','你好')).join(''));document.querySelector('main').scrollTop=420")
    wait("readUI().messages==='32 messages'")
    assert ev("readUI().left")== '—'
    ev("command({type:'scan'})")
    wait("readUI().source==='Rendered text estimate' && readUI().left!=='—'",15000)
    assert abs(ev("document.querySelector('main').scrollTop")-420)<3
    assert ev('readUI().used')=='32' and ev('readUI().left')!='—'
    ev("pill();$('import').click()");wait("test.opened?.endsWith('id=scroll')")
    ev("go('import',turn('z',44,'assistant','hello'))")
    wait("readUI().messages==='1 message'")
    ev("sendTo(1,{op:'import',id:'import',snapshot:{complete:true,rows:[{id:'y',role:'user',tokens:32,chars:34},{id:'z',role:'assistant',tokens:1,chars:5}]}},'https://extension.invalid/import.html')")
    wait("readUI().used==='33' && readUI().source==='Export snapshot'")
    ev("document.body.insertAdjacentHTML('beforeend','<div id=app></div>')")
    ev(js('popup'))
    wait("roots.get(document.getElementById('app'))?.getElementById('used')?.textContent==='33'")
    ev("""()=>{const s=roots.get(document.getElementById('app'));const g=id=>s.getElementById(id);g('settings').click();g('desktop').checked=true;g('mode').value='manual';g('mode').dispatchEvent(new Event('input'));g('number').value=36;g('form').requestSubmit();}""")
    wait("test.notifications.length===1 && test.badge==='91%'")
    # Exercise the actual import page, file chooser, bundled dictionary and
    # filtering of a second, unrelated conversation. Only counts may leave it.
    imp=ctx.new_page()
    imp.on('pageerror',lambda e:errors.append(str(e)))
    def local(route):
        from urllib.parse import urlsplit
        name=urlsplit(route.request.url).path.lstrip('/')
        if name in ['import.html','src/import.css','src/core.js','src/format.js','src/tokenizer.js','src/reader.js','src/import.js','data/o200k_base.tiktoken']:
            return route.fulfill(path=str(root/name))
        return route.abort()
    imp.route('**/*',local)
    imp.add_init_script(script="""window.chrome={runtime:{getURL:p=>location.origin+'/'+p},tabs:{
        sendMessage:async(id,m)=>{window.importPayload=m;return {value:{report:{complete:true,archive:true}}}},
        update:async()=>{}
    }};""")
    imp.goto('https://extension.invalid/import.html#tab=4&id=target')
    fixture=[tree('unrelated',[msg('hidden','user','must not be sent')]),tree('target',[msg('1','user','你好'),msg('2','assistant','Hello, world!')])]
    imp.locator('#files').set_input_files(dict(name='conversations-001.json',mimeType='application/json',buffer=json.dumps(fixture).encode()))
    imp.wait_for_function("document.getElementById('tokens').textContent==='5'")
    payload=imp.evaluate('window.importPayload')
    assert payload['id']=='target' and len(payload['snapshot']['rows'])==2
    assert all('text' not in x for x in payload['snapshot']['rows'])
    imp.close()
    assert len([u for u in requests if '/backend-api/' in u])==3
    ev("command({type:'prefs',mode:'sample',limit:100000,first:80,second:90,alerts:true,desktop:false,widget:true,corner:'bottom-right',remember:true})")
    # Reproduce the reported state: five questions, five answers, 19 tool
    # records, no legacy selectors, a reverse timeline and delayed pagination.
    ev("""()=>{
      go('modern','<div role="region" data-app-action-timeline-scroll style="display:flex;flex-direction:column-reverse;overflow-y:auto;height:390px"><div id="history" style="flex:none"></div></div>');
      window.timeline=document.querySelector('[data-app-action-timeline-scroll]');
      window.modernTurn=i=>'<div data-turn-key="turn-'+i+'" style="min-height:220px">'+
       '<div data-chatgpt-search-unit-key="turn-'+i+':0:user" data-chatgpt-search-message-ids="u'+i+' u'+i+'"><div data-content-search-unit-key="turn-'+i+':0:user"><h4 class="sr-only" data-conversation-role="user">You said</h4><div data-user-message-bubble="true"><div class="whitespace-pre-wrap">你好</div></div></div></div>'+
       '<div data-content-search-unit-key="turn-'+i+':2:assistant" data-chatgpt-search-message-ids="a'+i+',a'+i+'"><h4 data-conversation-role="assistant">ChatGPT said</h4><div data-response-body><div data-markdown-text-style>Hello, world!</div></div><button>Copy</button></div></div>';
      window.renderTurns=(from,to)=>document.querySelector('#history').innerHTML=Array.from({length:to-from},(_,i)=>modernTurn(i+from)).join('');
      renderTurns(5,10);
      window.climbed=false;window.requested=false;
      timeline.addEventListener('scroll',()=>{
        if(timeline.scrollTop<-100)climbed=true;
        if(!requested && timeline.scrollTop<=-(timeline.scrollHeight-timeline.clientHeight)+4) {
          requested=true;setTimeout(async()=>{
            await (await fetch('/backend-api/conversations/modern/messages?before=old1&num_turns=5')).json();
            renderTurns(0,10);
          },2400);
        }
      });
    }""")
    def modern_rows(a,b):
        return [m for i in range(a,b) for m in (msg('u'+str(i),'user','你好'),msg('a'+str(i),'assistant','Hello, world!'))]
    newest=modern_rows(5,10)
    newest[1:1]=[msg('hidden-tool-'+str(i),'tool','exclude') for i in range(19)]
    tail=dict(conversation_id='modern',messages=newest,page_info=dict(has_previous_page=True,has_next_page=False,start_cursor='old1'))
    responses['https://chatgpt.com/backend-api/conversations/modern/messages?before=old1&num_turns=5']=dict(messages=modern_rows(0,5),page_info=dict(has_previous_page=False,has_next_page=True,start_cursor='old0'))
    load('/backend-api/conversations/modern?num_turns=5',tail)
    wait("readUI().messages==='10 messages' && readUI().left==='—'")
    assert ev("async()=>(await view()).report.tools")==19
    ev("pill();$('scan').click()")
    wait("climbed && requested")
    wait("readUI().source==='History verified' && readUI().messages==='20 messages' && readUI().used==='50'",16000)
    assert abs(ev('timeline.scrollTop'))<3
    assert ev("async()=>(await view()).report.tools")==19
    assert ev("()=>{const r=$('pill').getBoundingClientRect(),p=$('card').getBoundingClientRect();return innerHeight-r.bottom<28 && innerWidth-r.right<28 && p.bottom<r.top}")
    shot('bottom','card')
    wait("readUI().stage==='Saved locally'")
    assert ev("!JSON.stringify(test.local).includes('hidden-tool-')")
    assert ev("!JSON.stringify(test.local).includes('Hello, world!')")
    # A new document receives only the durable storage snapshot. No old
    # ledger, DOM, extension globals or session storage can help it reconnect.
    fresh=ctx.new_page()
    fresh.on('pageerror',lambda e:errors.append(str(e)))
    saved=ev('test.local')
    fresh.add_init_script(script=mock+';test.local='+json.dumps(saved)+';'+js('core')+js('tokenizer')+js('background')+js('bridge')+js('dom')+js('ui')+js('content'))
    fresh.goto('https://chatgpt.com/c/main')
    fresh.wait_for_function('!!panel()',timeout=5000)
    fresh.evaluate("""async()=>{go('modern',turn('u9',19,'user','你好')+turn('a9',20,'assistant','Hello, world!'));await fetch('/backend-api/conversations/modern?num_turns=5');}""")
    fresh.wait_for_function("!!panel() && readUI().source==='Saved counts matched' && readUI().used==='50'",timeout=9000)
    fresh.close()
    # Leave and reopen with just the latest window. Then append a new turn.
    ev("go('other','')")
    wait("readUI().messages==='0 messages'")
    ev("""()=>{history.pushState({},'','/c/modern');document.querySelector('main').replaceChildren(timeline);renderTurns(5,11);timeline.scrollTop=0;}""")
    tail['messages']=newest+modern_rows(10,11)
    load('/backend-api/conversations/modern?num_turns=5',tail)
    wait("readUI().source==='Saved counts matched' && readUI().used==='55' && readUI().messages==='22 messages'")
    assert ev('timeline.scrollTop')==0
    # A new prompt sent after scanning can remain complete across re-renders.
    # Hide the entire verified prefix when sending through the composer.
    # The page first exposes temporary IDs and streaming text, then replaces
    # them with stable IDs. No new conversation GET is sent in this path.
    ev("""() => {
      document.querySelector('#history').insertAdjacentHTML('afterend',
        '<form data-chatgpt-composer><textarea id="prompt-textarea"></textarea><button data-testid="send-button">Send</button></form>');
      const form = document.querySelector('form[data-chatgpt-composer]');
      window.tailOnly = (reply, stable, streaming) => {
        const slot = stable ? 'u11' : 'fallback-turn-11';
        const promptId = stable ? ' data-chatgpt-search-message-ids="u11"' : '';
        const replyId = stable ? ' data-chatgpt-search-message-ids="a11"' : '';
        document.querySelector('#history').innerHTML = '<div data-turn-key="'+slot+'">' +
          '<div data-content-search-unit-key="'+slot+':0:user"'+promptId+'><div data-user-message-bubble="true">Hello</div></div>' +
          '<div data-content-search-unit-key="'+slot+':2:assistant"'+replyId+'><div data-response-body>'+reply+'</div></div></div>' +
          (streaming ? '<button data-testid="stop-button">Stop</button>' : '');
        timeline.scrollTop = 0;
      };
      form.onsubmit = event => { event.preventDefault(); tailOnly('Hello',false,true); };
      form.querySelector('textarea').value = 'Hello';
      form.requestSubmit();
    }""")
    wait("readUI().used==='57' && readUI().left!=='—' && readUI().messages==='24 messages'")
    ev("tailOnly('Hello, world!',true,false)")
    wait("readUI().used==='60' && readUI().left!=='—' && readUI().stage==='Saved locally'")
    assert ev("async()=>(await view()).report.complete")
    # A reply switch is a distinct operation from sending a new prompt.
    ev("""tailOnly('A different answer',true,false);document.querySelector('[data-content-search-unit-key$=":assistant"]').setAttribute('data-chatgpt-search-message-ids','alternate-answer')""")
    wait("readUI().source==='Partial history' && readUI().left==='—'")
    print('PASS: verified count stays live when the old DOM disappears during a normal send and rejects an alternate answer.')

    # Change to a branch with no matching suffix. Never count the abandoned tail.
    ev("go('other','')")
    wait("readUI().messages==='0 messages'")
    ev("""()=>{history.pushState({},'','/c/modern');document.querySelector('main').replaceChildren(timeline);renderTurns(20,25);timeline.scrollTop=0;}""")
    tail['messages']=modern_rows(20,25)
    load('/backend-api/conversations/modern?num_turns=5',tail)
    wait("readUI().messages==='10 messages' && readUI().left==='—' && readUI().used==='25'")
    ev("pill();$('settings').click();$('corner').value='top-left';$('remember').checked=false;$('form').requestSubmit()")
    wait("test.local.prefs.corner==='top-left' && test.local.prefs.remember===false && !test.local.countsIndex")
    assert ev("!Object.keys(test.local).some(k=>k.startsWith('counts.'))")
    assert ev("()=>{const r=$('pill').getBoundingClientRect();return r.left<25 && r.top<80}")
    print('PASS: reverse timeline, delayed /messages pagination, position restore, four-corner setting, cached continuation, branch mismatch, opt-out erasure.')

    ev("command({type:'profile',choice:'work'})")
    ev("""async()=>{const samples=[12000,120000,140000,160000,180000].map((tokens,i)=>({tokens,key:String(i+1).padStart(32,'0')}));
      await chrome.storage.local.set({prefs:{...test.local.prefs, profiles:{...test.local.prefs.profiles,work:{mode:'sample',samples}}}});}""")
    wait("readUI().limit==='120,000 tokens'")
    ev("$('settings').click()")
    assert ev("$('rangeValue').textContent") == '120,000–160,000'
    assert ev("$('thresholds').textContent")== 'Alerts at 96,000 / 108,000 / 120,000 tokens'
    assert ev("$('modeHint').textContent")== 'Median 140,000 · Alert line 120,000 tokens'
    assert ev("!/[\u4e00-\u9fff]/.test($('form').innerText)")
    print('PASS: calibrated range, selected alert line and token cutoffs agree across the English panel and settings.')
    # Real history-link shape in the ChatGPT web UI. The work label is
    # a badge in the native history item, separate from its title text.
    ev("""() => {
      document.body.insertAdjacentHTML('afterbegin','<nav aria-label="Chat history">'+
        '<a class="__menu-item" href="/c/plain" aria-label="Work notes"><span dir="auto">Work notes</span></a>'+
        '<a class="__menu-item" href="/g/project/c/job" aria-label="Long task, Work"><span class="flex items-center"><span dir="auto">Long task</span><span class="shrink-0">Work</span></span></a>'+
        '<a class="__menu-item" href="/c/ambiguous" aria-label="Plan, Work"><span dir="auto">Plan, Work</span></a>'+
        '<a class="__menu-item" href="https://example.org/c/plain" aria-label="External, Work"><span class="flex items-center"><span class="shrink-0">Work</span></span></a>'+
        '</nav>');
      go('plain',turn('p',1,'user','Hello'));
    }""")
    wait("!!panel() && $('profile').dataset.profile==='chat'")
    load('/backend-api/conversation/plain',tree('plain',[msg('p','user','Hello')]))
    wait("readUI().limit==='45,317 tokens'")
    ev("go('job',turn('w',1,'user','Hello'))")
    wait("$('profile').dataset.profile==='work'")
    load('/backend-api/conversations/job',tree('job',[msg('w','user','Hello')]))
    wait("readUI().limit==='120,000 tokens' && readUI().used==='1'")
    ev("pill()")
    assert ev("stateTest=()=>{const v=$('pillValue'),p=$('pill'),c=getComputedStyle(v),b=getComputedStyle(p);return +c.borderLeftWidth.replace('px','')===0 && b.backgroundColor==='rgba(0, 0, 0, 0)' && c.backgroundColor==='rgba(0, 0, 0, 0)' && v.textContent.endsWith('%')};stateTest()")
    assert ev("panel().querySelector('.dial').contains($('used')) && panel().querySelector('.dial').contains($('left'))")
    ev("document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))")
    assert not ev("$('card').hidden")
    ev("pill()");shot('floating','pill');ev("pill()")
    # Restore an original-format backup. The old sample is kept until the
    # user assigns it from the corresponding conversation.
    ev("""async()=>{const cur=await view();const file={limit:100000,mode:'sample',samples:[{key:cur.key,tokens:31000}]};
      const result=await sendTo(0,{op:'restoreSettings',file},'https://extension.invalid/backup.html');
      if(result.error)throw Error(result.error);
    }""")
    wait("readUI().limit==='120,000 tokens' && test.local.prefs.samples.length===1")
    ev("$('calibrate').click()")
    assert ev("$('assign').textContent").endswith('31,000 tokens')
    ev("$('assign').click()")
    wait("test.local.prefs.samples.length===0 && test.local.prefs.profiles.work.samples.length===6")
    assert ev("test.local.prefs.profiles.chat.samples.length")==1
    ev("$('settings').click();$('backup').click()")
    wait("test.backup===true")
    ev("go('ambiguous',turn('a',1,'user','Hello'))")
    wait("readUI().messages==='1 message' && $('profile').dataset.profile==='chat'")
    ev("pill();$('profile').click()")
    wait("$('profile').dataset.profile==='work' && $('profile').getAttribute('aria-checked')==='true'")
    ev("go('plain',turn('p',1,'user','Hello'))")
    wait("$('profile').dataset.profile==='chat'")
    ev("go('ambiguous',turn('a',1,'user','Hello'))")
    wait("$('profile').dataset.profile==='work' && $('profile').title.endsWith('Saved choice')")

    # Exercise the real backup UI and JSON, using a local browser fixture.
    backup=ctx.new_page()
    backup.on('pageerror',lambda e:errors.append(str(e)))
    def backup_local(route):
        from urllib.parse import urlsplit
        name=urlsplit(route.request.url).path.lstrip('/')
        if name in ['backup.html','src/import.css','src/core.js','src/backup.js']:
            return route.fulfill(path=str(root/name))
        return route.abort()
    backup.route('**/*',backup_local)
    stored=ev("test.local.prefs")
    backup.add_init_script(script='window.saved=' + json.dumps(stored) + ''';window.chrome={
      storage:{local:{get:async()=>({prefs:saved})},onChanged:{addListener(){}}},
      runtime:{sendMessage:async m=>{window.restored=m;return {value:{chat:1,work:6,unassigned:0}};}}
    };''')
    backup.goto('https://extension.invalid/backup.html')
    with backup.expect_download() as exported:
        backup.get_by_role('button',name='Export settings').click()
    download=exported.value
    assert download.suggested_filename=='ChatMeter-settings.json'
    payload=json.loads(Path(download.path()).read_text())
    assert payload['format']=='ChatMeterSettings' and len(payload['prefs']['profiles']['work']['samples'])==6
    backup.locator('#restore').set_input_files(dict(name='ChatMeter-settings.json',mimeType='application/json',buffer=json.dumps(payload).encode()))
    backup.get_by_role('status').get_by_text('Settings restored and samples merged.').wait_for()
    assert backup.evaluate('restored.file.format')=='ChatMeterSettings'
    backup.close()
    print('PASS: matched Chat/Work history links, profile isolation, persistent manual override, prior sample assignment, settings backup and unframed gauge.')
    # The next Chat uses the saved Chat sample, even if that conversation
    # is absent from Recents. The switch only contains the two modes.
    ev("go('not-in-recents',turn('recents-1',1,'user','Hello'))")
    load('/backend-api/conversation/not-in-recents',tree('not-in-recents',[msg('recents-1','user','Hello')]))
    wait("$('profile').dataset.profile==='chat' && $('profile').title.endsWith('Default until detected') && readUI().limit==='45,317 tokens'")
    assert ev("$('profile').getAttribute('role')==='switch' && $('profile').getAttribute('aria-checked')==='false' && $('profile').textContent.trim()==='ChatWork'")
    ev("pill();$('settings').click()")
    assert ev("$('thresholds').textContent")=='Alerts at 36,254 / 40,786 / 45,317 tokens'

    # The current native sidebar layout can omit the legacy __menu-item class.
    ev("""()=>{
      document.querySelector('nav').insertAdjacentHTML('beforeend',
        '<a data-sidebar-item="true" data-active href="/c/native-chat" aria-label="Another chat"><span dir="auto">Another chat</span></a>'+
        '<a data-sidebar-item="true" data-active href="/c/native-work" aria-label="Plan, with dates, Work"><span dir="auto">Plan, with dates</span></a>');
      go('native-chat',turn('nc',1,'user','Hello'));
    }""")
    wait("$('profile').dataset.profile==='chat' && $('profile').title.endsWith('Detected') && readUI().limit==='45,317 tokens'")
    ev("go('native-work',turn('nw',1,'user','Hello'))")
    wait("$('profile').dataset.profile==='work' && readUI().limit==='53,250 tokens'")

    # A saved chat without a sidebar item can advertise Work on its editor.
    ev("""()=>go('work-editor',turn('we',1,'user','Hello')+
      '<form><div contenteditable="true" data-composer-markdown aria-label="Work with ChatGPT">Write here</div></form>')""")
    wait("$('profile').dataset.profile==='work' && readUI().limit==='53,250 tokens'")

    # A newly submitted Work conversation keeps its native selection across the URL change,
    # before a history entry or an editor label is available.
    ev("""()=>{
      history.pushState({},'','/');
      inject('<div role="radiogroup"><button role="radio" aria-checked="false">Chat</button><button role="radio" aria-checked="true">Work</button></div>'+
        '<form><textarea id="prompt-textarea">A new Work message</textarea><button data-testid="send-button">Send</button></form>');
      const form=document.querySelector('form');
      form.onsubmit=event=>{event.preventDefault(); go('created-work',turn('draft-end',1,'user','A new Work message'));};
      form.requestSubmit();
    }""")
    wait("$('profile').dataset.profile==='work' && $('profile').title.endsWith('Detected') && readUI().limit==='53,250 tokens'")
    assert ev("test.local.prefs.profiles.chat.samples.length")==1
    print('PASS: another Chat reuses the calibrated alert line, the switch offers exactly two choices, and Work stays separate.')
    assert ev("""() => {
      const host = document.body.appendChild(document.createElement('div'));
      host.style.width = '344px';
      const ui = MeterUI.mount(host, true, () => {});
      const s = roots.get(host), get = id => s.getElementById(id);
      const dims = el => el.getBoundingClientRect();
      const valid = [
        [450123, 925123, '450,123', '475,000'],
        [5625000, 9000000, '5,625,000', '3,375,000'],
      ].every(([tokens, limit, used, left]) => {
        ui.update({ key:'fixture', active:true, saved:true, profile:'chat',
          prefs:{...MeterCore.defaults, limit}, report:{tokens, complete:true, users:1, replies:1, source:'tree'} });
        return get('used').textContent === used && get('left').textContent === left &&
          get('limit').textContent === limit.toLocaleString('en-US') + ' tokens' &&
          dims(get('used')).right < dims(get('scan')).left &&
          Math.abs(dims(get('scan')).width - dims(get('import')).width) < .02 &&
          ['scan','import','calibrate'].every(id => get(id).querySelector('svg'));
      });
      host.remove();
      return valid;
    }""")
    print('PASS: six- and seven-digit values, equal-width history buttons, and action icons.')
    assert not errors,errors
    print('PASS: captured branch, original response, page isolation, pagination, partial suppression, live edits, scroll restoration, settings, calibration, notices, deduplication, imported counts, toolbar and notification adapter.')
    ctx.close()

if __name__=='__main__':
    with sync_playwright() as p:
        b=p.chromium.launch(headless=True,executable_path=os.getenv('CHROME_BIN'))
        try:run(b)
        finally:b.close()

