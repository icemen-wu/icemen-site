(function(root){
 'use strict';
 const encoder=new TextEncoder(),C=root.OttoKnowledgeCore;
 const xml=s=>C.escapeHtml(String(s??'').toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,''));
 const table=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
 function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
 function zip(files){
  const chunks=[],central=[];let offset=0,centralSize=0;
  for(const file of files){const name=encoder.encode(file.name),data=typeof file.data==='string'?encoder.encode(file.data):file.data,crc=crc32(data),header=new Uint8Array(30),v=new DataView(header.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);
   const entry=new Uint8Array(46),e=new DataView(entry.buffer);e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(8,0x800,true);e.setUint16(14,33,true);e.setUint32(16,crc,true);e.setUint32(20,data.length,true);e.setUint32(24,data.length,true);e.setUint16(28,name.length,true);e.setUint32(42,offset,true);chunks.push(header,name,data);central.push(entry,name);offset+=header.length+name.length+data.length;centralSize+=entry.length+name.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
  const result=new Uint8Array(offset+centralSize+end.length);let position=0;for(const chunk of [...chunks,...central,end]){result.set(chunk,position);position+=chunk.length;}return result;
 }
 function paragraph(text,style='Normal',extra='',newPage=false){
  return '<w:p><w:pPr><w:pStyle w:val="'+style+'"/>'+(newPage?'<w:pageBreakBefore/>':'')+'</w:pPr>'+extra+String(text).split('\n').map((line,i)=>'<w:r>'+(i?'<w:br/>':'')+'<w:t xml:space="preserve">'+xml(line)+'</w:t></w:r>').join('')+'</w:p>';
 }
 function imageBytes(image){const m=String(image.data||'').match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);if(!m)return null;const data=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));let width=640,height=360;
  if(m[1]==='png'&&data.length>24){const v=new DataView(data.buffer);width=v.getUint32(16);height=v.getUint32(20);}
  else if(m[1]==='jpeg'){let p=2;while(p+8<data.length){if(data[p]!==255)break;const marker=data[p+1],size=(data[p+2]<<8)|data[p+3];if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){height=(data[p+5]<<8)|data[p+6];width=(data[p+7]<<8)|data[p+8];break;}if(size<2)break;p+=2+size;}}
  if(!width||!height||!Number.isFinite(width/height))throw Error('归档图片尺寸无效。');return {data,extension:m[1]==='jpeg'?'jpg':'png',width,height};
 }
 async function normalizeImage(image){
  if(!/^data:image\/(?:webp|gif);base64,/.test(image.data||''))return image;
  if(typeof createImageBitmap!=='function')throw Error('此浏览器无法转换图片，请取消包含图片或改用 HTML。');
  const blob=await (await fetch(image.data)).blob(),bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();return {...image,data:canvas.toDataURL('image/png')};
 }
 async function build(input,language='original',{includeLinks=true,includeImages=true,isCancelled=()=>false}={}){
  const docs=Array.isArray(input)?input:[input],zh=language==='zh';if(!docs.length)throw Error('请选择需要下载的文档。');if(zh&&docs.some(d=>!d.bodyZh))throw Error('请先完成中文翻译。');
  const relationships=[{id:'styles',type:'styles',target:'styles.xml'}],media=[],parts=[];let sequence=0;
  const targets=new Map();for(const [n,d]of docs.entries())for(const url of [d.url,...(d.aliases||[])])targets.set(C.articleUrl(url),'otto_article_'+n);
  function hyperlink(link,label){const target=targets.get(C.articleUrl(link.url)),href=C.linkHref(link.url);if(!target&&!href)return '<w:r><w:t xml:space="preserve">'+xml(label)+'</w:t></w:r>';let attributes;if(target)attributes=' w:anchor="'+target+'"';else{const id='link'+(++sequence);relationships.push({id,type:'hyperlink',target:href,external:true});attributes=' r:id="'+id+'"';}return '<w:hyperlink'+attributes+'><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">'+xml(label)+'</w:t></w:r></w:hyperlink>';}
  for(const [index,doc]of docs.entries()){
  if(isCancelled())return null;
  parts.push(paragraph(zh?(doc.titleZh||doc.title):doc.title,'Title','<w:bookmarkStart w:id="'+index+'" w:name="otto_article_'+index+'"/><w:bookmarkEnd w:id="'+index+'"/>',index>0));
  parts.push(paragraph('分类：'+C.categoryName(doc.category)+'\n归档时间：'+(doc.capturedAt||'未提供'),'Metadata'));
  if(doc.missingAssets||!doc.assetsVerified)parts.push(paragraph(doc.missingAssets?'归档提示：有 '+doc.missingAssets+' 项图片或附件尚未保存。':'归档提示：图片及附件尚未核对完整。','Metadata'));
  for(const block of C.contentBlocks(doc,language,{includeImages})){
  if(block.type!=='image'){
  for(const match of block.text.matchAll(/[^\r\n]+/g)){const line=match[0];
   const heading=line.length<100&&/^(?:\d+(?:\.\d+)*[.)、\s]|[一二三四五六七八九十]+[、.]|Overview:|概述[：:]|注意[：:]|Note:)/i.test(line);
   const runs=block.type==='text'?C.inlineRuns(doc,language,block.start+match.index,block.start+match.index+line.length,includeLinks):[{text:line}];
   parts.push(paragraph('',heading?'Heading1':'Normal',runs.map(r=>r.link?hyperlink(r.link,r.text):'<w:r><w:t xml:space="preserve">'+xml(r.text)+'</w:t></w:r>').join('')));
  }
  }else{const image=await normalizeImage(block.image),parsed=imageBytes(image);if(!parsed)continue;const n=++sequence,id='image'+n,target='media/image'+n+'.'+parsed.extension;
   media.push({name:'word/'+target,data:parsed.data});relationships.push({id,type:'image',target});
   const scale=Math.min(1,624/parsed.width,760/parsed.height),cx=Math.round(parsed.width*scale*9525),cy=Math.round(parsed.height*scale*9525);
   parts.push('<w:p><w:pPr><w:keepNext/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+n+'" name="Image '+n+'" descr="'+xml(image.alt||'原文图片')+'"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="Image '+n+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>');
   if(image.alt)parts.push(paragraph(image.alt,'Caption'));
  }
  }
  const related=C.relatedLinks(doc);if(includeLinks&&related.length){parts.push(paragraph('相关文章','Heading1'));for(const link of related){if(!C.linkHref(link.url))continue;parts.push(paragraph('','Normal',hyperlink(link,C.linkLabel(link,language))));}}
  parts.push(paragraph('来源：'+doc.url+'\n'+(zh?'中文辅助译文，业务规则以原文为准。':'OTTO 官方原文归档。'),'Metadata'));
  await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(isCancelled())return null;
  const documentXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+parts.join('')+'<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>';
  const rels='<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+relationships.map(r=>'<Relationship Id="'+r.id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/'+r.type+'" Target="'+xml(r.target)+'"'+(r.external?' TargetMode="External"':'')+'/>').join('')+'</Relationships>';
  const styles='<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Microsoft YaHei"/><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Metadata"><w:name w:val="Metadata"/><w:basedOn w:val="Normal"/><w:rPr><w:sz w:val="20"/><w:color w:val="666666"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Metadata"/></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="245CCE"/><w:u w:val="single"/></w:rPr></w:style></w:styles>';
  return zip([{name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'},{name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="document" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'},{name:'word/document.xml',data:documentXml},{name:'word/styles.xml',data:styles},{name:'word/_rels/document.xml.rels',data:rels},...media]);
 }
 root.OttoKnowledgeDocx={build,zip};
})(globalThis);
