/*
 * Serveur de démonstration local. Sert le front et GET /api/evenements.
 * Données EXCLUSIVEMENT fictives, aucune base ni authentification de production.
 */
"use strict";
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const root = __dirname;
const files = {
  "/":"index.html", "/index.html":"index.html", "/style.css":"style.css",
  "/app.js":"app.js","/api.js":"api.js","/api-config.js":"api-config.js",
  "/d3.min.js":"d3.min.js","/events.example.json":"events.example.json",
  "/events.schema.json":"events.schema.json","/d3-LICENSE.txt":"d3-LICENSE.txt"
};
const mime = {".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"application/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".txt":"text/plain; charset=utf-8"};
function createServer(){
  return http.createServer(async(req,res)=>{
    const url=new URL(req.url,"http://localhost");
    if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405,{"Allow":"GET, HEAD"});res.end("Method Not Allowed");return;}
    let filename=files[url.pathname];
    if(url.pathname==="/api/evenements")filename="events.example.json";
    if(!filename){res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"});res.end("Ressource introuvable.");return;}
    try{const content=await fs.readFile(path.join(root,filename));res.writeHead(200,{"Content-Type":mime[path.extname(filename)]||"application/octet-stream","Content-Length":content.byteLength,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(req.method==="HEAD"?undefined:content);}
    catch{res.writeHead(500,{"Content-Type":"text/plain; charset=utf-8"});res.end("Erreur du serveur de démonstration.");}
  });
}
if(require.main===module){
  const port=Number(process.env.PORT)||8080;
  createServer().listen(port,"127.0.0.1",()=>console.log("Atlas : http://127.0.0.1:"+port+" · API : /api/evenements"));
}
module.exports={createServer};
