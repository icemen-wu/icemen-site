(() => {
  'use strict';const $=id=>document.getElementById(id);
  class Profile {
    constructor(options){Object.assign(this,options);this.generation=0;this.value={name:'ICEMEN 工作台',avatar:null,revision:0};this.apply();$('profile-open').onclick=()=>this.edit();$('profile-name').oninput=()=>this.preview();$('profile-cancel').onclick=()=>{if(!this.saving)$('profile-editor').close();};$('profile-form').onsubmit=e=>{e.preventDefault();this.save();};$('profile-file').onchange=()=>this.image();$('profile-reset').onclick=()=>{this.imageGeneration=(this.imageGeneration||0)+1;this.processing=false;this.draft=null;$('profile-file').value='';$('profile-save').disabled=false;$('profile-feedback').textContent='';this.preview();};$('profile-editor').addEventListener('cancel',e=>{if(this.saving)e.preventDefault();});}
    apply(){const v=this.value;$('workspace-name').textContent=v.name;$('profile-open').title='编辑'+v.name+'的名称和头像';this.avatar($('workspace-avatar'),v.avatar,v.name);}
    avatar(node,src,name){node.replaceChildren();node.classList.toggle('has-avatar',!!src);if(src){const img=document.createElement('img');img.src=src;img.alt='';node.append(img);}else node.textContent=name==='ICEMEN 工作台'?'I':Array.from(name)[0]||'I';}
    reset(){this.generation++;this.imageGeneration=(this.imageGeneration||0)+1;this.saving=false;this.processing=false;this.loaded=false;this.value={name:'ICEMEN 工作台',avatar:null,revision:0};if($('profile-editor').open)$('profile-editor').close();$('profile-form').reset();this.apply();}
    async load(){const g=this.generation;try{const r=await this.request('/api/workspace/profile');if(g!==this.generation)return;this.value=r.profile;this.loaded=true;this.apply();}catch(e){if(g===this.generation&&e.status===401)this.expire();}}
    async edit(){if(!this.loaded)await this.load();if(!this.loaded){this.announce('暂时无法读取名称和头像，请稍后重试。');return;}this.imageGeneration=(this.imageGeneration||0)+1;this.processing=false;this.draft=this.value.avatar;this.baseRevision=this.value.revision;$('profile-name').value=this.value.name;$('profile-file').value='';$('profile-feedback').textContent='';this.controls(false);this.preview();$('profile-editor').showModal();}
    controls(busy){this.saving=busy;for(const n of $('profile-form').querySelectorAll('input,button'))n.disabled=busy;}
    preview(){this.avatar($('profile-preview'),this.draft,$('profile-name').value||'I');}
    async image(){
      const file=$('profile-file').files[0];if(!file)return;const serial=this.imageGeneration=(this.imageGeneration||0)+1,g=this.generation;
      if(file.size>10*1024*1024||!/^image\/(png|jpeg|webp|gif)$/.test(file.type)){$('profile-feedback').textContent='请选择不超过 10 MB 的 PNG、JPG、WebP 或 GIF 图片。';return;}
      this.processing=true;$('profile-save').disabled=true;$('profile-feedback').textContent='正在处理头像…';const url=URL.createObjectURL(file);
      try{const img=new Image();img.src=url;await img.decode();const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),side=Math.min(img.naturalWidth,img.naturalHeight);if(!side)throw new Error();x.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,128,128);const data=c.toDataURL('image/webp',.85);if(data.length>60000)throw new Error();if(serial!==this.imageGeneration||g!==this.generation)return;this.draft=data;this.preview();$('profile-feedback').textContent='头像已准备好，点击保存后同步到所有设备。';}
      catch(e){if(serial===this.imageGeneration&&g===this.generation)$('profile-feedback').textContent='无法读取该图片，请更换一张。';}
      finally{URL.revokeObjectURL(url);if(serial===this.imageGeneration&&g===this.generation){this.processing=false;$('profile-save').disabled=false;}}
    }
    async save(){if(this.saving||this.processing)return;const g=this.generation;this.controls(true);$('profile-feedback').textContent='正在保存…';try{const r=await this.request('/api/workspace/profile',{name:$('profile-name').value.trim(),avatar:this.draft,baseRevision:this.baseRevision});if(g!==this.generation)return;this.value=r.profile;this.apply();$('profile-editor').close();this.announce('名称和头像已保存到云端。');}catch(e){if(g!==this.generation)return;if(e.status===401)this.expire();else{$('profile-feedback').textContent=e.message;if(e.status===409)this.loaded=false;}}finally{if(g===this.generation)this.controls(false);}}
  }
  window.IcemenProfile=Profile;
})();
