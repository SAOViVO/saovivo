'use strict';
{
  const find=id=>document.getElementById(id);
  const panel=find('remotePanel');
  const output=find('remoteStatus');
  let timer,expiry,version=0,firstPair=false;
  function clearCode(){clearTimeout(expiry);find('remotePin').value='';find('remoteSecret').hidden=true}
  async function refresh(action){
    const request=++version;
    clearTimeout(timer);
    if(action!=='status')output.textContent='Conectando…';
    try {
      const info=await window.saovivo.remoteControl(action);
      if(request!==version || !info)return;
      find('remoteUrl').value=info.url;
      find('remoteRevoke').hidden=!info.enabled;
      find('remoteFiles').hidden=!info.enabled;
      find('remoteClear').hidden=!info.count;
      find('remoteClear').textContent='Quitar acceso ('+info.count+')';
      if(!info.enabled || action==='code')clearCode();
      if(info.linked && firstPair){clearCode();firstPair=false}
      if(info.pin){
        firstPair=!info.linked;
        find('remotePin').value=info.pin;
        find('remoteSecret').hidden=false;
        expiry=setTimeout(clearCode,300000);
      }
      output.textContent=info.error || (info.unreadable?'Windows no pudo leer la vinculación guardada.':
        !info.enabled?'Sin vincular':!info.connected?'Conectando con el servidor…':info.linked?'PC vinculada':'Esperando autorización en el navegador…');
    }catch{output.textContent='No se pudo consultar el conector.'}
    finally {
      if(request===version && panel.open)timer=setTimeout(()=>refresh('status'),4000);
    }
  }
  panel.ontoggle=()=>{if(panel.open){refresh('status');panel.scrollIntoView({block:'nearest'});}else{clearTimeout(timer);version++;clearCode()}};
  for(const [name,action] of [['remoteGenerate','code'],['remoteFiles','files'],['remoteClear','clear'],['remoteRevoke','revoke']]){
    find(name).onclick=async e=>{
      const btn=e.currentTarget;
      btn.disabled=true;
      try {await refresh(action)} finally{btn.disabled=false}
    };
  }
  for(const input of ['remoteUrl','remotePin']){
    find(input+'Copy').onclick=async e=>{
      const button=e.currentTarget;
      find(input).select();
      try{await navigator.clipboard.writeText(find(input).value);button.textContent='Copiado';setTimeout(()=>button.textContent='Copiar',1500)}
      catch{output.textContent='Usá Ctrl+C para copiar.'}
    };
  }
}
