(() => {
  'use strict';
  const script=document.currentScript,id=script?.dataset.moduleId;
  if(!id)return;
  const key='icemen.module.access.'+id;
  const optimisticPublic=script?.dataset.publicModule==='true';
  let readyResolve;
  window.__icemenModuleAccessReady=new Promise(resolve=>{readyResolve=resolve;});
  document.documentElement.dataset.moduleGate='pending';
  const style=document.createElement('style');style.textContent='html[data-module-gate="pending"] body>*{visibility:hidden}html[data-module-gate="blocked"] body>*:not(.module-gate-overlay){visibility:hidden}.module-gate-overlay{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#f5f7fb;color:#243b61;font:14px/1.6 "Segoe UI","Microsoft YaHei",sans-serif}.module-gate-card{width:min(420px,calc(100% - 32px));padding:30px;background:#fff;border:1px solid #dfe7f3;border-radius:16px;box-shadow:0 14px 40px #243b611f}.module-gate-card h1{font-size:21px;margin:0 0 6px}.module-gate-card p{color:#7b8da9;font-size:12px;margin:7px 0 18px}.module-gate-card input{width:100%;height:40px;padding:8px 10px;border:1px solid #dbe4f1;border-radius:8px}.module-gate-card button{margin-top:13px;width:100%;height:38px;border:0;border-radius:8px;background:#5377d9;color:#fff;cursor:pointer}.module-gate-card [role=status]{min-height:20px;color:#b35f62;font-size:11px}.module-gate-card a{display:block;margin-top:13px;text-align:center;color:#6784bc;font-size:11px}';document.head.append(style);
  const unlock=()=>{readyResolve?.({moduleId:id});readyResolve=null;document.documentElement.dataset.moduleGate='open';style.remove();document.querySelector('.module-gate-overlay')?.remove();};
  const clearShare=()=>{if(location.hash.includes('share='))history.replaceState(null,'',location.pathname+location.search);};
  const saveAccess=d=>{if(!d.token)return;try{sessionStorage.setItem(key,d.token);if(Number.isSafeInteger(d.expiresAt))sessionStorage.setItem(key+'.expiresAt',String(d.expiresAt));}catch{}};
  let expiredShare=false;
  const show=message=>{document.documentElement.dataset.moduleGate='blocked';let overlay=document.querySelector('.module-gate-overlay');if(!overlay){overlay=document.createElement('div');overlay.className='module-gate-overlay';overlay.innerHTML='<form class="module-gate-card"><h1>模块访问口令</h1><p>此模块已设置独立口令。专属链接到期后，需要输入模块口令。</p><input type="password" autocomplete="current-password" placeholder="请输入模块口令" aria-label="模块口令"><button type="submit">进入模块</button><div role="status"></div><a href="./#tools">返回工作台</a></form>';document.body.append(overlay);overlay.querySelector('input').focus();overlay.querySelector('form').onsubmit=async e=>{e.preventDefault();const input=overlay.querySelector('input'),button=overlay.querySelector('button'),status=overlay.querySelector('[role=status]');button.disabled=true;status.textContent='正在验证…';try{const config=await (await fetch(script.dataset.config||'./site-config.json',{cache:'no-store'})).json();const body={moduleId:id,password:input.value,...(expiredShare?{requirePassword:true}:{})};const r=await fetch(new URL('/api/module-password/access',config.authApi),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.message||'口令不正确。');saveAccess(d);if(expiredShare)clearShare();unlock();}catch(error){status.textContent=error.message||'口令不正确。';input.value='';input.focus();}finally{button.disabled=false;}};}if(message)overlay.querySelector('[role=status]').textContent=message;};
  async function access(config,body){const r=await fetch(new URL('/api/module-password/access',config.authApi),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok){const error=Error(d.message||'请输入模块口令。');error.status=r.status;throw error;}return d;}
  async function check(){try{const config=await (await fetch(script.dataset.config||'./site-config.json',{cache:'no-store'})).json();const hash=new URLSearchParams(location.hash.slice(1)),share=hash.get('share');if(share){try{saveAccess(await access(config,{moduleId:id,share}));unlock();return;}catch(error){
      // A public module stays public after a share link expires. Protected modules
      // fall through to the module-password prompt below.
      try{saveAccess(await access(config,{moduleId:id}));clearShare();unlock();return;}catch(_){expiredShare=true;show('专属链接已过期，请输入模块口令。');return;}
    }}
    let token='';try{token=sessionStorage.getItem(key)||'';}catch{}saveAccess(await access(config,{moduleId:id,token}));unlock();
  }catch(error){show(error.message);}}
  if(optimisticPublic)unlock();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check();
})();
