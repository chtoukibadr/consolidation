/* Adaptateur REST autonome : GET uniquement, données normalisées pour le graphe. */
(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CapitalApi = api;
}(typeof globalThis === "object" ? globalThis : this, function() {
  "use strict";
  const ALIASES = {
    number: ["numero_evenement","event_number","eventNumber","numero","n"],
    date: ["date_evenement","event_date","eventDate","date"],
    type: ["type_evenement","event_type","eventType","type"],
    holder: ["entite_detentrice","holder","source","owning_entity"],
    held: ["entite_detenue","held","target","owned_entity"],
    percentage: ["pourcentage_detention","ownership_percentage","percentage","pct"],
    method: ["methode_consolidation","consolidation_method","consolidationMethod","method"],
    holderKind: ["type_entite_detentrice","holderKind"],
    heldKind: ["type_entite_detenue","heldKind"]
  };
  const METHODS = {ig:"Intégration globale",mee:"Mise en équivalence",ip:"Intégration proportionnelle",hp:"Hors périmètre",na:"Non applicable","n/a":"Non applicable"};
  const KINDS = ["Personne physique","Holding","Société opérationnelle","Immobilier","Investisseur externe"];
  const clean = v => typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
  function at(obj,path) {
    if (!path) return obj;
    return String(path).split(".").reduce((o,k) => o!=null && Object.prototype.hasOwnProperty.call(Object(o),k) ? o[k] : undefined,obj);
  }
  function field(row,cfg,name) {
    const paths = [cfg.fields?.[name],...ALIASES[name]].filter(Boolean);
    for(const path of paths) {
      const value=at(row,path);
      if (value !== undefined && value !== null && value !== "") return value;
    }
  }
  function dateValue(value) {
    let v=clean(value);
    const french=v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(french) v=french[3]+"-"+french[2].padStart(2,"0")+"-"+french[1].padStart(2,"0");
    if(/^\d{4}-\d{2}-\d{2}T/.test(v)) v=v.slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw Error("date d’événement invalide");
    const parsed=new Date(v+"T00:00:00Z");
    if(!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,10)!==v) throw Error("date d’événement invalide");
    return v;
  }
  function percentageValue(value) {
    if(typeof value !== "number"&&typeof value!=="string") throw Error("pourcentage de détention absent");
    const text=String(value).trim().replace(/\s*%$/,"").replace(",",".");
    if(!text || !/^\d+(?:\.\d+)?$/.test(text)) throw Error("pourcentage de détention invalide");
    const n=Number(text);
    if(!Number.isFinite(n)||n<0||n>100) throw Error("pourcentage hors de l’intervalle 0–100");
    return n;
  }
  function items(payload,cfg={}) {
    if(cfg.itemsPath) {
      const value=at(payload,cfg.itemsPath);
      if(!Array.isArray(value))throw Error("La propriété « "+cfg.itemsPath+" » ne contient pas un tableau JSON.");
      return value;
    }
    if(Array.isArray(payload))return payload;
    for(const name of ["data","events","results"])if(Array.isArray(payload?.[name]))return payload[name];
    throw Error("Réponse JSON non reconnue : tableau d’événements attendu.");
  }
  function normalize(rows,cfg={}) {
    if(!Array.isArray(rows))throw Error("Un tableau d’événements est requis.");
    const records=[], kinds=Object.create(null), ids=new Set();
    rows.forEach((raw,index)=>{
      try {
        if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("objet JSON attendu");
        const n=clean(field(raw,cfg,"number")), holder=clean(field(raw,cfg,"holder")), held=clean(field(raw,cfg,"held")), type=clean(field(raw,cfg,"type"));
        let method=clean(field(raw,cfg,"method"));
        if(!n||!holder||!held||!type||!method)throw Error("champ obligatoire manquant (numéro, type, détenteur, détenu ou méthode)");
        if(holder===held)throw Error("une entité ne peut pas se détenir elle-même");
        const date=dateValue(field(raw,cfg,"date")),pct=percentageValue(field(raw,cfg,"percentage"));
        method=Object.prototype.hasOwnProperty.call(METHODS,method.toLowerCase()) ? METHODS[method.toLowerCase()] : method;
        const id=JSON.stringify([n,holder,held]);
        if(ids.has(id))throw Error("participation dupliquée dans cet événement");
        ids.add(id);
        const hk=clean(field(raw,cfg,"holderKind")),dk=clean(field(raw,cfg,"heldKind"));
        if(KINDS.includes(hk))kinds[holder]=hk;
        if(KINDS.includes(dk))kinds[held]=dk;
        records.push({id,n,date,type,holder,held,pct,method});
      } catch(error) {throw Error("Ligne "+(index+1)+": "+error.message);}
    });
    return {records,kinds};
  }
  async function loadEvents({endpoint,config={},token="",baseUrl,signal,fetchImpl=globalThis.fetch}) {
    if(typeof fetchImpl!=="function")throw Error("Fetch n’est pas disponible.");
    if(!endpoint||!String(endpoint).trim())throw Error("Renseignez l’URL de l’API.");
    const base=baseUrl||globalThis.location?.href;
    let url;
    try{url=new URL(String(endpoint).trim(),base);}catch{throw Error("URL d’API invalide.");}
    if(!["https:","http:"].includes(url.protocol))throw Error("Ouvrez le prototype via HTTP(S), et non file://.");
    if(url.username||url.password)throw Error("N’insérez pas d’identifiants dans l’URL.");
    if(token&&url.protocol!=="https:"&&!["localhost","127.0.0.1","::1","[::1]"].includes(url.hostname))throw Error("Un jeton doit être envoyé via HTTPS.");
    const credentials=config.credentials==="include"?"include":config.credentials==="same-origin"?"same-origin":"omit";
    const headers={Accept:"application/json"};
    if(token.trim())headers.Authorization="Bearer "+token.trim();
    const seen=new Set(),rawRows=[],firstOrigin=url.origin;
    const maxPages=Math.max(1,Math.min(200,Number(config.maxPages)||40));
    let pages=0;
    while(url) {
      if(seen.has(url.href))throw Error("Pagination circulaire détectée.");
      if(url.origin!==firstOrigin)throw Error("La pagination doit rester sur le même domaine.");
      if(pages>=maxPages)throw Error("Limite de pagination atteinte. Vérifiez la configuration.");
      if(url.username||url.password)throw Error("URL de pagination avec identifiants refusée.");
      seen.add(url.href);
      let response;
      try{response=await fetchImpl(url.href,{method:"GET",headers,credentials,redirect:"error",cache:"no-store",signal});}
      catch(e){if(e?.name==="AbortError")throw e;throw Error("API inaccessible. Vérifiez l’URL, HTTPS, CORS et l’authentification.");}
      if(!response.ok)throw Error("L’API a répondu HTTP "+response.status+". Vérifiez son accès.");
      let payload;
      try{payload=await response.json();}catch{throw Error("La réponse de l’API n’est pas un JSON valide.");}
      rawRows.push(...items(payload,config));pages++;
      const next=config.nextPath ? at(payload,config.nextPath) : null;
      if(next != null && next!=="" && next!==false && typeof next!=="string")throw Error("Le lien de pagination doit être une URL ou null.");
      try{url=next?new URL(next,url):null;}catch{throw Error("Lien de pagination invalide.");}
    }
    return {...normalize(rawRows,config),pages};
  }
  return {normalize,items,loadEvents};
}));
