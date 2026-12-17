'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { validate, instructions } = require('./remote-contract');
const message = text => ({content:[{type:'text',text}]});

function connector({app,ipcMain,safeStorage,dialog,window}) {
  const origin='https://mcp.saovivo.com';
  const vault=path.join(app.getPath('userData'),'mcp-device.bin');
  const files=new Map();
  let secret,runner,connected=false,linked=false,busy=false,unreadable=false;
  try {
    if(fs.existsSync(vault)) secret=safeStorage.decryptString(fs.readFileSync(vault));
  } catch { unreadable=true; }
  async function post(endpoint,body={},signal) {
    const response=await fetch(origin+'/device/'+endpoint,{
      method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(secret?{Authorization:'Bearer '+secret}:{})},
      body:JSON.stringify(body),signal:AbortSignal.any([AbortSignal.timeout(endpoint==='next'?27000:9000),...(signal?[signal]:[])])
    });
    if(!response.ok) throw Object.assign(Error('Conexión interrumpida'),{status:response.status});
    return response.json();
  }
  function stop(){
    const prior=runner;
    runner=null;
    connected=false;
    linked=false;
    files.clear();
    if(prior){prior.controller.abort();prior.client.close().catch(()=>{})}
  }
  function forget(){
    stop();secret=undefined;
    fs.rmSync(vault,{force:true});
  }
  function resolveFile(id) {
    const file=files.get(id);
    if(!file) throw Error();
    const stat=fs.statSync(file.path);
    if(stat.size!==file.size || stat.mtimeMs!==file.time || stat.ino!==file.ino)throw Error();
    return file.path;
  }
  async function execute(job,client){
    if(!Number.isFinite(job.expires)||job.expires<=Date.now())throw Error();
    const args=validate(job.name,job.args);
    if(job.name==='usos_saovivo')return message(instructions+' Para MP4, usá solo los IDs de listar_mp4. Para autorizar un archivo, el operador lo elige en Configuración → Conector MCP.');
    if(job.name==='listar_mp4')return message(JSON.stringify([...files].map(([id,f])=>({id,titulo:path.basename(f.path)}))));
    if(job.name==='entregar_mp4')args.file=resolveFile(args.file);
    if(job.name==='entregar_montaje'){
      for(const part of [args.separador,...(args.cierre||[])])part.file=resolveFile(part.file);
    }
    if(job.name==='crear_stream' && args.videos) args.videos=args.videos.map(v=>v.startsWith('mp4:')?resolveFile(v):v);
    const result=await client.callTool({name:job.name,arguments:args},undefined,{timeout:40000});
    if(result.isError)return {...message('SAOViVO no pudo aplicar el pedido. Revisá el estado de la cola y los archivos autorizados.'),isError:true};
    return {content:result.content.filter(c=>c.type==='text').map(c=>({type:'text',text:c.text}))};
  }
  async function run(){
    if(runner || !secret)return;
    const controller=new AbortController();
    const client=new Client({name:'SAOViVO enlace local',version:app.getVersion()});
    const run=runner={controller,client};
    const signal=controller.signal;
    try {
      await client.connect(new StdioClientTransport({
        command:process.execPath,args:[path.join(app.getAppPath(),'scripts','saovivo-mcp.js')],
        env:{ELECTRON_RUN_AS_NODE:'1',LOCALAPPDATA:process.env.LOCALAPPDATA,SystemRoot:process.env.SystemRoot}
      }));
      let delay=800;
      while(!signal.aborted){
        try {
          if(!connected || !linked){
            const status=await post('status',{},signal);
            if(signal.aborted)return;
            connected=true;linked=status.linked;
          }
          const job=await post('next',{},signal);
          delay=800;
          if(signal.aborted || !job)continue;
          let result;
          try { result=await execute(job,client); }
          catch {result={...message('Pedido inválido, vencido o MP4 sin autorización. Revisá la cola antes de reintentar.'),isError:true}}
          if(!signal.aborted)await post('result',{id:job.id,result},signal);
        }catch(e){
          if(signal.aborted || runner!==run)return;
          connected=false;
          if(e.status===401){forget();return}
          await pause(delay,undefined,{signal});
          delay=Math.min(30000,delay*2);
        }
      }
    }catch{
      if(runner===run){
        stop();
        const timer=setTimeout(()=>void startIfActive(),15000);
        timer.unref();
      }
    }
  }
  let quitting=false;
  function startIfActive(){if(!quitting && !runner && secret)void run()}
  function status(){return {url:origin+'/mcp',enabled:!!secret,connected,linked,unreadable,count:files.size}}
  ipcMain.handle('remote:control',async(event,action)=>{
    if(event.sender!==window()?.webContents || event.senderFrame!==event.sender.mainFrame)return;
    if(action==='status')return status();
    if(busy || quitting)return {...status(),error:'Esperá unos segundos.'};
    busy=true;
    try{
      if(action==='code'){
        if(unreadable || !safeStorage.isEncryptionAvailable())throw Error();
        if(secret && !linked) {
          try { await post('status'); } catch(e) {
            if(e.status!==401)throw e;
            forget();
          }
        }
        if(!secret){
          const {secret:key}=await post('start');
          if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error();
          fs.writeFileSync(vault,safeStorage.encryptString(key),{mode:0o600});
          secret=key;
        }
        const {pin}=await post('code');
        startIfActive();
        return {...status(),pin};
      }
      if(action==='revoke' && secret){
        const prior=secret;
        stop();
        try {await post('revoke')}catch(e){
          if(e.status!==401){if(secret===prior)startIfActive();throw e}
        }
        forget();
      }
      if(action==='clear')files.clear();
      if(action==='files' && secret){
        const {filePaths,canceled}=await dialog.showOpenDialog(window(),{title:'Autorizar MP4 para los asistentes vinculados',filters:[{name:'Video MP4',extensions:['mp4']}],properties:['openFile','multiSelections']});
        if(!canceled && secret){
          for(const p of filePaths){
            if(files.size>=50 || !/^[a-z]:[\\/].+\.mp4$/i.test(p))continue;
            const stat=fs.lstatSync(p);
            if(!stat.isFile() || [...files.values()].some(f=>f.path===p))continue;
            files.set('mp4:'+randomBytes(16).toString('hex'),{path:p,size:stat.size,time:stat.mtimeMs,ino:stat.ino});
          }
        }
      }
      return status();
    }catch(e){
      if(e.status===401)forget();
      return {...status(),error:e.status===401?'La conexión venció. Generá otro código.':'No se pudo completar la acción. Comprobá la conexión e intentá de nuevo.'};
    }finally{busy=false}
  });
  app.once('before-quit',()=>{quitting=true;stop()});
  startIfActive();
}
module.exports={connector};
