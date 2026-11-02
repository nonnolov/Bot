export function watchConnection(check:()=>Promise<unknown>,onLost:()=>void,intervalMs=5000,timeoutMs=5000){
 let stopped=false,busy=false,timeout:NodeJS.Timeout|undefined;
 const timer=setInterval(()=>{if(stopped||busy)return;busy=true;
  timeout=setTimeout(()=>{if(stopped)return;stopped=true;clearInterval(timer);onLost();},timeoutMs);
  void check().then(()=>{if(timeout)clearTimeout(timeout);busy=false;},()=>{if(timeout)clearTimeout(timeout);if(stopped)return;stopped=true;clearInterval(timer);onLost();});
 },intervalMs);timer.unref();
 return {stop(){stopped=true;clearInterval(timer);if(timeout)clearTimeout(timeout);}};
}
