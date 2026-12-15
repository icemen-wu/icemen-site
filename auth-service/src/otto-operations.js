import '../../assets/otto-rules-core.js';
import '../../assets/otto-analysis-core.js';
import {handleOttoAnalysis} from './otto-analysis.js';

const C=globalThis.OttoRulesCore,P='otto:operations:v1:',LIMIT=500;
function fail(status,code,message){throw Object.assign(new Error(message),{status,code});}
async function digest(value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function handleOttoOperations(request,ctx,{readJson,json,env}){
  const storage=ctx.storage,base=await storage.get(P+'config')||{revision:0,rules:C.defaults()};
  const ids=await storage.get(P+'index')||[];
  const load=async()=>{const rows=[];for(let at=0;at<ids.length;at+=100){const keys=ids.slice(at,at+100).map(id=>P+'proposal:'+id),values=await storage.get(keys);rows.push(...keys.map(key=>values.get(key)).filter(Boolean));}return rows;};
  const list=async()=>({config:base,proposals:await load(),journal:[...(await storage.list({prefix:P+'event:',reverse:true,limit:500})).values()],executionMode:'manual',limit:LIMIT});
  if(request.method==='GET')return json(await list());
  const input=await readJson(request);
  const event=async(action,detail)=>{const now=new Date().toISOString();await storage.put(P+'event:'+now+':'+crypto.randomUUID(),{at:now,action,detail});const old=await storage.list({prefix:P+'event:',reverse:true,limit:600});for(const key of [...old.keys()].slice(500))await storage.delete(key);};
  if(input.action==='saveRules'){
    if(input.revision!==base.revision)fail(409,'rules_conflict','规则已被其他同事更新，请重新加载后再保存。');
    let rules;try{rules=C.validate(input.rules);}catch(e){fail(400,'invalid_rules',e.message);}
    base.rules=rules;base.revision++;await storage.put(P+'config',base);await event('rules_saved','保存 '+rules.length+' 条规则，版本 '+base.revision);return json(await list());
  }
  if(input.action==='review'){
    const item=typeof input.id==='string'?await storage.get(P+'proposal:'+input.id):null;
    if(!item)fail(404,'proposal_missing','建议不存在。');
    const transitions={pending:['approved','dismissed'],approved:['manual_done','dismissed']};
    if(!transitions[item.status]?.includes(input.status))fail(409,'invalid_transition','建议状态已变化，请重新加载。');
    const note=String(input.note||'').trim();if(note.length>500||(input.status==='manual_done'&&!note))fail(400,'note_required','手工处理后请填写结果说明（最多 500 字）。');
    item.status=input.status;item.note=note;item.updatedAt=new Date().toISOString();await storage.put(P+'proposal:'+item.id,item);await event(input.status,item.label+' · '+item.ruleName+(note?' · '+note:''));return json(await list());
  }
  if(input.action==='run'){
    const {from,to}=input;
    if(!globalThis.OttoAnalysisCore.validRange({from,to}))fail(400,'invalid_range','请选择德国昨日之前最近 90 天内的有效日期区间。');
    const enabled=base.rules.filter(r=>r.enabled),snapshots=new Map(),warnings=[],now=new Date().toISOString();let matched=0,created=0;
    for(const type of new Set(enabled.map(r=>C.templates[r.kind].source))){
      let data;
      try{data=await handleOttoAnalysis(new Request('https://internal/api/otto/analysis?'+new URLSearchParams({type,from,to})),ctx,{readJson,json:d=>d,env});}catch(e){warnings.push(type+'：'+(e.code?e.message:'数据读取失败'));continue;}
      if(!data.snapshot?.complete||data.clientError||data.job?.status==='error'||data.job?.status==='running'){warnings.push(data.label+'：请先完成当前区间同步后再生成建议。');continue;}
      if(type!=='inventory'&&(data.snapshot.range?.from!==from||data.snapshot.range?.to!==to)){warnings.push(data.label+'：缓存日期不匹配。');continue;}
      snapshots.set(type,data.snapshot);
    }
    for(const rule of enabled){
      const type=C.templates[rule.kind].source,snapshot=snapshots.get(type);if(!snapshot)continue;
      for(const hit of C.evaluate(rule,snapshot.rows)){
        matched++;
        const basis=type==='inventory'?{snapshot:snapshot.updatedAt}:{from,to};
        const id=await digest(JSON.stringify({rule,identity:hit.key,basis}));
        if(ids.includes(id))continue;
        if(ids.length>=LIMIT){if(!warnings.includes('建议保存已达 500 条上限。'))warnings.push('建议保存已达 500 条上限。');continue;}
        const proposal={id,ruleId:rule.id,ruleName:rule.name,kind:rule.kind,source:type,label:hit.label,campaignId:hit.campaignId,sku:hit.sku,metrics:hit.metrics,action:hit.action,status:'pending',createdAt:now,updatedAt:now,range:type==='inventory'?null:{from,to},snapshotAt:snapshot.updatedAt,ruleSnapshot:rule};
        await storage.put(P+'proposal:'+id,proposal);ids.unshift(id);created++;
      }
    }
    await storage.put(P+'index',ids);await event('run','规则检查 '+from+' 至 '+to+'：命中 '+matched+' 条，新增 '+created+' 条'+(warnings.length?'；'+warnings.join('；'):''));
    return json({...await list(),run:{matched,created,warnings}});
  }
  fail(400,'invalid_action','不支持的运营操作。');
}
