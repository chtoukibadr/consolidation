"use strict";
(() => {
const $ = id => document.getElementById(id);
const d3 = window.d3;
if (!d3) { $("graphHelp").textContent="La bibliothèque D3.js n’a pas pu être chargée."; return; }
const kinds = ["Personne physique","Holding","Société opérationnelle","Immobilier","Investisseur externe"];
const colors = {"Personne physique":"#ba662f","Holding":"#174e83","Société opérationnelle":"#107568","Immobilier":"#7551a5","Investisseur externe":"#66798f"};
const initials = {"Personne physique":"P","Holding":"H","Société opérationnelle":"S","Immobilier":"I","Investisseur externe":"E"};
const methods = ["Intégration globale","Mise en équivalence","Intégration proportionnelle","Hors périmètre","Non applicable"];
const types = ["Création","Acquisition","Apport de titres","Augmentation de capital","Cession","Dilution","Réorganisation","Autre"];
const shortMethod = {"Intégration globale":"IG","Mise en équivalence":"MEE","Intégration proportionnelle":"IP","Hors périmètre":"HP","Non applicable":"—"};
const abbreviation = value => Object.prototype.hasOwnProperty.call(shortMethod,value) ? shortMethod[value] : String(value).slice(0,8);
const seedKinds = {"Camille Martin":"Personne physique","Atlas Holding":"Holding","Nova Invest":"Investisseur externe","Orion Digital":"Société opérationnelle","Horizon Conseil":"Société opérationnelle","Atlas Immobilier":"Holding","SCI Rivage":"Immobilier","Lumen Ventures":"Investisseur externe","Studio Nacre":"Société opérationnelle"};
const row = (n,date,type,holder,held,pct,method) => ({id:crypto.randomUUID?.() || Math.random().toString(36).slice(2),n,date,type,holder,held,pct,method});
const seed = () => [
row("EVT-001","2021-01-15","Création","Camille Martin","Atlas Holding",100,"Non applicable"),
row("EVT-002","2021-06-02","Création","Atlas Holding","Orion Digital",100,"Intégration globale"),
row("EVT-003","2022-03-10","Acquisition","Atlas Holding","Horizon Conseil",65,"Intégration globale"),
row("EVT-003","2022-03-10","Acquisition","Nova Invest","Horizon Conseil",35,"Hors périmètre"),
row("EVT-004","2023-02-01","Création","Atlas Holding","Atlas Immobilier",100,"Intégration globale"),
row("EVT-005","2023-04-20","Acquisition","Atlas Immobilier","SCI Rivage",80,"Intégration globale"),
row("EVT-005","2023-04-20","Acquisition","Camille Martin","SCI Rivage",20,"Non applicable"),
row("EVT-006","2024-07-12","Augmentation de capital","Atlas Holding","Orion Digital",75,"Intégration globale"),
row("EVT-006","2024-07-12","Augmentation de capital","Nova Invest","Orion Digital",25,"Hors périmètre"),
row("EVT-007","2025-03-14","Acquisition","Atlas Holding","Studio Nacre",30,"Mise en équivalence"),
row("EVT-007","2025-03-14","Acquisition","Lumen Ventures","Studio Nacre",70,"Intégration globale"),
row("EVT-008","2026-02-18","Cession","Atlas Holding","Horizon Conseil",0,"Hors périmètre"),
row("EVT-008","2026-02-18","Cession","Nova Invest","Horizon Conseil",100,"Intégration globale"),
row("EVT-009","2026-10-28","Acquisition","Atlas Holding","Studio Nacre",55,"Intégration globale"),
row("EVT-009","2026-10-28","Cession","Lumen Ventures","Studio Nacre",45,"Mise en équivalence")
];
const key = "atlas-capitalistique-registre-v1";
let records=seed(), entityKinds=Object.assign(Object.create(null),seedKinds), editingId=null, index=0, events=[], activeLinks=[], activeNodes=[], selected=null, playback=null;
const config = window.ATLAS_CONFIG || {};
const restConfig = config.rest || {};
let sourceMode="demo", pendingRequest=null, sourceEpoch=0;
function getSaved(){try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}}
const fmtDate = date => date ? new Date(date+"T12:00:00").toLocaleDateString("fr-FR",{day:"numeric",month:"short",year:"numeric"}) : "Avant les opérations";
const fmtPct = pct => new Intl.NumberFormat("fr-FR",{maximumFractionDigits:4}).format(pct)+" %";
const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pair = (a,b) => JSON.stringify([a,b]);
const order = (a,b) => a.date.localeCompare(b.date)||a.n.localeCompare(b.n,"fr",{numeric:true,sensitivity:"base"});
function inferKind(name) { if(/\bholding\b|\bparticipations\b/i.test(name))return "Holding"; if(/\bsci\b|immobilier/i.test(name))return "Immobilier"; if(/invest|venture|capital/i.test(name))return "Investisseur externe";return "Société opérationnelle"; }
function kind(name){return Object.prototype.hasOwnProperty.call(entityKinds,name) && kinds.includes(entityKinds[name]) ? entityKinds[name] : inferKind(name);}
function group(rows) { const result=[];for(const r of [...rows].sort(order)){const last=result.at(-1); if(last && last.n===r.n && last.date===r.date) last.rows.push(r); else result.push({n:r.n,date:r.date,rows:[r]});}return result;}
function validate(rows) {
 const eventDates=new Map(),eventPairs=new Set(), links=new Map();
 for(const r of rows){
  if(!r.n||!r.date||!r.type||!r.holder||!r.held||!r.method||!Number.isFinite(r.pct)||r.pct<0||r.pct>100) return "Tous les champs sont requis ; la détention doit être comprise entre 0 et 100 %.";
  if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||isNaN(Date.parse(r.date))||new Date(r.date+"T00:00:00Z").toISOString().slice(0,10)!==r.date) return "Date invalide : "+r.date;
  if(r.holder===r.held) return "Une entité ne peut pas se détenir elle-même.";
  if(eventDates.has(r.n)&&eventDates.get(r.n)!==r.date) return r.n+" est déjà utilisé à une autre date.";
  eventDates.set(r.n,r.date);
  const k=JSON.stringify([r.n,r.holder,r.held]); if(eventPairs.has(k))return "La même participation apparaît deux fois dans "+r.n+". Modifiez la ligne existante.";eventPairs.add(k);
 }
 for(const e of group(rows)){
  for(const r of e.rows)links.set(pair(r.holder,r.held),r);
  const totals=new Map();for(const r of links.values()) totals.set(r.held,(totals.get(r.held)||0)+r.pct);
  for(const [held,pct] of totals) if(pct>100.000001)return "Après "+e.n+", les détentions déclarées de "+held+" dépassent 100 % ("+pct.toFixed(2)+" %). Enregistrez les lignes complémentaires dans le même événement.";
 }
 return null;
}
function readDemo(){const saved=getSaved();try{if(saved && Array.isArray(saved.records) && saved.kinds && validate(saved.records)===null){records=saved.records;entityKinds=Object.assign(Object.create(null),seedKinds,saved.kinds);return;}}catch{}records=seed();entityKinds=Object.assign(Object.create(null),seedKinds);}
readDemo();
function persist(msg="Modifications enregistrées dans ce navigateur.") { if(sourceMode!=="demo")return;try{localStorage.setItem(key,JSON.stringify({records,kinds:entityKinds}));$("saveStatus").textContent=msg;}catch{$("saveStatus").textContent="Stockage local indisponible : exportez le CSV pour conserver les données.";} }
function rebuild(target=null){ events=group(records);index=target ? events.findIndex(e=>e.n===target)+1:Math.min(index,events.length);if(index<0)index=events.length;$("timeline").max=events.length;$("timeline").value=index;drawTicks();render();}
function snapshot(){ const links=new Map(); for(const event of events.slice(0,index)){ for(const r of event.rows){const k=pair(r.holder,r.held); if(r.pct===0)links.delete(k);else links.set(k,{...r,key:k,source:r.holder,target:r.held});}}return [...links.values()];}
function render(){
 const event=events[index-1], typesNow=event?[...new Set(event.rows.map(r=>r.type))]:[];
 activeLinks=snapshot();
 const ids=new Set(activeLinks.flatMap(l=>[l.holder,l.held]));
 activeNodes=[...ids].map(id=>({id,kind:kind(id)}));
 $("snapshotDate").textContent=event?fmtDate(event.date):"Avant les opérations";
 $("snapshotEvent").textContent=event?event.n+" · "+typesNow.join(" / "):"Situation initiale";
 $("entityCount").textContent=activeNodes.length;$("linkCount").textContent=activeLinks.length;$("eventCount").textContent=index+" / "+events.length;
 $("timelinePosition").textContent=event?index+" sur "+events.length+" · "+fmtDate(event.date):"Situation initiale";
 $("firstDate").textContent=events.length?fmtDate(events[0].date):"—";$("lastDate").textContent=events.length?fmtDate(events.at(-1).date):"—";
 $("prev").disabled=index===0;$("next").disabled=index===events.length;$("play").disabled=!events.length;$("timeline").disabled=!events.length;$("timeline").value=index;
 $("ticks").querySelectorAll(".tick").forEach((el,i)=>el.classList.toggle("active",i===index));
 $("emptyGraph").hidden=!!activeNodes.length;
 if(selected?.type==="node"&&!ids.has(selected.id))selected=null;
 if(selected?.type==="edge"&&!activeLinks.some(l=>l.key===selected.id))selected=null;
 drawGraph();renderInspector();renderTable();
}
function drawTicks(){const ticks=$("ticks");ticks.replaceChildren();for(let i=0;i<=events.length;i++){const btn=document.createElement("button");btn.type="button";btn.className="tick";btn.style.left=(events.length?i/events.length*100:0)+"%";btn.setAttribute("aria-label",i?events[i-1].n+" "+fmtDate(events[i-1].date):"Avant les opérations");btn.title=btn.getAttribute("aria-label");btn.addEventListener("click",()=>go(i));ticks.append(btn);}}
function go(i,stop=true){if(stop)stopPlay();index=Math.max(0,Math.min(events.length,Number(i)));selected=null;render();}
function stopPlay() { if(playback){clearInterval(playback);playback=null;}$("play").textContent="▶ Lecture";}
$("prev").onclick=()=>go(index-1);$("next").onclick=()=>go(index+1);$("timeline").oninput=e=>go(e.target.value);
$("play").onclick=()=>{ if(playback){stopPlay();return;} if(!events.length)return;if(index===events.length)go(0,false);$("play").textContent="Ⅱ Pause";playback=setInterval(()=>{if(index>=events.length){stopPlay();return;}go(index+1,false);if(index===events.length)stopPlay();},1900);};
const svg=d3.select("#graph"), defs=svg.append("defs");
for(const [id,color] of [["arrow","#9aadc1"],["arrow-active","#2e6e9a"],["arrow-selected","#0c4e86"]]){defs.append("marker").attr("id",id).attr("viewBox","0 -5 10 10").attr("refX",9).attr("refY",0).attr("markerWidth",7).attr("markerHeight",7).attr("orient","auto").append("path").attr("d","M0,-5L10,0L0,5").attr("fill",color);}
const viewport=svg.append("g"),edgeGroup=viewport.append("g"),labelGroup=viewport.append("g"),nodeGroup=viewport.append("g");
let w=720,h=470,previous=new Map(),nodes=[],links=[],edgeSelection,labelSelection,nodeSelection;
const sim=d3.forceSimulation().force("link",d3.forceLink().id(d=>d.id).distance(155).strength(.52)).force("charge",d3.forceManyBody().strength(-600)).force("collide",d3.forceCollide().radius(62).strength(.9).iterations(3)).velocityDecay(.43).on("tick",ticked).stop();
const zoom=d3.zoom().scaleExtent([.35,3.8]).on("zoom",e=>viewport.attr("transform",e.transform));
svg.call(zoom).on("dblclick.zoom",null).on("click",e=>{if(e.target===svg.node()){selected=null;updateSelection();renderInspector();}});
$("zoomIn").onclick=()=>svg.transition().duration(180).call(zoom.scaleBy,1.25);
$("zoomOut").onclick=()=>svg.transition().duration(180).call(zoom.scaleBy,.8);
$("resetView").onclick=()=>{svg.transition().duration(200).call(zoom.transform,d3.zoomIdentity);for(const n of nodes){n.fx=null;n.fy=null;n.x=n.tx;n.y=n.ty;n.vx=0;n.vy=0;}sim.alpha(.85).restart();};
function layer(k){return k==="Personne physique"||k==="Investisseur externe"?0:k==="Holding"?1:2;}
function calculateTargets(arr){ const layers=d3.group(arr,d=>layer(d.kind));for(const [level,items] of layers){items.sort((a,b)=>a.id.localeCompare(b.id,"fr"));for(let i=0;i<items.length;i++){items[i].tx=w*(i+1)/(items.length+1);items[i].ty=(.16+level*.33)*h;}} }
const drag=d3.drag().container(viewport.node()).on("start",(e,d)=>{if(!e.active)sim.alphaTarget(.18).restart();d.fx=d.x;d.fy=d.y;}).on("drag",(e,d)=>{d.fx=Math.max(28,Math.min(w-28,e.x));d.fy=Math.max(28,Math.min(h-45,e.y));}).on("end",(e,d)=>{if(!e.active)sim.alphaTarget(0);d.fx=null;d.fy=null;});
function drawGraph(){
 const event=events[index-1];const changed=new Set(event?event.rows.map(r=>pair(r.holder,r.held)):[]);
 const box=$("graphWrap").getBoundingClientRect();w=Math.max(340,box.width);h=Math.max(380,box.height);svg.attr("viewBox",[0,0,w,h]);
 const old=previous;nodes=activeNodes.map(d=>({...d,...(old.get(d.id)?{x:old.get(d.id).x,y:old.get(d.id).y,vx:old.get(d.id).vx||0,vy:old.get(d.id).vy||0}:{}),r:d.kind==="Holding"?31:26}));calculateTargets(nodes);
 for(const d of nodes){if(!Number.isFinite(d.x)){d.x=d.tx;d.y=d.ty;}}
 previous=new Map(nodes.map(n=>[n.id,n]));
 links=activeLinks.map(l=>({...l,active:changed.has(l.key)}));
 sim.nodes(nodes).force("x",d3.forceX(d=>d.tx).strength(.23)).force("y",d3.forceY(d=>d.ty).strength(.5));sim.force("link").links(links).distance(w<550?115:150);
 edgeSelection=edgeGroup.selectAll("g.edge").data(links,d=>d.key).join(enter=>{const g=enter.append("g").attr("class","edge");g.append("path").attr("class","edge-line");g.append("path").attr("class","edge-hit");g.append("title");return g;});
 edgeSelection.select("title").text(d=>d.holder+" détient "+fmtPct(d.pct)+" de "+d.held+" · "+d.method);
 edgeSelection.select(".edge-hit").on("click",(e,d)=>{e.stopPropagation();selected={type:"edge",id:d.key};updateSelection();renderInspector();});
 labelSelection=labelGroup.selectAll("g.edge-label").data(links,d=>d.key).join(enter=>{const g=enter.append("g").attr("class","edge-label").attr("tabindex",0).attr("role","button");g.append("rect").attr("height",23).attr("rx",6).attr("y",-11.5);g.append("text").attr("y",.5);return g;});
 labelSelection.attr("aria-label",d=>d.holder+" détient "+fmtPct(d.pct)+" de "+d.held).on("click",(e,d)=>{e.stopPropagation();selected={type:"edge",id:d.key};updateSelection();renderInspector();}).on("keydown",(e,d)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();selected={type:"edge",id:d.key};updateSelection();renderInspector();}});
 labelSelection.select("text").text(d=>fmtPct(d.pct)+" · "+abbreviation(d.method));
 labelSelection.each(function(){const g=d3.select(this),width=g.select("text").node().getComputedTextLength()+14;g.select("rect").attr("width",width).attr("x",-width/2);});
 nodeSelection=nodeGroup.selectAll("g.node").data(nodes,d=>d.id).join(enter=>{const g=enter.append("g").attr("class","node").attr("tabindex",0).attr("role","button");g.append("circle").attr("class","main-circle");g.append("text").attr("class","node-icon");g.append("text").attr("class","node-name");g.append("text").attr("class","node-kind");g.append("title");return g;});
 nodeSelection.attr("aria-label",d=>d.id+", "+d.kind).call(drag).on("click",(e,d)=>{if(e.defaultPrevented)return;e.stopPropagation();selected={type:"node",id:d.id};updateSelection();renderInspector();}).on("keydown",(e,d)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();selected={type:"node",id:d.id};updateSelection();renderInspector();}});
 nodeSelection.select(".main-circle").attr("r",d=>d.r).attr("fill",d=>colors[d.kind]||colors["Société opérationnelle"]);nodeSelection.select(".node-icon").text(d=>initials[d.kind]||"S");nodeSelection.select(".node-name").attr("y",d=>d.r+15).text(d=>d.id.length>24?d.id.slice(0,23)+"…":d.id);nodeSelection.select(".node-kind").attr("y",d=>d.r+29).text(d=>d.kind==="Société opérationnelle"?"Opérationnelle":d.kind==="Personne physique"?"Personne":d.kind==="Investisseur externe"?"Investisseur":d.kind);nodeSelection.select("title").text(d=>d.id+" · "+d.kind);
 updateSelection();ticked();if(nodes.length)sim.alpha(.73).restart();else sim.stop();
}
function updateSelection(){if(!nodeSelection)return;nodeSelection.classed("selected",d=>selected?.type==="node"&&selected.id===d.id);const isSel=d=>selected?.type==="edge"&&selected.id===d.key||selected?.type==="node"&&(selected.id===d.holder||selected.id===d.held);edgeSelection.select(".edge-line").classed("selected",isSel).classed("active",d=>d.active).attr("marker-end",d=>"url(#"+(isSel(d)?"arrow-selected":d.active?"arrow-active":"arrow")+")");labelSelection.classed("selected",isSel).classed("active",d=>d.active);}
function ticked(){if(!nodeSelection)return;for(const d of nodes){d.x=Math.max(65,Math.min(w-65,d.x));d.y=Math.max(42,Math.min(h-72,d.y));}nodeSelection.attr("transform",d=>"translate("+d.x+","+d.y+")");
 const endpoints=d=>{const dx=d.target.x-d.source.x,dy=d.target.y-d.source.y,len=Math.hypot(dx,dy)||1;return [d.source.x+dx/len*(d.source.r+2),d.source.y+dy/len*(d.source.r+2),d.target.x-dx/len*(d.target.r+5),d.target.y-dy/len*(d.target.r+5)];};
 edgeSelection.each(function(d){const [x1,y1,x2,y2]=endpoints(d),path="M"+x1+","+y1+" L"+x2+","+y2;d3.select(this).selectAll("path").attr("d",path);});
 labelSelection.attr("transform",d=>{const [x1,y1,x2,y2]=endpoints(d);return "translate("+((x1+x2)/2)+","+((y1+y2)/2)+")";});
}
let resizeTimer;new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(Math.abs($("graphWrap").clientWidth-w)>3){drawGraph();}},100);}).observe($("graphWrap"));
function detail(label,value){return '<div class="detail"><span>'+escapeHtml(label)+'</span><strong>'+escapeHtml(value)+'</strong></div>';}
function eventLine(r){return '<div class="event-line"><div class="event-name">'+escapeHtml(r.holder)+' → '+escapeHtml(r.held)+'</div><p class="event-pct">'+escapeHtml(fmtPct(r.pct))+'</p><p>'+escapeHtml(r.type)+'</p><p class="muted">'+escapeHtml(r.method)+'</p></div>';}
function renderInspector(){ const el=$("inspector"),event=events[index-1];let html="";
 if(selected?.type==="node"){const n=activeNodes.find(x=>x.id===selected.id);if(n){const owners=activeLinks.filter(l=>l.held===n.id),stakes=activeLinks.filter(l=>l.holder===n.id);html='<div class="inspector-title"><span>Entité sélectionnée</span><button class="text-btn" id="clearSelection">Fermer</button></div><h3>'+escapeHtml(n.id)+'</h3><span class="type">'+escapeHtml(n.kind)+'</span>'+detail("Détentions directes",stakes.length)+detail("Actionnaires connus",owners.length); if(owners.length)html+='<h4>Entités détentrices</h4>'+owners.map(r=>detail(r.holder,fmtPct(r.pct))).join("");if(stakes.length)html+='<h4>Entités détenues</h4>'+stakes.map(r=>detail(r.held,fmtPct(r.pct)+" · "+abbreviation(r.method))).join("");}}
 else if(selected?.type==="edge"){const r=activeLinks.find(x=>x.key===selected.id);if(r)html='<div class="inspector-title"><span>Participation sélectionnée</span><button class="text-btn" id="clearSelection">Fermer</button></div><h3>'+escapeHtml(r.holder)+' → '+escapeHtml(r.held)+'</h3><div class="snapshot-date">'+escapeHtml(fmtPct(r.pct))+'</div>'+detail("Consolidation",r.method)+detail("Dernière opération",r.type)+detail("Date",fmtDate(r.date))+detail("Événement",r.n);}
 if(!html){html='<div class="inspector-title"><span>Événement courant</span></div>';if(event){html+='<h3>'+escapeHtml(event.n)+'</h3><span class="type">'+escapeHtml(fmtDate(event.date))+'</span>'+event.rows.map(eventLine).join("");}else html+='<h3>Situation initiale</h3><p class="hint">Avancez dans la chronologie pour voir apparaître les sociétés et participations.</p>';html+='<p class="hint">Cliquez sur un cercle ou un pourcentage pour consulter les détails.</p>';}
 el.innerHTML=html;const clear=$("clearSelection");if(clear)clear.onclick=()=>{selected=null;updateSelection();renderInspector();};
}
function renderTable(){const term=$("search").value.trim().toLocaleLowerCase("fr"), until=$("onlyUntil").checked, current=events[index-1], map=new Map(events.map((e,i)=>[e.n,i+1]));const filtered=[...records].sort(order).filter(r=>(!until||map.get(r.n)<=index)&&(!term||[r.n,r.date,r.type,r.holder,r.held,r.method,fmtPct(r.pct)].join(" ").toLocaleLowerCase("fr").includes(term)));$("rowCount").textContent=filtered.length+" ligne"+(filtered.length!==1?"s":"");const tbody=$("ledgerBody");tbody.replaceChildren();
 for(const r of filtered){const tr=document.createElement("tr");tr.className=current?.n===r.n?"current":map.get(r.n)>index?"future":"";const cls=r.method==="Mise en équivalence"?"mee":r.method==="Non applicable"||r.method==="Hors périmètre"?"none":"";
 tr.innerHTML='<td class="number"><button class="event-link" data-action="jump">'+escapeHtml(r.n)+'</button></td><td>'+escapeHtml(fmtDate(r.date))+'</td><td>'+escapeHtml(r.type)+'</td><td>'+escapeHtml(r.holder)+'</td><td>'+escapeHtml(r.held)+'</td><td class="pct">'+escapeHtml(fmtPct(r.pct))+'</td><td><span class="pill '+cls+'">'+escapeHtml(r.method)+'</span></td><td><div class="row-actions"><button data-action="edit" aria-label="Modifier '+escapeHtml(r.n)+'">Modifier</button><button data-action="delete" class="delete" aria-label="Supprimer '+escapeHtml(r.n)+'">×</button></div></td>';
 tr.querySelector('[data-action="jump"]').onclick=()=>go(map.get(r.n));if(sourceMode==="api"){tr.lastElementChild.innerHTML='<span class="api-readonly">Lecture seule</span>';tbody.append(tr);continue;}tr.querySelector('[data-action="edit"]').onclick=()=>openForm(r);tr.querySelector('[data-action="delete"]').onclick=()=>{if(!confirm("Supprimer cette ligne de "+r.n+" ?"))return;const next=records.filter(x=>x.id!==r.id),error=validate(next);if(error){$("saveStatus").textContent=error;return;}records=next;selected=null;persist();rebuild();};tbody.append(tr);}
 if(!filtered.length){const tr=document.createElement("tr");tr.innerHTML='<td colspan="8" style="text-align:center;padding:24px;color:#617086">Aucune ligne à afficher.</td>';tbody.append(tr);}
}
$("search").oninput=renderTable;$("onlyUntil").onchange=renderTable;
function populateSelect(el,options){el.replaceChildren();for(const value of options){const o=document.createElement("option");o.value=value;o.textContent=value;el.append(o);}}
populateSelect($("fType"),types);populateSelect($("fMethod"),methods);populateSelect($("fHolderKind"),kinds);populateSelect($("fHeldKind"),kinds);
function syncEntityList(){const names=new Set([...Object.keys(entityKinds),...records.flatMap(r=>[r.holder,r.held])]);$("entityList").replaceChildren(...[...names].sort().map(name=>{const option=document.createElement("option");option.value=name;return option;}));}
function maxNumber(){ return Math.max(0,...records.map(r=>Number(r.n.match(/\d+$/)?.[0]||0))); }
function openForm(r){if(sourceMode!=="demo")return;stopPlay();editingId=r?.id||null;syncEntityList();$("modalTitle").textContent=r?"Modifier la ligne":"Ajouter un événement";$("fNumber").value=r?.n||"EVT-"+String(maxNumber()+1).padStart(3,"0");$("fDate").value=r?.date||new Date().toISOString().slice(0,10);$("fType").value=r?.type||"Acquisition";$("fHolder").value=r?.holder||"";$("fHeld").value=r?.held||"";$("fHolderKind").value=r?kind(r.holder):"Holding";$("fHeldKind").value=r?kind(r.held):"Société opérationnelle";$("fPct").value=r?.pct??"";$("fMethod").value=r?.method||"Intégration globale";$("formError").textContent="";$("eventDialog").showModal();}
$("fHolder").addEventListener("change",()=>{const name=$("fHolder").value.trim();if(name&&entityKinds[name])$("fHolderKind").value=kind(name);});$("fHeld").addEventListener("change",()=>{const name=$("fHeld").value.trim();if(name&&entityKinds[name])$("fHeldKind").value=kind(name);});
$("addBtn").onclick=()=>openForm();$("closeDialog").onclick=$("cancelDialog").onclick=()=>$("eventDialog").close();
$("eventForm").onsubmit=e=>{e.preventDefault();if(sourceMode!=="demo")return;const r={id:editingId||crypto.randomUUID?.()||Math.random().toString(36).slice(2),n:$("fNumber").value.trim(),date:$("fDate").value,type:$("fType").value,holder:$("fHolder").value.trim(),held:$("fHeld").value.trim(),pct:Number($("fPct").value),method:$("fMethod").value};const next=editingId?records.map(x=>x.id===editingId?r:x):[...records,r];const err=validate(next);if(err){$("formError").textContent=err+" Pour une opération nécessitant plusieurs lignes simultanées, importez le CSV complet.";return;}records=next;entityKinds[r.holder]=$("fHolderKind").value;entityKinds[r.held]=$("fHeldKind").value;$("eventDialog").close();selected=null;persist();rebuild(r.n);};
const headers=["N° événement","Date d’événement","Type d’événement","Entité détentrice","Entité détenue","Pourcentage de détention","Méthode de consolidation"];
const safeCell=s=>/^[=+@-]/.test(String(s))?"'"+s:s;
$("exportTop").onclick=()=>{const rows=[...records].sort(order).map(r=>[safeCell(r.n),r.date,safeCell(r.type),safeCell(r.holder),safeCell(r.held),r.pct.toString().replace(".",","),safeCell(r.method)]);const csv="\uFEFF"+d3.dsvFormat(";").formatRows([headers,...rows]);const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="registre-capitalistique.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
$("importBtn").onclick=()=>$("importFile").click();
$("importFile").onchange=async e=>{if(sourceMode!=="demo")return;const file=e.target.files?.[0];if(!file)return;try{const raw=(await file.text()).replace(/^\uFEFF/,"");const sep=raw.split(/\r?\n/,1)[0].includes(";")?";":",";const matrix=d3.dsvFormat(sep).parseRows(raw);if(!matrix.length)throw Error("Fichier CSV vide.");const norm=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");const alt=[["nevenement","noevenement","numeroevenement","numero","n"],["datedevenement","dateevenement","date"],["typed evenement","typedevenement","typeevenement","type"],["entitedetentrice","detentrice","holder"],["entitedetenue","detenue","held"],["pourcentagededetention","pourcentagedetention","pctdetention","detention","pct"],["methodedeconsolidation","methodeconsolidation","method"]].map(a=>a.map(norm));const normalized=matrix[0].map(norm),cols=alt.map(set=>normalized.findIndex(h=>set.includes(h)));if(cols.some(i=>i<0))throw Error("Colonnes attendues : "+headers.join(" ; ")+". Utilisez l’export comme modèle.");const imported=matrix.slice(1).filter(r=>r.some(c=>c.trim())).map(r=>{const v=cols.map(i=>(r[i]??"").trim());let date=v[1];const m=date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(m)date=m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");const pctRaw=v[5].replace("%","").trim().replace(",",".");return row(v[0],date,v[2],v[3],v[4],pctRaw?Number(pctRaw):NaN,v[6]);});for(const r of imported){if(!types.includes(r.type))throw Error("Type inconnu : "+r.type+" (utilisez "+types.join(", ")+").");if(!methods.includes(r.method))throw Error("Méthode inconnue : "+r.method+".");}const err=validate(imported);if(err)throw Error(err);if(!confirm("Remplacer le registre par "+imported.length+" lignes importées ?"))return;stopPlay();records=imported;selected=null;index=group(records).length;persist("CSV importé et enregistré dans ce navigateur.");rebuild();}catch(err){$("saveStatus").textContent="Import impossible : "+err.message;alert("Import impossible : "+err.message);}finally{e.target.value="";}};
$("resetData").onclick=()=>{if(sourceMode!=="demo")return;if(!confirm("Restaurer le registre fictif initial ? Vos modifications seront effacées."))return;stopPlay();records=seed();entityKinds=Object.assign(Object.create(null),seedKinds);index=group(records).length;selected=null;persist("Exemple fictif restauré.");rebuild();};
function sourceStatus(message,status=""){const el=$("apiStatus");el.textContent=message;el.className=status;}
function sourceControls(){const api=sourceMode==="api";$("sourceBadgeText").textContent=api?"API REST · lecture seule":"Exemple local";$("sourceBadge").classList.toggle("rest",api);$("addBtn").disabled=api;$("importBtn").disabled=api;$("resetData").hidden=api;$("saveStatus").textContent=api?"Source API en lecture seule. Aucun événement n’est enregistré dans ce navigateur.":"Les modifications sont conservées dans ce navigateur.";}
function activateDemo(){sourceEpoch++;pendingRequest?.abort();pendingRequest=null;$("apiConnect").disabled=false;$("apiToken").value="";stopPlay();sourceMode="demo";readDemo();selected=null;previous=new Map();index=group(records).length;sourceControls();rebuild();sourceStatus("Exemple local modifiable.");}
async function connectApi(){
  const requestId=++sourceEpoch;pendingRequest?.abort();pendingRequest=new AbortController();
  $("apiConnect").disabled=true;
  const previousEvent=sourceMode==="api"?events[index-1]?.n:null;
  sourceStatus("Chargement de l’API… Les données actuellement affichées restent visibles.");
  try {
    if(!window.CapitalApi)throw Error("Adaptateur REST non chargé.");
    const result=await window.CapitalApi.loadEvents({endpoint:$("apiUrl").value,config:restConfig,token:$("apiToken").value,signal:pendingRequest.signal});
    if(requestId!==sourceEpoch)return;
    const err=validate(result.records);if(err)throw Error(err);
    stopPlay();if($("eventDialog").open)$("eventDialog").close();
    if(sourceMode!=="api")previous=new Map();
    records=result.records;entityKinds=Object.assign(Object.create(null),result.kinds);sourceMode="api";selected=null;
    const groups=group(records);index=previousEvent&&groups.some(e=>e.n===previousEvent)?groups.findIndex(e=>e.n===previousEvent)+1:groups.length;
    sourceControls();rebuild();
    const time=new Date().toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"});
    sourceStatus(result.records.length+" lignes reçues · "+result.pages+" page(s) · Actualisé à "+time+".","success");
  } catch(error) {
    if(requestId!==sourceEpoch||error?.name==="AbortError")return;
    sourceStatus("Connexion impossible : "+error.message+" Les données affichées n’ont pas été remplacées.","error");
  } finally {if(requestId===sourceEpoch){$("apiConnect").disabled=false;pendingRequest=null;}}
}
$("apiUrl").value=restConfig.endpoint||"./events.example.json";
$("dataSource").onchange=()=>{const isApi=$("dataSource").value==="api";$("apiBlock").hidden=!isApi;if(isApi)connectApi();else activateDemo();};
$("apiConnect").onclick=connectApi;
$("apiUrl").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();connectApi();}};
$("apiToken").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();connectApi();}};
events=group(records);index=events.length;sourceControls();rebuild();
if(config.defaultSource==="api"){$("dataSource").value="api";$("apiBlock").hidden=false;connectApi();}
})();
