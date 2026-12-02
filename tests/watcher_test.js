// 감시기(tools/watcher.gs) 분기 검사: node tests/watcher_test.js
const fs=require('fs'); const src=fs.readFileSync('/home/claude/airborn/tools/watcher.gs','utf8');
function run(sc){ const props={...sc.props}; const calls=[];
  const ctx={ PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>props[k]=v})},
    UrlFetchApp:{fetch:(u,o)=>{calls.push(u); if(u.includes('meta/changes')) return R(sc.meta[0],sc.meta[1]); if(u.includes('build.json')) return R(sc.build[0],sc.build[1]); if(u.includes('dispatches')) return R(sc.gh,''); }},
    ScriptApp:{}, console:{log:()=>{}}, Date };
  function R(code,body){return {getResponseCode:()=>code,getContentText:()=>typeof body==='string'?body:JSON.stringify(body)};}
  const f=new Function(...Object.keys(ctx), src+'\nreturn check();'); const out=f(...Object.values(ctx));
  return {out, dispatched: calls.some(u=>u.includes('dispatches')), props}; }
const meta=t=>[200,{fields:{at:{timestampValue:t}}}];
const T='2026-12-03T01:05:00.123456Z', ms=Date.parse('2026-12-03T01:05:00.123Z');
const cases={
 upToDate: run({props:{GITHUB_TOKEN:'x'},meta:meta(T),build:[200,{changeAtMs:ms}],gh:204}),
 pending: run({props:{GITHUB_TOKEN:'x'},meta:meta(T),build:[200,{changeAtMs:ms-60000}],gh:204}),
 oldBuildJson: run({props:{GITHUB_TOKEN:'x'},meta:meta(T),build:[200,{sig:'a'}],gh:204}),
 waiting: run({props:{GITHUB_TOKEN:'x',LAST_DISPATCH:String(Date.now()-5*60000)},meta:meta(T),build:[200,{changeAtMs:0}],gh:204}),
 retryAfter12: run({props:{GITHUB_TOKEN:'x',LAST_DISPATCH:String(Date.now()-13*60000)},meta:meta(T),build:[200,{changeAtMs:0}],gh:204}),
 noToken: run({props:{},meta:meta(T),build:[200,{changeAtMs:0}],gh:204}),
 ghError: run({props:{GITHUB_TOKEN:'x'},meta:meta(T),build:[200,{changeAtMs:0}],gh:401}),
 dailyCap: run({props:{GITHUB_TOKEN:'x',DAY:new Date().toISOString().slice(0,10),DAY_COUNT:'40'},meta:meta(T),build:[200,{changeAtMs:0}],gh:204}),
 newDayResets: run({props:{GITHUB_TOKEN:'x',DAY:'2000-01-01',DAY_COUNT:'40'},meta:meta(T),build:[200,{changeAtMs:0}],gh:204}),
 badJson: run({props:{GITHUB_TOKEN:'x'},meta:[200,{}],build:[200,{}],gh:204}),
 noMeta: run({props:{GITHUB_TOKEN:'x'},meta:[404,''],build:[200,{}],gh:204}),
};
const want = { upToDate: [false, '반영 완료'], pending: [true, '빌드 요청함'], oldBuildJson: [true, '빌드 요청함'], waiting: [false, '빌드 대기 중'],
  retryAfter12: [true, '빌드 요청함'], noToken: [false, 'GITHUB_TOKEN 없음'], ghError: [true, 'GitHub 응답 401'], noMeta: [false, '변경 기록 없음'],
  dailyCap: [false, '상한'], newDayResets: [true, '빌드 요청함'], badJson: [false, '형식 이상'] };
let fail = 0;
for (const [k, v] of Object.entries(cases)) {
  const [d, msg] = want[k], ok = v.dispatched === d && v.out.includes(msg);
  if (!ok) fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + k.padEnd(14), String(v.dispatched).padEnd(6), v.out.slice(0, 60));
}
if (cases.ghError.props.LAST_DISPATCH) { fail++; console.log('FAIL ghError should not mark dispatch'); }
if (cases.newDayResets.props.DAY_COUNT !== '1') { fail++; console.log('FAIL day counter reset'); }
console.log(`${Object.keys(cases).length - fail}/${Object.keys(cases).length} passed`);
process.exit(fail ? 1 : 0);
