(() => {
  'use strict';
  const $=id=>document.getElementById(id),key='icemen.analytics.page.access.v1';
  let token='',apiBase='',panel,orders,toastTimer,activeReport='orders';
  const read=()=>{try{return localStorage.getItem(key)||'';}catch(_){return '';}};
  function announce(message){clearTimeout(toastTimer);$('panel-toast').textContent=message;$('panel-toast').hidden=false;toastTimer=setTimeout(()=>$('panel-toast').hidden=true,4000);}
  function unavailable(message){panel?.reset();orders?.reset();$('analytics-view').hidden=true;$('panel-access-message').hidden=false;$('panel-access-message').textContent=message;}
  function remember(){try{localStorage.setItem(key,token);}catch(_){}history.replaceState(null,'','#access='+token);}
  async function request(path,body,asBlob=false){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),asBlob?180000:30000);
    try{
      const response=await fetch(apiBase+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',cache:'no-store',signal:controller.signal});
      if(!response.ok){const result=await response.json();const error=new Error(result.message||'暂时无法读取数据，请稍后重试。');error.status=response.status;throw error;}
      remember();return asBlob?response.blob():response.json();
    }catch(error){if(error.name==='AbortError'||error instanceof TypeError)throw new Error('无法连接数据服务，请检查网络后重试。');throw error;}
    finally{clearTimeout(timer);}
  }
  async function initialize(){
    try{
      const response=await fetch('./site-config.json');if(!response.ok)throw new Error('无法读取网站配置，请刷新重试。');const config=await response.json(),base=new URL(config.authApi,location.href);
      if(base.protocol!=='https:'&&!(location.hostname==='127.0.0.1'&&base.hostname==='127.0.0.1'&&base.protocol==='http:'))throw new Error('数据服务地址不可用。');apiBase=base.href.replace(/\/$/,'');
      try{if(globalThis.__icemenModuleAccessReady)await globalThis.__icemenModuleAccessReady;}catch(_){}
      const supplied=new URLSearchParams(location.hash.slice(1)).get('access');token=supplied||read();
      if(!supplied&&!/^analytics_[a-f0-9]{64}$/.test(token)){
        let moduleToken='';try{moduleToken=sessionStorage.getItem('icemen.module.access.builtin-erp-analytics')||'';}catch(_){}
        if(moduleToken){
          const exchange=await fetch(apiBase+'/api/module-session?moduleId=builtin-erp-analytics',{headers:{Authorization:'Bearer '+moduleToken},credentials:'omit',cache:'no-store'});
          if(exchange.ok){const result=await exchange.json();token=result.analyticsToken||'';}
        }
      }
      if(!supplied){
        let session;try{session=JSON.parse(sessionStorage.getItem('icemen.navigation.access')||'null');}catch(_){}
        if(session?.token&&session.until>Date.now()){
          try{const result=await fetch(apiBase+'/api/analytics/access',{method:'POST',headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},body:'{}',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});if(result.ok)token=(await result.json()).token;}catch(_){/* A previously issued page link also works while the workspace session is unavailable. */}
        }
      }
      if(!/^analytics_[a-f0-9]{64}$/.test(token)){unavailable('请使用完整的专属链接，或从「工具与资料」中的数据面板卡片打开。');return;}
      const sharedOptions={request:(path,body)=>request(path,body),download:path=>request(path,undefined,true),announce,expire:()=>unavailable('此专属链接已失效，请使用新的专属链接。')};
      panel=new window.IcemenAnalytics({...sharedOptions,active:()=>!document.hidden&&activeReport==='finance'});
      orders=new window.IcemenOrders({...sharedOptions,active:()=>!document.hidden&&activeReport==='orders'});
      for(const report of ['orders','finance'])$('tab-'+report).onclick=()=>{activeReport=report;$('orders-view').hidden=report!=='orders';$('orders-meta').hidden=report!=='orders';$('finance-meta').hidden=report!=='finance';$('finance-view').hidden=report!=='finance';for(const name of ['orders','finance'])$('tab-'+name).setAttribute('aria-pressed',String(report===name));if(report==='orders')orders.load();else if(!panel.range)panel.load();};
      $('panel-access-message').hidden=true;$('analytics-view').hidden=false;await orders.load();
    }catch(error){unavailable(error.message||'数据面板暂时无法打开，请刷新重试。');}
  }
  window.addEventListener('hashchange',()=>location.reload());
  initialize();
})();
