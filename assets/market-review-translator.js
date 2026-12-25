(function(root){
 'use strict';
 class MarketReviewTranslator {
  constructor({request,onChange=()=>{},storage,delay=3200}) {
   this.request=request;this.onChange=onChange;try{this.storage=storage===undefined?root.localStorage:storage;}catch{this.storage=null;}this.delay=delay;
   this.cache=new Map();this.queue=new Map();this.failed=new Map();this.inFlight=new Set();this.running=false;this.enabled=false;this.paused='';this.timer=null;
  }
  source(r){return JSON.stringify([r.title||'',r.body||'']);}
  async preload(reviews,document){
   if(document?.schema!=='otto-market-reviews-zh-v1'||!document.entries)return 0;
   let count=0;
   for(let i=0;i<reviews.length;i+=128)await Promise.all(reviews.slice(i,i+128).map(async r=>{
    const entry=document.entries[r.id];if(!entry||typeof entry.title!=='string'||typeof entry.body!=='string')return;
    const source=this.source(r),hash=Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(source))),v=>v.toString(16).padStart(2,'0')).join('');
    if(hash!==entry.sourceSha256||Boolean(r.title?.trim())!==Boolean(entry.title.trim())||Boolean(r.body?.trim())!==Boolean(entry.body.trim()))return;
    this.cache.set(r.id,{source,result:entry});this.failed.delete(r.id);this.queue.delete(r.id);count++;
   }));
   return count;
  }
  get(r){
   const source=this.source(r),hit=this.cache.get(r.id);if(hit?.source===source)return hit.result;
   try {const saved=JSON.parse(this.storage?.getItem('otto.review.zh.v2.'+r.id)||'null');if(saved?.source===source&&typeof saved.result?.title==='string'&&typeof saved.result?.body==='string'){this.cache.set(r.id,saved);return saved.result;}}catch{}
   return null;
  }
  setEnabled(value){this.enabled=value;if(value)this.pump();else{clearTimeout(this.timer);this.timer=null;}this.onChange();}
  retain(reviews){const ids=new Set(reviews.map(r=>r.id));for(const id of this.queue.keys())if(!ids.has(id))this.queue.delete(id);}
  enqueue(reviews,{priority=false}={}){
   const next=reviews.filter(r=>[r.body,r.title].some(v=>v?.trim())&&!this.get(r)&&!this.failed.has(r.id)&&!this.inFlight.has(r.id));
   const entries=next.map(r=>[r.id,r]);this.queue=new Map(priority?[...entries,...this.queue]:[...this.queue,...entries]);
   this.pump();
  }
  retry(){this.failed.clear();this.paused='';this.pump();this.onChange();}
  async pump(){
   if(!this.enabled||this.running||this.paused||this.timer||!this.queue.size)return;
   for(const [id,r] of this.queue)if(this.get(r))this.queue.delete(id);
   const batch=[...this.queue.values()].slice(0,6);
   if(!batch.length){this.queue.clear();return;}
   for(const r of batch){this.queue.delete(r.id);this.inFlight.add(r.id);}
   this.running=true;this.rateLimitedUntil=0;this.onChange();
   try {
    const result=await this.request(batch.map(r=>({id:r.id,title:r.title||'',body:r.body||''})));
    if(!Array.isArray(result.items)||result.items.length!==batch.length)throw Error('批量翻译返回不完整，当前保留原文。');
    for(const r of batch){const translated=result.items.find(x=>x.id===r.id);if(!translated||typeof translated.title!=='string'||typeof translated.body!=='string'||r.body.trim()&&!translated.body.trim())throw Error('翻译内容缺失，当前保留原文。');}
    for(const r of batch){const translated=resultItem(result,r.id),saved={source:this.source(r),result:translated};this.cache.set(r.id,saved);try{this.storage?.setItem('otto.review.zh.v2.'+r.id,JSON.stringify(saved));}catch{}this.failed.delete(r.id);}
   }catch(error){
    if(error.code==='translation_rate'){this.rateLimitedUntil=Date.now()+61000;for(const r of batch)this.queue.set(r.id,r);this.timer=setTimeout(()=>{this.timer=null;this.pump();},61000);}
    else {for(const r of batch)this.failed.set(r.id,error.message||'翻译暂未成功');if(error.code==='translation_quota'||error.status===401)this.paused=error.message;}
   }finally{
    for(const r of batch)this.inFlight.delete(r.id);
    this.running=false;this.onChange();
    if(!this.timer&&this.enabled&&!this.paused&&this.queue.size)this.timer=setTimeout(()=>{this.timer=null;this.pump();},this.delay);
   }
  }
 }
 function resultItem(result,id){return result.items.find(x=>x.id===id);}
 root.MarketReviewTranslator=MarketReviewTranslator;
 if(typeof module==='object')module.exports=MarketReviewTranslator;
})(window);

