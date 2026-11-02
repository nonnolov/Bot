import {createServer} from 'node:http';
export function createHealthServer(ready:()=>Promise<boolean>){return createServer(async(req,res)=>{
 if((req.method!=='GET' && req.method!=='HEAD') || req.url!=='/health'){res.writeHead(404);res.end();return;}
 let ok=false;try{ok=await ready();}catch{ok=false;}
 res.writeHead(ok?200:503,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:ok?'ready':'not ready');
});}
