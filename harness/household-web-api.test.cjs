const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/pages/api/household-web/[...route].ts"),"utf8");
const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const origin = "https://my.xodud1202.kro.kr";
const idToken = "a.b.c";
const accessToken = "A".repeat(43);
const refreshToken = "R".repeat(43);
const access = "__Host-household_access";
const refresh = "__Host-household_refresh";
function fixture(fetch){
  const exports={};
  vm.runInNewContext(js,{exports,process:{env:{NODE_ENV:"production"}},fetch,AbortSignal});
  return exports.default;
}
async function invoke(handler,{route,method="GET",headers={},cookies={},body={},query={}}){
  const res={headers:{},statusCode:0,setHeader(k,v){this.headers[k]=v;},
    status(code){this.statusCode=code;return this;},json(v){this.body=v;return this;},end(){return this;}};
  await handler({query:{route:route.split("/"),...query},method,headers,cookies,body},res);
  return res;
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
const sameOrigin={"origin":origin,"content-type":"application/json","sec-fetch-site":"same-origin"};

test("login forbids cross-site requests and keeps real session tokens in HttpOnly cookies only",async()=>{
  const calls=[];
  const handler=fixture(async(url,options)=>{calls.push([url,options]);return json({accessToken,refreshToken, user:{id:"1"}});});
  const csrf=await invoke(handler,{route:"login",method:"POST",headers:{...sameOrigin,origin:"https://evil.example"},body:{idToken}});
  assert.equal(csrf.statusCode,403);assert.equal(calls.length,0);
  const login=await invoke(handler,{route:"login",method:"POST",headers:sameOrigin,body:{idToken}});
  assert.equal(login.statusCode,204);assert.equal(login.body,undefined);assert.equal(calls.length,1);
  assert.match(calls[0][0],/\/api\/household-app\/auth\/google$/);
  assert.match(login.headers["Set-Cookie"][0],/^__Host-household_access=.*HttpOnly.*SameSite=Lax.*Secure/);
  assert.match(login.headers["Set-Cookie"][1],/^__Host-household_refresh=.*HttpOnly.*SameSite=Lax.*Secure/);
  assert.equal(login.headers["Cache-Control"],"private, no-store");
});
test("guards the read route and keeps account selection solely on the validated token",async()=>{
  const calls=[];
  const handler=fixture(async(url,options)=>{calls.push([url,options]);return json({month:"202612",entries:[]});});
  assert.equal((await invoke(handler,{route:"month",query:{month:"202612"}})).statusCode,401);
  assert.equal(calls.length,0);
  const result=await invoke(handler,{route:"month",query:{month:"202612",userId:"2"},cookies:{[access]:accessToken}});
  assert.equal(result.statusCode,200);
  assert.match(calls[0][0],/\/api\/household-app\/web\?month=202612$/);
  assert.equal(calls[0][1].headers.Authorization,"Bearer "+accessToken);
});
test("expired access can refresh and retry once; unsupported paths never reach Spring",async()=>{
  const calls=[];
  const handler=fixture(async(url,options)=>{calls.push([url,options]);return calls.length===1?json({},401):
    calls.length===2?json({accessToken,refreshToken}):new Response(null,{status:204});});
  const result=await invoke(handler,{route:"entries/1",method:"DELETE",headers:sameOrigin,cookies:{[access]:accessToken,[refresh]:refreshToken}});
  assert.equal(result.statusCode,204);assert.equal(calls.length,3);assert.match(calls[1][0],/\/auth\/refresh$/);
  assert.equal(JSON.parse(calls[1][1].body).refreshToken,refreshToken);
  assert.equal((await invoke(handler,{route:"auth/refresh",method:"POST",headers:sameOrigin,cookies:{[refresh]:refreshToken}})).statusCode,404);
  assert.equal(calls.length,3);
});

test("default funding is same-origin, account-scoped, and returns backfill count",async()=>{
  const calls=[];
  const handler=fixture(async(url,options)=>{calls.push([url,options]);return json({method:{id:9,defaultFundingMethodId:3},updatedCount:1});});
  const re={route:"methods/9/default-funding",method:"PATCH",headers:sameOrigin,body:{fundingMethodId:"3",applyToExisting:true}};
  assert.equal((await invoke(handler,{...re,headers:{...sameOrigin,origin:"https://evil.example"}})).statusCode,403);
  assert.equal((await invoke(handler,re)).statusCode,401);
  assert.equal((await invoke(handler,{...re,route:"methods/nope/default-funding",cookies:{[access]:accessToken}})).statusCode,404);
  const result=await invoke(handler,{...re,cookies:{[access]:accessToken}});
  assert.equal(calls.length,1);
  assert.equal(calls[0][1].method,"PATCH");
  assert.match(calls[0][0],/\/web\/methods\/9\/default-funding$/);
  assert.deepEqual(JSON.parse(calls[0][1].body),re.body);
  assert.equal(result.statusCode,200);
  assert.equal(result.body.updatedCount,1);
});
test("web review shares the authenticated app import resolver and forbids arbitrary forwarding",async()=>{
 const calls=[];
 const handler=fixture(async(url,options)=>{calls.push([url,options]);return json({status:"LINKED"});});
 const req={route:"imports/21/resolve",method:"POST",headers:sameOrigin,cookies:{[access]:accessToken},body:{methodId:"8",reviewedType:"TRANSFER",toMethodId:"4",title:"확인한 이동",date:"2026-12-16",amount:1000}};
 assert.equal((await invoke(handler,{...req,route:"imports",method:"POST"})).statusCode,404);
 assert.equal((await invoke(handler,{...req,route:"imports/0/resolve"})).statusCode,404);
 assert.equal((await invoke(handler,{...req,headers:{...sameOrigin,origin:"https://else.example"}})).statusCode,403);
 assert.equal((await invoke(handler,{...req,cookies:{}})).statusCode,401);
 assert.equal((await invoke(handler,req)).statusCode,200);
 assert.equal(calls.length,1);
 assert.match(calls[0][0],/\/api\/household-app\/imports\/21\/resolve$/);
 assert.equal(calls[0][1].headers.Authorization,"Bearer "+accessToken);
 assert.deepEqual(JSON.parse(calls[0][1].body),req.body);
});
test("masked alias and transfer fields survive the compatible web routes",async()=>{
 const calls=[];
 const handler=fixture(async(url,options)=>{calls.push([url,options]);return new Response(null,{status:204});});
 const base={headers:sameOrigin,cookies:{[access]:accessToken}};
 const edits=[
  {route:"methods/3",method:"PUT",body:{name:"급여 통장",type:"BANK",issuerCode:"KB_BANK",last4:"007"}},
  {route:"entries/9",method:"PUT",body:{methodId:3,type:"TRANSFER",date:"2026-12-16",description:"충전",amount:2000,toMethodId:5}},
 ];
 for(const item of edits) assert.equal((await invoke(handler,{...base,...item})).statusCode,204);
 assert.deepEqual(calls.map(([url,options])=>[url.split("/web/")[1],JSON.parse(options.body)]),edits.map(item=>[item.route,item.body]));
});
