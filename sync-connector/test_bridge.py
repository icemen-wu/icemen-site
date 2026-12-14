import datetime as dt
import json
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock
import bridge


def packet(meta, rows):
    return {'content': [{'type': 'text', 'text': json.dumps(meta) + '\n' + json.dumps(rows)}]}


class BridgeTests(unittest.TestCase):
    def test_financial_attributes_do_not_change_financial_measures(self):
        rows=[{'group_name':'A','profit_gross':-12.34,'income_gross':100}, {'group_name':'未知','profit_gross':None}]
        cache={'A':{'schema':3,'at':100,'model':'M','brand':'B','category':'C','category_l1':'一级','category_l2':'二级','category_l3':'三级','market':'DE','developer':'D','grade':'A'}}
        bridge.enrich_finance_products(object(),rows,cache,100)
        self.assertEqual(rows[0]['model'],'M')
        self.assertEqual(rows[0]['category_l2'],'二级')
        self.assertEqual(rows[0]['profit_gross'],-12.34)
        self.assertIsNone(rows[1]['profit_gross'])

    def test_sales_platform_is_from_exact_account_not_customer_source_id(self):
        class Fake:
            def call(self,name,args):
                return packet({'total':'2','completeness':{'status':'complete','safe_for_aggregate':True},'query_context':{'filters':args['filters']}},[
                    {'isa_id':'1','account':'测试店铺','platform_code':'平台甲'},
                    {'isa_id':'2','account':'测试店铺-其他','platform_code':'平台乙'}])
        rows=[{'store':'测试店铺','platform':'来源 #90'}]
        bridge.enrich_order_platforms(Fake(),rows,{},100)
        self.assertEqual(rows[0]['platform'],'平台甲')
        self.assertEqual(rows[0]['source'],'90')
        class Ambiguous:
            def call(self,name,args):
                return packet({'total':'2','completeness':{'status':'complete','safe_for_aggregate':True},'query_context':{'filters':args['filters']}},[
                    {'isa_id':'1','account':'测试店铺','platform_code':'平台甲'},
                    {'isa_id':'2','account':'测试店铺','platform_code':'平台乙'}])
        unresolved=[{'store':'测试店铺','platform':'来源 #90'}]
        bridge.enrich_order_platforms(Ambiguous(),unresolved,{},100)
        self.assertEqual(unresolved[0]['platform'],'来源 #90')

    def test_manual_order_refresh_bypasses_local_cache(self):
        for force in (False,True):
            with tempfile.TemporaryDirectory() as directory:
                private=Path(directory);folder=private/'order-cache';folder.mkdir()
                for basis in bridge.ORDER_BASES:
                    (folder/('2026-12-01-'+basis+'.json')).write_text(json.dumps({'schema':1,'at':bridge.time.time(),'orders':{'status':'complete','rows':[],'receipt':{'complete':True,'total':0}}}),encoding='utf-8')
                with patch.object(bridge,'MCP',return_value=object()),patch.object(bridge,'collect_orders',return_value=[]) as collect,patch.object(bridge,'enrich_orders',side_effect=lambda m,r,c,n:r):
                    cloud=MagicMock()
                    bridge.process_orders_job(cloud,'unused',{'kind':'orders','force':force,'range':{'from':'2026-12-01','to':'2026-12-01'}},private)
                    self.assertEqual(collect.call_count,3 if force else 0)
                    self.assertEqual(cloud.post.call_args.args[0],'orders-result')

    def test_order_windows_reconcile_and_remove_customer_information(self):
        class Fake:
            def call(self, name, args):
                left,right=map(dt.datetime.fromisoformat,args['filters']['time_value'])
                rows=[]
                for index in range(130):
                    when=dt.datetime(2026,12,1)+dt.timedelta(minutes=index*10)
                    if not left<=when<=right:continue
                    raw={field:'' for field in bridge.ORDER_FIELDS}
                    raw.update(so_id=str(index),pay_time=str(when),create_time=str(when),ship_time=str(when),total_price='10',currency='EUR',exchange_rate_rmb='7',order_source_id='90',account='OTTO',country_code='DE',is_pay='1',order_status='0',order_state='2',email='never-persist',product_list=[{'sku':'A','seller_sku':'CHANNEL-A','qty':'2','product_price':'3','buyer':'never-persist'}])
                    rows.append({key:raw[key] for key in args['fields']})
                total=len(rows);limit=args['page_size']
                return packet({'total':str(total),'summary_row_indexes':[],'query_context':{'filters':args['filters']},'completeness':{'status':'complete' if total<=limit else 'partial','safe_for_aggregate':total<=limit}},rows[:limit])
        rows=bridge.collect_orders(Fake(),'2026-12-01','pay_time')
        self.assertEqual(len(rows),130)
        self.assertEqual(rows[0]['amount'],70)
        self.assertEqual(rows[0]['items'][0]['amount'],42)
        self.assertEqual(rows[0]['items'][0]['channel_sku'],'CHANNEL-A')
        self.assertNotIn('never-persist',json.dumps(rows))

    def test_catalog_requires_complete_exact_skus(self):
        class Fake:
            def category_paths(self):
                return {'20':{'code':'10-20','category_l1':'一级品类','category_l2':'二级品类'}}
            def call(self,name,args):
                row=dict(sku='A',pc_name='二级品类',pc_code='10-20-',sm_name='型号',sb_name='品牌',developer_name='开发',grade='B',country_code='DE')
                return packet({'total':1,'completeness':{'status':'complete','safe_for_aggregate':True}},[row])
        rows=[{'items':[{'sku':'A','channel_sku':'CHANNEL-A'}]}]
        bridge.enrich_orders(Fake(),rows,{},100)
        self.assertEqual(rows[0]['items'][0]['brand'],'品牌')
        self.assertEqual(rows[0]['items'][0]['market'],'DE')
        self.assertEqual(rows[0]['items'][0]['category_l1'],'一级品类')
        self.assertEqual(rows[0]['items'][0]['category_l2'],'二级品类')
        self.assertEqual(rows[0]['items'][0]['category_l3'],'')

    def test_category_tree_validates_real_paths_and_invalidates_numeric_cache(self):
        tree=[{'pc_id':'1','pc_pid':'0','pc_level':'1','pc_code':'1-','pc_name':'出行',
            'children':[{'pc_id':'2','pc_pid':'1','pc_level':'2','pc_code':'1-2-','pc_name':'童车',
                'children':[{'pc_id':'3','pc_pid':'2','pc_level':'3','pc_code':'1-2-3','pc_name':'系列'}]}]}]
        paths=bridge.parse_category_paths('var categorys = '+json.dumps(tree)+'; ignored();')
        self.assertEqual(paths['3']['category_l3'],'系列')
        class Fake:
            def category_paths(self):return paths
            def call(self,name,args):
                return packet({'total':1,'completeness':{'status':'complete','safe_for_aggregate':True}},
                    [dict(sku='A',pc_name='系列',pc_code='1-2-3',sm_name='',sb_name='',developer_name='',grade='',country_code='')])
        cache={'A':{'at':100,'category_l1':'1','category_l2':'2','category_l3':'3'}}
        orders=[{'items':[{'sku':'A','amount':123,'category_l1':'1'}]}]
        bridge.enrich_orders(Fake(),orders,cache,100)
        self.assertEqual([orders[0]['items'][0]['category_l'+str(i)] for i in (1,2,3)],['出行','童车','系列'])
        self.assertEqual(orders[0]['items'][0]['amount'],123)
        tree[0]['children'][0]['pc_pid']='99'
        with self.assertRaises(bridge.SyncError):bridge.parse_category_paths('var categorys = '+json.dumps(tree))
        with self.assertRaises(bridge.SyncError):bridge.parse_category_paths('var categorys = evil();')

    def test_catalog_ignores_erp_alias_matches_and_keeps_absent_attributes_unknown(self):
        class Fake:
            def category_paths(self):return {}
            def call(self,name,args):
                if args['module'] != bridge.CATALOG_MODULE:
                    return packet({'total':0,'completeness':{'status':'complete','safe_for_aggregate':True}},[])
                row=dict(sku='A-ALIAS',pc_name='wrong',sm_name='wrong',sb_name='wrong',developer_name='wrong',grade='wrong',country_code='wrong')
                return packet({'total':1,'completeness':{'status':'complete','safe_for_aggregate':True}},[row])
        rows=[{'items':[{'sku':'A','amount':10}]}];cache={}
        bridge.enrich_orders(Fake(),rows,cache,100)
        self.assertEqual(rows[0]['items'][0]['model'],'')
        self.assertEqual(rows[0]['items'][0]['amount'],10)
        self.assertNotIn('A-ALIAS',cache)

    def test_legacy_catalog_uses_exact_pku_and_erp_public_category(self):
        class Fake:
            def category_paths(self):return {'5':{'code':'5','category_l1':'公共类目'}}
            def call(self,name,args):
                rows=[] if args['module']==bridge.CATALOG_MODULE else [dict(pku='A',pc_id='0',pc_code='',sm_name='',sb_name='',grade='',country_code='')]
                return packet({'total':len(rows),'completeness':{'status':'complete','safe_for_aggregate':True}},rows)
        rows=[{'items':[{'sku':'A','amount':123}]}];cache={}
        bridge.enrich_orders(Fake(),rows,cache,100)
        self.assertEqual(rows[0]['items'][0]['category_l1'],'公共类目')
        self.assertEqual(rows[0]['items'][0]['category_l3'],'')
        self.assertEqual(rows[0]['items'][0]['amount'],123)

    def test_day_cache_avoids_requerying_complete_historical_days(self):
        dataset={'status':'complete','rows':[],'receipt':{'complete':True,'total':0}}
        with tempfile.TemporaryDirectory() as directory, patch.object(bridge,'collect',return_value=dataset) as collect:
            first=bridge.collect_cached_day(object(),'2026-12-01',Path(directory))
            second=bridge.collect_cached_day(object(),'2026-12-01',Path(directory))
            self.assertEqual(collect.call_count,4)
            self.assertEqual(first,second)

    def test_failed_day_is_retried_and_never_persisted_as_zero(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(bridge,'collect',side_effect=bridge.SyncError('Unavailable')) as collect:
            result=bridge.collect_cached_day(object(),'2026-12-01',Path(directory))
            self.assertTrue(all(value['status']=='unavailable' for value in result['datasets'].values()))
            self.assertFalse((Path(directory)/'2026-12-01.json').exists())
            bridge.collect_cached_day(object(),'2026-12-01',Path(directory))
            self.assertEqual(collect.call_count,8)

    def test_day_merge_sums_matching_skus_and_keeps_missing_values(self):
        def one(day,value,orders):
            row={'group_name':'SKU A',**{field:value for field in bridge.METRICS},'order_count':orders}
            sets={name:{'status':'complete','rows':[row]} for name in ('platforms','products')}
            sets['daily']={'status':'complete','rows':[{**row,'group_name':day}]}
            sets['refunds']={'status':'complete','rows':[{'id':day,'apply_time':day+' 12:00:00'}]}
            return {'datasets':sets}
        result=bridge.merge_day_datasets([one('2026-12-01','1,200',None),one('2026-12-02','30',2)])
        self.assertEqual(result['products']['rows'][0]['income_gross'],1230)
        self.assertIsNone(result['products']['rows'][0]['order_count'])
        self.assertEqual(result['daily']['receipt']['total'],2)
        self.assertEqual(result['refunds']['receipt']['total'],2)

    def test_cloud_prefers_ipv4_and_keeps_ipv6_fallback(self):
        candidates = [(bridge.socket.AF_INET6, 1, 6, '', ('::1', 443, 0, 0)),
                      (bridge.socket.AF_INET, 1, 6, '', ('127.0.0.1', 443))]
        for ipv4_fails in (False, True):
            streams = [MagicMock(), MagicMock()]
            if ipv4_fails:
                streams[0].connect.side_effect = OSError('IPv4 unavailable')
            with patch.object(bridge.socket, 'getaddrinfo', return_value=list(candidates)), patch.object(bridge.socket, 'socket', side_effect=streams) as factory:
                stream = bridge.ipv4_first_connection(('example.com', 443), 15)
                self.assertEqual(factory.call_args_list[0].args[0], bridge.socket.AF_INET)
                self.assertIs(stream, streams[1] if ipv4_fails else streams[0])
                if ipv4_fails:
                    streams[0].close.assert_called_once()
                    self.assertEqual(factory.call_args_list[1].args[0], bridge.socket.AF_INET6)

    def test_withheld_results_cannot_be_aggregated(self):
        with self.assertRaises(bridge.SyncError):
            bridge.parse_result({'isError': True, 'content': [{'type': 'text', 'text': '{"completeness":{"status":"blocked"}}\n[]'}]})

    def test_report_pages_remove_page_summaries(self):
        class Fake:
            def call(self, name, args):
                page = args['page']
                rows = [{'group_name': '汇总'}] + [dict(group_name='SKU'+str(n), **{k: 1 for k in bridge.METRICS}) for n in range((page-1)*200, min(page*200, 201))]
                return packet({'total': 201, 'detail_returned': len(rows)-1, 'summary_row_indexes': [0], 'query_context': {'filters': args['filters']}, 'completeness': {'status': 'partial', 'has_more': page == 1}}, rows)
        result = bridge.collect(Fake(), 'products', {'from': '2026-12-01', 'to': '2026-12-07'})
        self.assertEqual(len(result['rows']), 201)
        self.assertEqual(result['receipt']['summaryRowsRemoved'], 2)

    def test_reordered_duplicate_report_page_is_rejected(self):
        class Fake:
            def call(self, name, args):
                rows = [dict(group_name='SKU'+str(n), **{k: 1 for k in bridge.METRICS}) for n in range(200 if args['page'] == 1 else 1)]
                return packet({'total': 201, 'detail_returned': len(rows), 'summary_row_indexes': [], 'query_context': {'filters': args['filters']}, 'completeness': {'status': 'partial', 'has_more': args['page'] == 1}}, rows)
        with self.assertRaises(bridge.SyncError):
            bridge.collect(Fake(), 'products', {'from': '2026-12-01', 'to': '2026-12-07'})

    def test_refund_windows_are_disjoint_and_reconciled(self):
        class Fake:
            def call(self, name, args):
                left, right = map(dt.datetime.fromisoformat, args['filters']['date_range'])
                all_rows = []
                for i in range(700):
                    stamp = dt.datetime(2026, 12, 1) + dt.timedelta(seconds=i*150)
                    if left <= stamp <= right:
                        row = {key: '' for key in bridge.REFUND_FIELDS}
                        row.update(id=str(i), apply_time=str(stamp), order_refund_price_rmb='1')
                        all_rows.append({key: row[key] for key in args['fields']})
                total = len(all_rows)
                return packet({'total': total, 'summary_row_indexes': [], 'query_context': {'filters': args['filters']}, 'completeness': {'status': 'complete' if total <= 500 else 'partial', 'safe_for_aggregate': total <= 500}}, all_rows[:500])
        result = bridge.collect(Fake(), 'refunds', {'from': '2026-12-01', 'to': '2026-12-02'})
        self.assertEqual(len(result['rows']), 700)
        self.assertEqual(len({row['id'] for row in result['rows']}), 700)
        self.assertGreater(result['receipt']['validatedWindows'], 2)

    def test_sse_result(self):
        self.assertEqual(bridge.decode_rpc(b'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\n')['result'], {'ok': True})


if __name__ == '__main__':
    unittest.main()
