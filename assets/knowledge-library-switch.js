(() => {
 'use strict';
 const KEY='icemen.knowledge.library',root=document.documentElement;
 let tabs=[];
 const hash=()=>new URLSearchParams(location.hash.slice(1));
 function read(){
  const h=hash();
  if(h.has('api')||h.get('lib')==='api')return 'api';
  if(h.get('lib')==='rules')return 'rules';
  try{const saved=sessionStorage.getItem(KEY);if(saved==='api'||saved==='rules')return saved;}catch{}
  return 'rules';
 }
 function apply(library,{save=true,notify=true}={}){
  if(library!=='api'&&library!=='rules')return;
  root.dataset.knowledgeLibrary=library;
  for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.lib===library));
  if(save){try{sessionStorage.setItem(KEY,library);}catch{}}
  if(notify)document.dispatchEvent(new CustomEvent('icemen:knowledge-library',{detail:{library}}));
 }
 function bind(){
  tabs=[...document.querySelectorAll('#lib-tabs [data-lib]')];
  for(const tab of tabs)tab.addEventListener('click',()=>{
   const next=tab.dataset.lib;
   apply(next);
   if(next==='rules'&&hash().has('api'))history.replaceState(null,'',location.pathname+location.search);
  });
  window.addEventListener('hashchange',()=>{
   const h=hash();
   if(h.has('api'))apply('api');
   else if(h.get('lib')==='rules')apply('rules');
  });
  apply(read(),{save:false,notify:false});
  root.dataset.knowledgeLibraryReady='true';
 }
 // 先落初始状态，避免首屏闪一下错误的板块；再在 DOM 就绪后绑定切换按钮
 root.dataset.knowledgeLibrary=read();
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
 else bind();
 window.IceKnowledgeLibrary={switchTo:library=>apply(library),current:()=>root.dataset.knowledgeLibrary};
})();
