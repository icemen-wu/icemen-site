import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),X=require('../assets/vendor/xlsx-0.20.3.mini.min.js');
const elements=new Map(),context={XLSX:X,document:{getElementById:id=>{if(!elements.has(id))elements.set(id,{addEventListener(){}});return elements.get(id);}}};
vm.runInNewContext(await readFile(new URL('../assets/otto-basic-info.js',import.meta.url),'utf8'),context);

test('base information exports genuine Excel with complete fields, typed identifiers and unchanged amounts',()=>{
 const rows=[{orderNumber:'cbn429szr2',orderId:'90071992547409931234',ean:'0012345678901',customerName:'Test Customer',amount:1.25,title:'=LITERAL()',missing:null,enabled:true},{orderNumber:'second',orderId:'id-2',ean:'0000000000002',customerName:'Test 2',amount:2.75,title:'普通文本',missing:null,enabled:false}],columns=Object.keys(rows[0]).map(key=>({key,label:key}));
 const book=context.OttoBasicInfo.buildWorkbook(rows,columns,[['数据来源','OTTO Market API'],['导出范围','所选日期范围全部基础明细']]),bytes=Buffer.from(X.write(book,{type:'buffer',bookType:'xlsx',compression:true}));assert.equal(bytes.subarray(0,2).toString(),'PK');
 const saved=X.read(bytes,{type:'buffer'});assert.deepEqual(saved.SheetNames,['基础信息','导出说明']);const data=X.utils.sheet_to_json(saved.Sheets['基础信息']);assert.equal(data.length,rows.length);assert.equal(data[0].orderNumber,'cbn429szr2');assert.equal(data[0].orderId,rows[0].orderId);assert.equal(data[0].ean,'0012345678901');assert.equal(data[0].customerName,rows[0].customerName);assert.equal(data.reduce((n,r)=>n+r.amount,0),4);assert.equal(saved.Sheets['基础信息'].F2.t,'s');assert.equal(saved.Sheets['基础信息'].F2.f,undefined);assert.equal(data[0].enabled,true);assert.equal(data[1].enabled,false);assert.equal(data[0].missing,undefined);assert(saved.Sheets['基础信息']['!autofilter']);
});

test('empty complete datasets export their full field schema without manufacturing a data row',()=>{
 const book=context.OttoBasicInfo.buildWorkbook([],[{key:'orderNumber',label:'订单编号'},{key:'amount',label:'金额'}],[['明细行数',0]]),bytes=X.write(book,{type:'buffer',bookType:'xlsx'}),saved=X.read(bytes,{type:'buffer'});
 assert.equal(saved.Sheets['基础信息'].A1.v,'订单编号');assert.equal(saved.Sheets['基础信息'].B1.v,'金额');assert.equal(X.utils.sheet_to_json(saved.Sheets['基础信息']).length,0);
});
