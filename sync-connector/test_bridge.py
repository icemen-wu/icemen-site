import datetime as dt
import json
import unittest
from unittest.mock import patch, MagicMock
import bridge


def packet(meta, rows):
    return {'content': [{'type': 'text', 'text': json.dumps(meta) + '\n' + json.dumps(rows)}]}


class BridgeTests(unittest.TestCase):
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
