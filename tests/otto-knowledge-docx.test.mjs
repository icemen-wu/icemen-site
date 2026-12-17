import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/otto-knowledge-core.js';
import '../assets/otto-knowledge-docx.js';

const picture='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=';
const documents=['First','Second'].map((title,index)=>({
 title,titleZh:['第一篇','第二篇'][index],body:title+' complete body',bodyZh:['第一篇完整正文','第二篇完整正文'][index],
 category:'Products',url:'https://account.otto.market/s/article/'+title,assetsVerified:true,
 images:[{data:picture,alt:title+' diagram'}],links:[{name:title+' reference',url:'https://example.test/'+title}]
}));
function unpack(bytes){
 const data=Buffer.from(bytes),files=new Map();let offset=0;
 while(data.readUInt32LE(offset)===0x04034b50){
  const size=data.readUInt32LE(offset+18),nameLength=data.readUInt16LE(offset+26),extraLength=data.readUInt16LE(offset+28);
  const start=offset+30+nameLength+extraLength,name=data.subarray(offset+30,offset+30+nameLength).toString();
  assert.ok(!files.has(name),'ZIP entries must be unique');files.set(name,data.subarray(start,start+size));offset=start+size;
 }
 return files;
}
test('one Word package contains all selected articles with unique image and link relationships',async()=>{
 const files=unpack(await OttoKnowledgeDocx.build(documents,'zh'));
 assert.ok(files.has('word/document.xml'));assert.ok(![...files.keys()].some(name=>name.endsWith('.docx')));
 const xml=files.get('word/document.xml').toString(),rels=files.get('word/_rels/document.xml.rels').toString();
 for(const text of ['第一篇','第二篇','第一篇完整正文','第二篇完整正文','First diagram','Second diagram','First reference','Second reference'])assert.ok(xml.includes(text),text);
 assert.ok(xml.indexOf('第一篇完整正文')<xml.indexOf('第二篇完整正文'));
 assert.equal((xml.match(/<w:pageBreakBefore\/>/g)||[]).length,1);
 const ids=[...rels.matchAll(/<Relationship Id="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const [,id]of xml.matchAll(/r:(?:embed|id)="([^"]+)"/g))assert.ok(ids.includes(id),'relationship '+id+' resolves');
 assert.equal([...files.keys()].filter(name=>name.startsWith('word/media/')).length,2);
 for(const data of [...files].filter(([name])=>name.startsWith('word/media/')).map(([,data])=>data))assert.deepEqual(data,Buffer.from(picture.split(',')[1],'base64'));
});
test('body-only combined Word omits optional media and related resources in either language',async()=>{
 for(const language of ['original','zh']){
  const files=unpack(await OttoKnowledgeDocx.build(documents,language,{includeLinks:false,includeImages:false}));
  const xml=files.get('word/document.xml').toString(),rels=files.get('word/_rels/document.xml.rels').toString();
  for(const doc of documents)assert.ok(xml.includes(language==='zh'?doc.bodyZh:doc.body));
  assert.doesNotMatch(xml,/reference|文中链接与相关资料|<w:drawing>/);assert.doesNotMatch(rels,/example\.test|media\//);
  assert.equal([...files.keys()].filter(name=>name.startsWith('word/media/')).length,0);
 }
});
test('combined Word generation can be cancelled between articles and requires complete Chinese',async()=>{
 let count=0;assert.equal(await OttoKnowledgeDocx.build(documents,'zh',{isCancelled:()=>++count>1}),null);
 await assert.rejects(OttoKnowledgeDocx.build([...documents,{...documents[0],bodyZh:''}],'zh'),/中文翻译/);
});
