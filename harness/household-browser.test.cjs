// Launches a production Next build and throwaway Chromium profile against fixture-only HTTP data.
// Usage: node harness/household-browser.test.cjs [Chrome-or-Edge.exe]
const assert = require("node:assert/strict");
const {spawn} = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const chrome = process.argv[2] || path.join(process.env.ProgramFiles || "", "Google", "Chrome", "Application", "chrome.exe");
const profile = fs.mkdtempSync(path.join(os.tmpdir(),"household-web-smoke-"));
const listen = server => new Promise(resolve => server.listen(0,"127.0.0.1",() => resolve(server.address().port)));
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
async function eventually(fn,reason){
 for(let i=0;i<100;i++){try{const result=await fn();if(result)return result;}catch{}await sleep(150);}
 throw Error("Timed out: "+reason);
}
const date = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const methods = [
 {id:1,name:"테스트 은행 계좌",type:"BANK",issuerCode:null,last4:null,activeYn:"Y",displayOrder:1},
 {id:2,name:"테스트 전자지갑",type:"WALLET",activeYn:"Y",displayOrder:2},
];
let pending = [{id:"71",title:"테스트 자동 입금",amount:25000,date,last4:"007",issuerCode:"KB_BANK",type:"TRANSFER",methodKind:"BANK",reason:"AMBIGUOUS"}];
let entries = [];
let id = 20;
const calls = [];
const access = "A".repeat(43);
const refresh = "B".repeat(43);
function json(res,status,body){
 res.writeHead(status,{"Content-Type":"application/json"});res.end(status===204?undefined:JSON.stringify(body));
}
const app = "/api/household-app";
const fixture = http.createServer(async(req,res)=>{
 const body=JSON.parse(await Array.fromAsync(req).then(parts=>Buffer.concat(parts).toString()||"{}"));
 const url=new URL(req.url,"http://127.0.0.1");
 if(url.pathname===app+"/auth/google"&&req.method==="POST")return json(res,200,{accessToken:access,refreshToken:refresh});
 if(req.headers.authorization!=="Bearer "+access)return json(res,401,{});
 calls.push({path:url.pathname,method:req.method,body});
 if(url.pathname===app+"/web"&&req.method==="GET")return json(res,200,{month:url.searchParams.get("month"),methods,entries,pending,categories:{FOOD:"외식"}});
 if(url.pathname===app+"/imports/71/resolve"&&req.method==="POST"){
  if(body.bindHint){methods[0].issuerCode="KB_BANK";methods[0].last4="007";}
  pending=[];entries.push({id:++id,methodId:Number(body.methodId),type:body.reviewedType,date:body.date,description:body.title,amount:body.amount,businessYn:"N",cashFlow:"IN",cashDate:body.date});return json(res,200,{status:"LINKED"});
 }
 if(url.pathname===app+"/web/methods/1"&&req.method==="PUT"){
  Object.assign(methods[0],body);return json(res,204);
 }
 if(url.pathname===app+"/web/entries"&&req.method==="POST"){
  entries.push({...body,id:++id,businessYn:"N",cashFlow:body.type==="TRANSFER"?"INTERNAL":"OUT",cashDate:body.date});return json(res,201);
 }
 if(url.pathname.startsWith(app+"/web/entries/")){
  const id=Number(url.pathname.split("/").at(-1));
  if(req.method==="PUT"){Object.assign(entries.find(item=>item.id===id),body);return json(res,204);}
  if(req.method==="DELETE"){entries=entries.filter(item=>item.id!==id);return json(res,204);}
 }
 json(res,404,{});
});
const q = s => JSON.stringify(s);
async function cdp(webSocketDebuggerUrl){
 const socket = new WebSocket(webSocketDebuggerUrl); const waiters=new Map(); let counter=0;
 await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
 socket.addEventListener("message",e=>{const result=JSON.parse(e.data);const cb=waiters.get(result.id);if(cb){waiters.delete(result.id);result.error?cb.reject(result.error):cb.resolve(result.result);}});
 return {send(method,params={}){return new Promise((resolve,reject)=>{let id=++counter;waiters.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});},close(){socket.close();}};
}
(async()=>{
 let next, browser, client, pendingClickLog="";
 try{
  assert.ok(fs.existsSync(chrome),"Chromium executable required");
  const backendPort=await listen(fixture);const reserve=http.createServer();const port=await listen(reserve);await new Promise(resolve=>reserve.close(resolve));
  const origin="http://127.0.0.1:"+port;
  next=spawn(process.execPath,["./node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",String(port)],{
   windowsHide:true,env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",HOUSEHOLD_WEB_ORIGIN:origin,HOUSEHOLD_API_BASE:"http://127.0.0.1:"+backendPort+app},stdio:["ignore","pipe","pipe"]});
  let log="";next.stdout.on("data",d=>log+=d);next.stderr.on("data",d=>log+=d);
  await eventually(async()=> (await fetch(origin+"/healthcheck")).ok,"Next boot");
  const anonymous=await fetch(origin+"/work/household",{redirect:"manual"});
  assert.equal(anonymous.status,307);assert.equal(anonymous.headers.get("location"),"/work/household/login");
  const login=await fetch(origin+"/api/household-web/login",{method:"POST",headers:{"Content-Type":"application/json","Origin":origin,"Sec-Fetch-Site":"same-origin"},body:'{"idToken":"a.b.c"}'});
  assert.equal(login.status,204,await login.text());
  browser=spawn(chrome,["--headless=new","--disable-gpu","--disable-extensions","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:"ignore"});
  const dev=await eventually(()=>{const file=path.join(profile,"DevToolsActivePort");if(fs.existsSync(file))return fs.readFileSync(file,"utf8").split(/\r?\n/)[0];},"headless Chromium boot");
  const target=await eventually(async()=> (await (await fetch("http://127.0.0.1:"+dev+"/json/list")).json()).find(x=>x.type==="page"),"page target");
  client=await cdp(target.webSocketDebuggerUrl);await client.send("Network.enable");
  for(const line of login.headers.getSetCookie()){
   const [pair]=line.split(";");const [name,value]=pair.split("=");
   const cookie=await client.send("Network.setCookie",{url:origin,name,value,path:"/",httpOnly:true,secure:true});assert.ok(cookie.success);
  }
  await client.send("Page.navigate",{url:origin+"/work/household"});
  async function evalPage(expression){const res=await client.send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(res.exceptionDetails)throw Error(JSON.stringify(res.exceptionDetails));return res.result.value;}
  const btn = label => 'Array.from(document.querySelectorAll("button")).find(e=>e.getClientRects().length&&e.textContent.includes('+q(label)+'))';
  const click = async label => {
   pendingClickLog=label;
   await eventually(()=>evalPage('(()=>{const e='+btn(label)+';if(e&&!e.disabled){e.click();return true}return false})()'),"visible button "+label);
  };
  const form=()=> 'document.querySelector("dialog[open] form")';
  async function input(name,val){
   const selector = name.startsWith("#") ? name.slice(1) : '[name="'+name+'"]';
   assert.ok(await evalPage('(()=>{const e='+form()+'?.querySelector('+q(selector)+');if(!e)return false;const p=Object.getPrototypeOf(e);Object.getOwnPropertyDescriptor(p,"value").set.call(e,'+q(val)+');e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));return true})()'),"input "+name);
  }
  async function textShown(expected){await eventually(()=>evalPage("document.body.innerText.includes("+q(expected)+")"),"text "+expected);}
  await textShown("확인할 알림 1");
  await click("확인할 알림"); await click("테스트 자동 입금");
  await input("#label select","INCOME");
  await input("#:scope > label > select","1");
  assert.ok(await evalPage('(()=>{const e=Array.from(document.querySelectorAll("dialog[open] label")).find(e=>e.textContent.includes("이 금융사와 끝자리를"));if(!e)return false;e.querySelector("input").click();return true})()'));
  await click("거래 등록"); await eventually(()=>calls.some(item=>item.path.endsWith("/imports/71/resolve")),"shared review");
  const resolved=calls.find(item=>item.path.endsWith("/imports/71/resolve"));
  assert.equal(resolved.body.reviewedType,"INCOME");assert.equal(resolved.body.methodId,"1");assert.equal(resolved.body.amount,25000);assert.equal(resolved.body.bindHint,true);
  await textShown("확인할 알림이 없어요.");
  await click("계좌·카드 관리"); await click("테스트 은행 계좌");
  await input("name","변경한 통장"); await click("결제수단 저장");
  await eventually(()=>calls.some(item=>item.path.endsWith("/methods/1")&&item.method==="PUT"),"alias update");
  assert.equal(methods[0].last4,"007"); assert.equal(methods[0].name,"변경한 통장");
  await click("월별 사용 내역"); await click("+ 내역 등록");
  await input("#label select","TRANSFER");await input("methodId","1");
  await input("#label:nth-of-type(2) > select","2");
  await input("description","테스트 충전"); await input("amount","12000");
  await click("내역 저장"); await eventually(()=>entries.some(item=>item.type==="TRANSFER"),"transfer saved");
  const transfer=entries.find(item=>item.type==="TRANSFER");assert.equal(transfer.toMethodId,2);assert.equal(transfer.amount,12000);
  await click("전체 리스트 보기"); await click("테스트 충전");
  await input("description","수정한 충전");await click("수정 저장");
  await eventually(()=>transfer.description==="수정한 충전","edit saved");
  await click("수정한 충전");await click("내역 삭제");await click("삭제 확정");
  await eventually(()=>!entries.some(item=>item.type==="TRANSFER"),"delete saved");
  for(const width of [320,390,1280]){
   await client.send("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:false});
   await sleep(300);
   assert.ok(await evalPage("document.documentElement.scrollWidth <= innerWidth + 1"),"no horizontal overflow at "+width);
  }
  console.log("PASS: secured Next entry and review, alias, transfer creation/edit/deletion at browser viewport widths 320/390/1280.");
 }catch(e){console.error("Last action:",pendingClickLog);throw e;}
 finally{client?.close();browser?.kill();next?.kill();fixture.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});