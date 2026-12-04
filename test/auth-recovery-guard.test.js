const test=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../app.html'),'utf8');
const code=html.slice(html.indexOf('let recuperacaoEmAndamento='),html.indexOf('function codigoErroAuth'));

test('landing passes the recovery fragment intact to the app before analytics initializes', () => {
  const landing = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const firstScript = landing.match(/<script>([\s\S]*?)<\/script>/)[1];
  const redirects = [];
  const location = { hash: '#access_token=test&refresh_token=test%2Btoken&type=recovery', replace: url => redirects.push(url) };
  const context = { URLSearchParams, window: { location } };
  vm.runInNewContext(firstScript, context);
  assert.deepEqual(redirects, ['/app' + location.hash]);
  for (const hash of ['', '#type=recovery', '#access_token=test&type=signup']) {
    vm.runInNewContext(firstScript, { URLSearchParams, window: { location: { ...location, hash } } });
  }
  assert.equal(redirects.length, 1);
});
function setup(result){
 let calls=0;let now=1000000;const messages=[];const values=new Map();
 const ctx=vm.createContext({Date:{now:()=>now},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},document:{getElementById:()=>({value:'teste@example.com',checkValidity:()=>true})},toast:m=>messages.push(m),trackCadastro(){},sb:{auth:{resetPasswordForEmail:()=>{calls++;return result();}}}});
 vm.runInContext(code,ctx);return {ctx,messages,values,calls:()=>calls,advance:ms=>now+=ms,run:()=>vm.runInContext('recuperarSenha()',ctx)};
}
test('blocks concurrent and repeated reset requests, including after page reload',async()=>{
 let resolve;const x=setup(()=>new Promise(r=>resolve=r));const first=x.run();await x.run();assert.equal(x.calls(),1);resolve({});await first;await x.run();assert.equal(x.calls(),1);
 vm.runInContext('proximaRecuperacaoEm=0',x.ctx);await x.run();assert.equal(x.calls(),1);
 x.advance(61000);const second=x.run();assert.equal(x.calls(),2);resolve({});await second;
});
test('invalid email never reaches auth',async()=>{const x=setup(async()=>({}));x.ctx.document.getElementById=()=>({value:'bad@'});await x.run();assert.equal(x.calls(),0);});
test('rate limit backs off for five minutes and does not claim email delivery',async()=>{const x=setup(async()=>({error:{status:429}}));await x.run();x.advance(61000);await x.run();assert.equal(x.calls(),1);assert.match(x.messages[0],/limite/);});
test('network failure releases in-flight state without immediate retries',async()=>{const x=setup(async()=>{throw Error('offline')});await x.run();assert.equal(vm.runInContext('recuperacaoEmAndamento',x.ctx),false);await x.run();assert.equal(x.calls(),1);});
