"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const crypto=require("node:crypto");
const {normalize,items,loadEvents}=require("../api.js");
const {createServer}=require("../server.cjs");
const fixture=require("../events.example.json");
const baseUrl="https://front.example.test/atlas/";
const ok=body=>({ok:true,status:200,json:async()=>body});

test("fixture: 15 lignes, neuf événements, 0 % conservé",()=>{
  const {records,kinds}=normalize(fixture);
  assert.equal(records.length,15);
  assert.equal(new Set(records.map(r=>r.n)).size,9);
  assert.equal(records.find(r=>r.n==="EVT-008"&&r.holder==="Atlas Holding").pct,0);
  assert.equal(kinds["Camille Martin"],"Personne physique");
});
test("champs configurables imbriqués, date, virgule et code de méthode",()=>{
  const r=normalize([{operation:{id:5,date:"12/07/2024",name:"Cession"},a:{name:"Holding A"},b:{name:"Société B"},pc:"12,5 %",mc:"MEE"}],{fields:{number:"operation.id",date:"operation.date",type:"operation.name",holder:"a.name",held:"b.name",percentage:"pc",method:"mc"}}).records[0];
  assert.deepEqual([r.n,r.date,r.type,r.holder,r.held,r.pct,r.method],["5","2024-07-12","Cession","Holding A","Société B",12.5,"Mise en équivalence"]);
});
test("validation API : pourcentage, date et doublons",()=>{
  assert.throws(()=>normalize([{...fixture[0],pourcentage_detention:""}]),/pourcentage/);
  assert.throws(()=>normalize([{...fixture[0],pourcentage_detention:101}]),/0–100/);
  assert.throws(()=>normalize([{...fixture[0],date_evenement:"2026-02-31"}]),/date/);
  assert.throws(()=>normalize([fixture[0],fixture[0]]),/dupliquée/);
  assert.throws(()=>normalize([{...fixture[0],entite_detenue:fixture[0].entite_detentrice}]),/détenir elle-même/);
});
test("tableau racine et enveloppes JSON",()=>{
  assert.equal(items(fixture).length,15);
  assert.equal(items({data:fixture}).length,15);
  assert.equal(items({data:{items:fixture}},{itemsPath:"data.items"}).length,15);
  assert.throws(()=>items({data:{}}),/tableau/);
  assert.throws(()=>items({data:fixture},{itemsPath:"result"}),/tableau/);
});
test("requête GET, URL relative, Bearer et pagination",async()=>{
  const calls=[];
  const result=await loadEvents({endpoint:"./api/evenements",baseUrl,token:"test-only",config:{itemsPath:"data",nextPath:"links.next"},fetchImpl:async(url,opts)=>{
    calls.push({url,opts});
    return calls.length===1?ok({data:fixture.slice(0,7),links:{next:"?page=2"}}):ok({data:fixture.slice(7),links:{next:null}});
  }});
  assert.equal(result.records.length,15);
  assert.equal(result.pages,2);
  assert.equal(calls[0].url,"https://front.example.test/atlas/api/evenements");
  assert.equal(calls[1].url,"https://front.example.test/atlas/api/evenements?page=2");
  assert.equal(calls[0].opts.method,"GET");
  assert.equal(calls[0].opts.headers.Accept,"application/json");
  assert.equal(calls[0].opts.headers.Authorization,"Bearer test-only");
  assert.equal(calls[0].opts.credentials,"omit");
});
test("gestion des erreurs HTTP, JSON, pagination et sécurité du jeton",async()=>{
  await assert.rejects(loadEvents({endpoint:"./api/evenements",baseUrl,fetchImpl:async()=>({ok:false,status:401})}),/HTTP 401/);
  await assert.rejects(loadEvents({endpoint:"./api/evenements",baseUrl,fetchImpl:async()=>({ok:true,json:async()=>{throw Error("bad json");}})}),/JSON valide/);
  await assert.rejects(loadEvents({endpoint:"http://api.example.test/events",baseUrl,token:"test",fetchImpl:async()=>ok(fixture)}),/HTTPS/);
  await assert.rejects(loadEvents({endpoint:"./api/evenements",baseUrl,config:{nextPath:"next"},fetchImpl:async()=>ok({data:fixture.slice(0,1),next:"https://another.example.test/events"})}),/même domaine/);
  await assert.rejects(loadEvents({endpoint:"./api/evenements",baseUrl,config:{nextPath:"next"},fetchImpl:async()=>ok({data:fixture.slice(0,1),next:"./evenements"})}),/circulaire/);
});
test("moteur chronologique : état après chaque opération, cession et 100 %",()=>{
  const source=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
  const prefix=source.split("function persist(msg=")[0];
  const code=prefix+[
    "records=apiFixture; const snapshots=[];const links=new Map();",
    "for(const event of group(records)){for(const r of event.rows){const k=pair(r.holder,r.held);if(r.pct===0)links.delete(k);else links.set(k,r);}snapshots.push([event.n,links.size]);}",
    "globalThis.result={validation:validate(records),snapshots,final:[...links.values()],bad:validate([...records,row('EVT-010','2026-11-01','Acquisition','Nova Invest','Studio Nacre',90,'Intégration globale')])};",
    "})();"
  ].join("\n");
  const context={window:{d3:{},ATLAS_CONFIG:{}},document:{getElementById:()=>null},localStorage:{getItem:()=>null},crypto:crypto.webcrypto,apiFixture:normalize(fixture).records,console};
  vm.runInNewContext(code,context);
  assert.equal(context.result.validation,null);
  assert.equal(context.result.snapshots.length,9);
  assert.equal(context.result.final.length,9);
  assert.equal(context.result.final.find(r=>r.held==="Studio Nacre"&&r.holder==="Atlas Holding").pct,55);
  assert.equal(context.result.final.some(r=>r.held==="Horizon Conseil"&&r.holder==="Atlas Holding"),false);
  assert.match(context.result.bad,/dépassent 100/);
});
test("serveur de démo : route REST et fichiers statiques",async(t)=>{
  const server=createServer();
  try {
    await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  }catch(error){if(["EACCES","EPERM"].includes(error.code)){t.skip("Sockets locaux interdits dans cet environnement");return;}throw error;}
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const endpoint="http://127.0.0.1:"+server.address().port;
  const result=await loadEvents({endpoint:endpoint+"/api/evenements"});
  assert.equal(result.records.length,15);
  const html=await fetch(endpoint+"/").then(r=>r.text());
  assert.match(html,/api-config\.js/);
  assert.match(html,/dataSource/);
  const d3=await fetch(endpoint+"/d3.min.js");
  assert.equal(d3.status,200);
  assert.match(await d3.text(),/d3js\.org v7\.9\.0/);
  const post=await fetch(endpoint+"/api/evenements",{method:"POST"});
  assert.equal(post.status,405);
});
