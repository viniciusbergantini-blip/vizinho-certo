const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../dashboard.html'),'utf8');
const script=[...html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)].at(-1)[1];
function setup(overrides={}){
 const elements=new Map();
 const session={access_token:'test-token'};
 const auth={onAuthStateChange(){},getSession:async()=>({data:{session}}),...overrides.auth};
 const ctx=vm.createContext({supabase:{createClient:()=>({auth})},window:{addEventListener(){}},document:{addEventListener(){},getElementById(id){if(!elements.has(id))elements.set(id,{textContent:'',classList:{add(){},remove(){},toggle(){}}});return elements.get(id);}},setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,15)),clearTimeout,setInterval:()=>1,clearInterval(){},AbortController,fetch:overrides.fetch||(()=>new Promise(()=>{}))});
 vm.runInContext(script,ctx);vm.runInContext('render=()=>{}',ctx);
 return {ctx,elements};
}
test('stalled session releases metrics loading and displays an actionable error',async()=>{
 const {ctx,elements}=setup({auth:{getSession:()=>new Promise(()=>{})}});
 await vm.runInContext('loadMetrics()',ctx);
 assert.equal(vm.runInContext('isLoadingMetrics',ctx),false);
 assert.match(elements.get('dashboard-error').textContent,/sessão/);
});
test('stalled response body is aborted and subsequent refresh can succeed',async()=>{
 let signal;
 const {ctx,elements}=setup({fetch:async(_,options)=>{signal=options.signal;return {ok:true,status:200,text:()=>new Promise(()=>{})}}});
 await vm.runInContext('loadMetrics()',ctx);
 assert.equal(signal.aborted,true);
 assert.equal(vm.runInContext('isLoadingMetrics',ctx),false);
 assert.match(elements.get('dashboard-error').textContent,/demorou/);
 ctx.fetch=async()=>({ok:true,status:200,text:async()=>'{"windows":{}}'});
 vm.runInContext('loadPendingReports=async()=>{}',ctx);
 await vm.runInContext('loadMetrics()',ctx);
 assert.equal(elements.get('dashboard-error').textContent,'');
 assert.ok(vm.runInContext('metrics.windows',ctx));
});
test('moderation cannot hold the metrics loading lock',async()=>{
 const {ctx}=setup({fetch:async()=>({ok:true,status:200,text:async()=>'{"windows":{}}'})});
 vm.runInContext('loadPendingReports=()=>new Promise(()=>{})',ctx);
 await vm.runInContext('loadMetrics()',ctx);
 assert.equal(vm.runInContext('isLoadingMetrics',ctx),false);
});
test('initial session failure shows login error instead of an unhandled rejection',async()=>{
 const {ctx,elements}=setup({auth:{getSession:async()=>{throw new Error('offline')}}});
 await vm.runInContext('init()',ctx);
 assert.equal(elements.get('login-error').textContent,'offline');
});
test('expired API session returns to login and releases loading',async()=>{
 const {ctx,elements}=setup({fetch:async()=>({ok:false,status:401,text:async()=>'{"error":"Sessao invalida"}'})});
 await vm.runInContext('loadMetrics()',ctx);
 assert.equal(vm.runInContext('currentSession',ctx),null);
 assert.equal(vm.runInContext('isLoadingMetrics',ctx),false);
 assert.match(elements.get('login-error').textContent,/expirou/);
});
