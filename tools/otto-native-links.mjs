// Restore source hyperlinks from already saved accessibility captures.
// This only reads captured data; it does not access a browser or a network.
export function nativeArticleLinks(tree,body){
 const lines=String(tree||'').split('\n'),start=lines.findIndex(l=>/group \(文章\)/.test(l));
 const boundary=lines.findIndex((l,i)=>i>start&&/Chatter Publisher|text \(标题\) You might also be interested|group \(页脚\)/.test(l));
 const footer=lines.findIndex((l,i)=>i>boundary&&/group \(页脚\)/.test(l));
 if(start<0||boundary<0)return [];
 const result=[];let cursor=0;
 for(let i=start;i<(footer<0?lines.length:footer);i++){
  const m=lines[i].match(/hyperlink \(链接\) (.*?) Value: (https:\/\/[^\s]+)/);if(!m)continue;
  const name=m[1].split(' Description: ')[0].trim(),description=m[1].match(/ Description: (https:\/\/account\.otto\.market\/s\/article\/[^\s]+)/)?.[1];let url=m[2];if(!name)continue;
  if(description&&url.startsWith('https://loop.usercontent.microsoft/'))url=description;
  if(i>=boundary){result.push({kind:'related',name,url});continue;}
  const normalized=body.replace(/\u00a0/g,' '),needle=name.replace(/\u00a0/g,' ');let anchor=cursor;
  const findLabel=(text,label,from)=>{let at=text.indexOf(label,from);while(at>0&&/^[A-Za-z0-9_]/.test(label)&&/[A-Za-z0-9_]/.test(text[at-1]))at=text.indexOf(label,at+1);return at;};
  // A heading can contain the same words as a later hyperlink. Locate the
  // preceding captured text span before choosing a repeated label.
  for(let j=i-1;j>=Math.max(start,i-30);j--){if(/hyperlink \(链接\)/.test(lines[j]))break;const text=lines[j].match(/text \(文本\) (.+)$/)?.[1]?.replace(/\u00a0/g,' ');if(!text?.trim()||text.length>2000)continue;const at=normalized.indexOf(text,cursor);if(at>=0&&normalized.indexOf(text,at+1)<0){const end=at+text.length,next=findLabel(normalized,needle,end);if(next>=0&&next-end<500)anchor=end;break;}}
  let index=findLabel(body,name,anchor);
  if(index<0)index=findLabel(normalized,needle,anchor);
  if(index<0){if(!result.some(l=>l.kind==='inline'&&l.url===url))result.push({kind:'inline',name,url});continue;}
  result.push({kind:'inline',name,url,text:body.slice(index,index+name.length),start:index});cursor=index+name.length;
 }
 return result.filter((l,i)=>!result.slice(0,i).some(p=>p.kind===l.kind&&p.url===l.url&&p.start===l.start&&p.name===l.name));
}
