// Read saved Windows accessibility text only. No browser or network access.
export function nativeArticleBody(tree){
 const lines=String(tree||'').split('\n');
 const start=lines.findIndex(line=>/group \(文章\)/.test(line));
 const end=lines.findIndex((line,index)=>index>start&&/Chatter Publisher|text \(标题\) You might also be interested|group \(页脚\)/.test(line));
 if(start<0||end<0)return null;
 const parts=[];let missingAssets=0;
 const valueOf=line=>line.match(/\d+ (?:text \((?:文本|标题)\)|hyperlink \(链接\)|list item \(列表项目\)|data item \(项\)) ?(.*)$/)?.[1]?.replace(/ Value: [^\s]+(?: ID: .*)?$/,'').trim();
 const words=value=>value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 for(let i=start+1;i<end;i++){
  const line=lines[i],indent=line.match(/^\s*/)[0].length,next=lines[i+1]||'';
  if(/\d+ image \(/.test(line))missingAssets++;
  if(/\d+ data item \(行\)/.test(line))parts.push('\n');
  if(/\d+ data item \(项\)/.test(line)){
   parts.push((valueOf(line)||'')+' | ');
   let stop=i+1;
   while(stop<end&&lines[stop].match(/^\s*/)[0].length>indent)stop++;
   missingAssets+=lines.slice(i+1,stop).filter(l=>/\d+ image \(/.test(l)).length;
   i=stop-1;continue;
  }
  if(next.match(/^\s*/)[0].length>indent){
   // UIA sometimes exposes prose only on the list item while its children
   // expose a single embedded link. Keep the complete accessible name.
   const own=valueOf(line);
   let stop=i+1;
   while(stop<end&&lines[stop].match(/^\s*/)[0].length>indent)stop++;
   const descendants=lines.slice(i+1,stop).map(valueOf).filter(Boolean).join(' ');
   if(own&&words(own).length>words(descendants).length){
    parts.push('\n\n'+own.replace(/•\s*/g,'\n• ')+'\n\n');
    missingAssets+=lines.slice(i+1,stop).filter(l=>/\d+ image \(/.test(l)).length;
    i=stop-1;
   }
   continue;
  }
  const text=line.match(/\d+ (text \((?:文本|标题)\)|hyperlink \(链接\)|list item \(列表项目\)) ?(.*)$/);
  if(text){
   const value=text[2].replace(/ Value: [^\s]+(?: ID: .*)?$/,'').trim();
   if(!value){parts.push('\n\n');continue;}
   if(text[1].startsWith('list item'))parts.push('\n• '+value+'\n');
   else if(text[1].includes('标题'))parts.push('\n\n'+value+'\n\n');
   else parts.push(value+' ');
  }
 }
 const body=parts.join('').replace(/[ \t]+\n/g,'\n').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 return body.length>=12?{body,missingAssets}:null;
}
