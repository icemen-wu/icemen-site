import {OttoKnowledgeState} from './otto-knowledge.js';
export {OttoKnowledgeState};
const origins=new Set(['https://icemen.bond','http://127.0.0.1:8778']);
const methods=new Map([['/api/knowledge','GET'],['/api/knowledge/image','GET'],['/api/knowledge/import','POST'],['/api/knowledge/links','POST'],['/api/knowledge/translate','POST']]);
function response(request,data,status){const origin=request.headers.get('Origin'),headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-OTTO-Knowledge-Version':'inline-links-v1',Vary:'Origin'};if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;return new Response(data===null?null:JSON.stringify(data),{status,headers});}
export default {async fetch(request,env){
 const origin=request.headers.get('Origin'),path=new URL(request.url).pathname;
 if(origin&&!origins.has(origin))return response(request,{error:'origin_denied',message:'请求来源无效。'},403);
 if(!methods.has(path))return response(request,{error:'not_found',message:'接口不存在。'},404);
 if(request.method==='OPTIONS'){const r=response(request,null,204);r.headers.set('Access-Control-Allow-Methods',methods.get(path)+', OPTIONS');r.headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');r.headers.set('Access-Control-Max-Age','600');return r;}
 if(request.method!==methods.get(path))return response(request,{error:'method_not_allowed',message:'请求方法无效。'},405);
 const authorization=request.headers.get('Authorization');if(!authorization?.startsWith('Bearer '))return response(request,{error:'unauthorized',message:'请登录工作台后查看文档。'},401);
 try{
  const session=await env.AUTH_SERVICE.fetch(new Request('https://internal/api/session',{headers:{Authorization:authorization,...(origin?{Origin:origin}:{})}}));
  let moduleAccess=false;
  if(!session.ok&&session.status===401){
   const moduleSession=await env.AUTH_SERVICE.fetch(new Request('https://internal/api/module-session?moduleId=otto-knowledge',{headers:{Authorization:authorization}}));
   if(!moduleSession.ok)return response(request,{error:'unauthorized',message:'登录已失效，请重新进入。'},401);
   moduleAccess=true;
  }else if(!session.ok)return response(request,{error:'session_unavailable',message:'暂时无法核验工作台登录，请稍后重试。'},503);
  if(moduleAccess&&request.method==='POST'&&path!=='/api/knowledge/translate')return response(request,{error:'knowledge_read_only',message:'公开文档库仅允许阅读、搜索、下载和翻译；资料管理请使用工作台登录。'},403);
  const stub=env.OTTO_KNOWLEDGE.get(env.OTTO_KNOWLEDGE.idFromName('otto-helpdesk')),r=await stub.fetch(request),headers=new Headers(r.headers);headers.set('X-OTTO-Knowledge-Version','inline-links-v1');return new Response(r.body,{status:r.status,headers});
 }catch{return response(request,{error:'knowledge_unavailable',message:'知识库服务暂时不可用，请重试。'},503);}
}};
