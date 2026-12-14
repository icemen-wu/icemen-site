"""Read-only ERP MCP -> private ICEMEN snapshots. No business data is written to Git."""
import argparse
import concurrent.futures
import datetime as dt
import http.client
import http.cookiejar
import json
import logging
import logging.handlers
import math
import os
import re
import socket
from pathlib import Path
import threading
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request

REPORT = '数据/利润分析/数据经营周报(新)'
REFUNDS = '品质/基础表/退款订单'
METRICS = ['income_gross', 'income_sales_gross', 'refund_income_gross', 'profit_gross',
           'sales_profit_gross', 'product_profit_gross', 'advertising_fee_gross',
           'purchase_gross', 'commission_gross', 'head_way_ship_fee',
           'overseas_warehouse_ship', 'order_qty', 'order_count']
REFUND_FIELDS = ['id', 'sku', 'apply_time', 'refund_time', 'order_refund_price_rmb',
                 'audit_state_text', 'first_refund_cause', 'second_refund_cause',
                 'sale_account', 'ship_country']


class SyncError(Exception):
    """Only fixed, non-sensitive messages are allowed outside the MCP client."""


def ipv4_first_connection(address, timeout=socket._GLOBAL_DEFAULT_TIMEOUT, source_address=None):
    # This workstation advertises IPv6 DNS answers without working IPv6 routing.
    # Preserve TLS hostname verification and retain IPv6 as a fallback.
    candidates = socket.getaddrinfo(*address, 0, socket.SOCK_STREAM)
    candidates.sort(key=lambda candidate: candidate[0] != socket.AF_INET)
    last_error = None
    for family, kind, protocol, _, target in candidates:
        stream = None
        try:
            stream = socket.socket(family, kind, protocol)
            if timeout is not socket._GLOBAL_DEFAULT_TIMEOUT:
                stream.settimeout(timeout)
            if source_address:
                stream.bind(source_address)
            stream.connect(target)
            return stream
        except OSError as error:
            last_error = error
            if stream is not None:
                stream.close()
    raise last_error or OSError('No usable synchronization address')


class CloudHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._create_connection = ipv4_first_connection


class CloudHTTPSHandler(urllib.request.HTTPSHandler):
    def https_open(self, request):
        return self.do_open(CloudHTTPSConnection, request, context=self._context)


def decode_rpc(raw):
    value = raw.decode('utf-8')
    if value.lstrip().startswith('{'):
        return json.loads(value)
    for line in value.splitlines():
        if line.startswith('data:'):
            try:
                packet = json.loads(line[5:].strip())
                if 'result' in packet or 'error' in packet:
                    return packet
            except ValueError:
                continue
    raise SyncError('MCP 响应格式不可用')


def parse_result(result):
    content = '\n'.join(block.get('text', '') for block in result.get('content', []) if block.get('type') == 'text')
    decoder = json.JSONDecoder()
    try:
        meta, end = decoder.raw_decode(content.lstrip())
        remaining = content.lstrip()[end:].lstrip()
        rows = json.loads(remaining) if remaining else None
    except (ValueError, TypeError):
        raise SyncError('MCP 未返回可校验的结构化数据') from None
    if result.get('isError') or meta.get('completeness', {}).get('status') == 'blocked':
        raise SyncError('ERP 返回不完整或被扣留的数据')
    if not isinstance(rows, list):
        raise SyncError('MCP 明细格式不可用')
    return meta, rows


class MCP:
    def __init__(self, config_path):
        with open(config_path, 'rb') as stream:
            config = tomllib.load(stream)
        server = config.get('mcp_servers', {}).get('erp-mcp')
        if not server or not server.get('url'):
            raise SyncError('未找到 ERP MCP 配置')
        self.url = server['url']
        self.erp_credentials = dict(server.get('http_headers', {}))
        self.headers = dict(server.get('http_headers', {}))
        self.headers.update({'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'User-Agent': 'ICEMEN-Readonly-Sync/1.0'})
        self.request_id = 0
        self.lock = threading.Lock()
        self.session = None
        self.rpc('initialize', {'protocolVersion': '2024-11-05', 'capabilities': {},
                               'clientInfo': {'name': 'icemen-readonly-sync', 'version': '1.0'}})
        self.rpc('notifications/initialized', notification=True)

    def rpc(self, method, params=None, notification=False):
        with self.lock:
            self.request_id += 1
            request_id = self.request_id
        payload = {'jsonrpc': '2.0', 'method': method}
        if not notification:
            payload['id'] = request_id
        if params is not None:
            payload['params'] = params
        headers = dict(self.headers)
        if self.session:
            headers['Mcp-Session-Id'] = self.session
        request = urllib.request.Request(self.url, data=json.dumps(payload).encode(), headers=headers, method='POST')
        try:
            with urllib.request.urlopen(request, timeout=150) as response:
                if response.headers.get('Mcp-Session-Id'):
                    self.session = response.headers['Mcp-Session-Id']
                raw = response.read(4 * 1024 * 1024 + 1)
                if notification:
                    return {}
                if len(raw) > 4 * 1024 * 1024:
                    raise SyncError('MCP 响应超过读取上限')
                packet = decode_rpc(raw)
                if packet.get('error') or packet.get('id') != request_id:
                    raise SyncError('MCP 调用未完成')
                return packet.get('result', {})
        except (urllib.error.URLError, TimeoutError, OSError):
            raise SyncError('无法连接 ERP MCP') from None

    def call(self, name, args):
        if name not in {'query_report', 'query_module', 'diagnose'}:
            raise SyncError('只读连接器拒绝未登记的操作')
        for attempt in range(2):
            try:
                result = self.rpc('tools/call', {'name': name, 'arguments': args})
                if result.get('isError'):
                    raise SyncError('ERP MCP 返回查询错误')
                return result
            except SyncError:
                if attempt:
                    raise
                try:
                    self.rpc('tools/call', {'name': 'diagnose', 'arguments': {'test_login': False}})
                except SyncError:
                    pass
                time.sleep(2)

    def category_paths(self):
        # MCP exposes catalog IDs but not their parent names. Read the same
        # category tree embedded in the weekly-report page, using the existing
        # ERP account. Cookies/credentials remain in memory on this computer.
        base = 'https://idc.x-future.com'
        opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        try:
            with opener.open(base, timeout=45) as response:
                response.read(2 * 1024 * 1024)
            form = urllib.parse.urlencode({'userAccount': self.erp_credentials['X-IDC-Account'],
                'userPass': self.erp_credentials['X-IDC-Password'], 'verifyCode': ''}).encode()
            with opener.open(base+'/default/index/login', form, timeout=45) as response:
                result = json.load(response)
            if not result.get('ask'):
                raise SyncError('ERP 品类资料登录未完成')
            with opener.open(base+'/irb/irb-order-balance-record/data-weekly-report', timeout=60) as response:
                raw = response.read(8 * 1024 * 1024 + 1)
            if len(raw) > 8 * 1024 * 1024:
                raise SyncError('ERP 品类资料超过读取上限')
            return parse_category_paths(raw.decode('utf-8'))
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError):
            raise SyncError('无法读取 ERP 品类层级名称') from None


def parse_category_paths(page):
    match = re.search(r'\bvar\s+categorys\s*=\s*', page)
    if not match:
        raise SyncError('ERP 页面未返回品类树')
    try:
        tree, _ = json.JSONDecoder().raw_decode(page[match.end():])
        paths = {}
        def visit(nodes, parents=()):
            if not isinstance(nodes, list):
                raise ValueError()
            for node in nodes:
                code, name = str(node['pc_id']), node['pc_name']
                lineage = (*parents, (code, name))
                if (not code.isdigit() or not isinstance(name, str) or not name.strip()
                        or code in paths or len(lineage) > 3
                        or str(node['pc_level']) != str(len(lineage))
                        or str(node['pc_pid']) != (parents[-1][0] if parents else '0')
                        or [p for p in str(node['pc_code']).split('-') if p] != [p[0] for p in lineage]):
                    raise ValueError()
                paths[code] = {'code': '-'.join(p[0] for p in lineage),
                    **{'category_l'+str(index+1): part[1] for index, part in enumerate(lineage)}}
                visit(node.get('children', []), lineage)
        visit(tree)
        if not paths:
            raise ValueError()
        return paths
    except (ValueError, TypeError, KeyError):
        raise SyncError('ERP 品类树未通过层级校验') from None


def collect(mcp, name, range_value):
    if name == 'refunds':
        return collect_refunds(mcp, range_value)
    refund = name == 'refunds'
    groups = {'daily': ('time', 'time_day'), 'platforms': ('platform', 'platform'), 'products': ('sku', 'sku')}
    filters = {'date_range': [range_value['from'], range_value['to']]} if refund else {
        'delivery_date': [range_value['from'], range_value['to']],
        'group_type': groups[name][0], 'group_value': groups[name][1]}
    fields = REFUND_FIELDS if refund else ['group_name'] + METRICS
    args = {'module' if refund else 'report': REFUNDS if refund else REPORT,
            'filters': filters, 'fields': fields, 'page_size': 200, 'apply_defaults': True}
    rows, seen, expected, summaries = [], set(), None, 0
    limit = 50000 if refund else 15000 if name == 'products' else 2000
    for page in range(1, 252):
        result = mcp.call('query_module' if refund else 'query_report', {**args, 'page': page})
        meta, raw_rows = parse_result(result)
        completeness = meta.get('completeness', {})
        if completeness.get('status') not in ('complete', 'partial') or meta.get('missing_fields'):
            raise SyncError('ERP 数据缺字段或完整性未知')
        total = meta.get('total')
        if type(total) is not int or total < 0 or total > limit or (expected is not None and expected != total):
            raise SyncError('ERP 总条数变动或超出同步范围')
        expected = total
        actual_filters = meta.get('query_context', {}).get('filters', {})
        for key, value in filters.items():
            if actual_filters.get(key) != value:
                raise SyncError('ERP 返回的统计范围与请求不符')
        indexes = meta.get('summary_row_indexes', [])
        if any(type(i) is not int or i < 0 or i >= len(raw_rows) for i in indexes):
            raise SyncError('ERP 汇总行标记无效')
        details = [row for i, row in enumerate(raw_rows) if i not in indexes]
        summaries += len(indexes)
        expected_page = min(200, max(0, total - (page - 1) * 200))
        if len(details) != expected_page or meta.get('detail_returned') != len(details):
            raise SyncError('ERP 存在缺页或异常分页')
        for row in details:
            if any(key not in row for key in fields):
                raise SyncError('ERP 明细缺少必需字段')
            key = str(row.get('id' if refund else 'group_name', ''))
            if not key or key in seen or (not refund and '汇总' in key):
                raise SyncError('ERP 出现重复页或未标记的汇总行')
            seen.add(key)
            rows.append({field: row[field] for field in fields})
        if len(rows) == expected:
            if completeness.get('has_more') is True:
                raise SyncError('ERP 分页结束标记与总量不符')
            return {'status': 'complete', 'rows': rows,
                    'receipt': {'complete': True, 'total': expected, 'summaryRowsRemoved': summaries}}
        if not details or completeness.get('has_more') is False:
            raise SyncError('ERP 未返回全部分页')
    raise SyncError('ERP 分页数量超限')


def collect_refunds(mcp, range_value):
    # The refund source can reorder equal-timestamp rows between offset pages.
    # Read disjoint application-time windows that each fit on ONE complete page.
    start = dt.datetime.fromisoformat(range_value['from'] + ' 00:00:00')
    end = dt.datetime.fromisoformat(range_value['to'] + ' 23:59:59')
    stamp = lambda value: value.strftime('%Y-%m-%d %H:%M:%S')

    def query(left, right, fields):
        filters = {'date_range': [stamp(left), stamp(right)]}
        result = mcp.call('query_module', {'module': REFUNDS, 'page': 1, 'page_size': 500,
                                         'fields': fields, 'filters': filters, 'apply_defaults': True})
        meta, rows = parse_result(result)
        completeness = meta.get('completeness', {})
        if completeness.get('status') not in ('complete', 'partial') or meta.get('missing_fields'):
            raise SyncError('退款数据缺字段或完整性未知')
        if meta.get('query_context', {}).get('filters', {}).get('date_range') != filters['date_range']:
            raise SyncError('退款时间窗口未被正确应用')
        total = meta.get('total')
        if type(total) is not int or total < 0 or total > 50000:
            raise SyncError('退款记录超出同步范围')
        return meta, rows

    before, _ = query(start, end, ['id', 'apply_time'])
    expected = before['total']
    def window(left, right):
        meta, rows = query(left, right, REFUND_FIELDS)
        if meta['total'] > 500:
            seconds = int((right-left).total_seconds())
            if seconds < 1:
                raise SyncError('同一秒退款记录超过完整读取上限')
            midpoint = left + dt.timedelta(seconds=seconds//2)
            first, a = window(left, midpoint)
            second, b = window(midpoint+dt.timedelta(seconds=1), right)
            return first+second, a+b
        state = meta['completeness']
        if state.get('status') != 'complete' or not state.get('safe_for_aggregate') or len(rows) != meta['total'] or meta.get('summary_row_indexes'):
            raise SyncError('退款窗口未返回完整明细')
        result = []
        for row in rows:
            if any(field not in row for field in REFUND_FIELDS):
                raise SyncError('退款窗口缺少必需字段')
            try:
                applied = dt.datetime.fromisoformat(row['apply_time'])
            except (ValueError, TypeError):
                raise SyncError('退款申请时间无效') from None
            key = str(row['id'])
            if not key or not left <= applied <= right:
                raise SyncError('退款窗口存在重叠或错误范围')
            result.append({field: row[field] for field in REFUND_FIELDS})
        return result, 1
    intervals, cursor = [], start
    while cursor <= end:
        right = min(end, cursor+dt.timedelta(days=1)-dt.timedelta(seconds=1))
        intervals.append((cursor,right))
        cursor = right+dt.timedelta(seconds=1)
    collected, seen, windows = [], set(), 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for index, (rows, count) in enumerate(pool.map(lambda pair: window(*pair), intervals)):
            for row in rows:
                key = str(row['id'])
                if key in seen:
                    raise SyncError('退款时间窗口存在重复记录')
                seen.add(key)
                collected.append(row)
            windows += count
            if (index+1) % 5 == 0:
                logging.info('Refund application days validated: %s / %s', index+1, len(intervals))
    after, _ = query(start, end, ['id', 'apply_time'])
    if expected != after['total'] or len(collected) != expected:
        raise SyncError('退款记录在同步期间发生变动，请重试')
    collected.sort(key=lambda row: (row['apply_time'], row['id']), reverse=True)
    return {'status': 'complete', 'rows': collected,
            'receipt': {'complete': True, 'total': expected, 'summaryRowsRemoved': 0, 'validatedWindows': windows}}


class Cloud:
    def __init__(self, config):
        self.base = config['api_base'].rstrip('/')
        self.key = config['bridge_key']
        self.opener = urllib.request.build_opener(CloudHTTPSHandler())

    def post(self, action, body):
        if action not in ('poll', 'heartbeat', 'result', 'day', 'orders-day', 'orders-result'):
            raise SyncError('未登记的同步请求')
        request = urllib.request.Request(self.base + '/api/analytics/bridge/' + action,
                                        data=json.dumps(body, ensure_ascii=False).encode(),
                                        headers={'Content-Type': 'application/json', 'Origin': 'https://icemen.bond', 'User-Agent': 'ICEMEN-Readonly-Sync/1.0',
                                                 'Authorization': 'Bearer ' + self.key}, method='POST')
        try:
            with self.opener.open(request, timeout=180) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            raise SyncError('无法连接工作台私有同步服务') from None


def merge_day_datasets(days):
    result = {}
    for name in ('daily', 'platforms', 'products', 'refunds'):
        if not all(day['datasets'][name]['status'] == 'complete' for day in days):
            result[name] = {'status': 'unavailable', 'message': '部分日期尚未取得该维度的完整数据。'}
            continue
        rows = [row for day in days for row in day['datasets'][name]['rows']]
        if name in ('platforms', 'products'):
            grouped = {}
            for row in rows:
                target = grouped.setdefault(row['group_name'], {'group_name': row['group_name'], **{field: 0 for field in METRICS}})
                if name == 'products':
                    for field in ('category', 'category_l1', 'category_l2', 'category_l3', 'brand', 'model', 'developer', 'market', 'grade'):
                        if row.get(field):
                            target[field] = row[field]
                for field in METRICS:
                    raw = row[field]
                    try:
                        value = float(str(raw).replace(',', '')) if raw is not None and str(raw).strip() else None
                        if value is not None and not math.isfinite(value):
                            value = None
                    except (ValueError, TypeError):
                        value = None
                    target[field] = None if value is None or target[field] is None else target[field]+value
            rows = list(grouped.values())
        if name == 'refunds' and len({str(row['id']) for row in rows}) != len(rows):
            raise SyncError('逐日退款记录存在重复')
        result[name] = {'status': 'complete', 'rows': rows,
                        'receipt': {'complete': True, 'total': len(rows), 'summaryRowsRemoved': 0, 'validatedDays': len(days)}}
    return result


def collect_cached_day(mcp, day, cache_dir):
    path = cache_dir / (day+'.json')
    now = dt.datetime.now(dt.timezone.utc)
    recent = day >= (now.astimezone(dt.timezone(dt.timedelta(hours=8))).date()-dt.timedelta(days=2)).isoformat()
    ttl = 30*60 if recent else 24*60*60
    try:
        cached = json.loads(path.read_text(encoding='utf-8'))
        age = now.timestamp()-dt.datetime.fromisoformat(cached['fetchedAt']).timestamp()
        if cached.get('schema') == 1 and cached.get('day') == day and 0 <= age < ttl and all(cached['datasets'][name]['status'] == 'complete' for name in ('daily', 'platforms', 'products', 'refunds')):
            return cached
    except (OSError, ValueError, KeyError, TypeError):
        pass
    datasets = {}
    for name in ('daily', 'platforms', 'products', 'refunds'):
        try:
            datasets[name] = collect(mcp, name, {'from': day, 'to': day})
        except SyncError:
            logging.warning('Dataset unavailable: %s; date: %s', name, day)
            datasets[name] = {'status': 'unavailable', 'message': 'ERP 未返回通过完整性校验的数据，请稍后重新同步。'}
    result = {'schema': 1, 'day': day, 'fetchedAt': now.isoformat(), 'datasets': datasets}
    if all(value['status'] == 'complete' for value in datasets.values()):
        cache_dir.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix('.tmp')
        temporary.write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
        temporary.replace(path)
    return result


def process_job(cloud, mcp_config, job, cache_dir=None):
    stop = threading.Event()

    def heartbeat():
        while not stop.wait(30):
            try:
                cloud.post('heartbeat', job)
            except SyncError:
                pass

    thread = threading.Thread(target=heartbeat, daemon=True)
    thread.start()
    try:
        mcp = MCP(mcp_config)
        cache_dir = cache_dir or Path.home()/'.icemen-erp-bridge'/'day-cache'
        start = dt.date.fromisoformat(job['range']['from'])
        end = dt.date.fromisoformat(job['range']['to'])
        dates = [(end-dt.timedelta(days=index)).isoformat() for index in range((end-start).days+1)]
        days = []
        metadata_version = 3
        catalog_path = cache_dir.parent/'order-cache'/'catalog.json'
        try:
            catalog = json.loads(catalog_path.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            catalog = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            for day in pool.map(lambda date: collect_cached_day(mcp, date, cache_dir), dates):
                products = day['datasets']['products']
                day_metadata_version = 3
                if products['status'] == 'complete':
                    try:
                        enrich_finance_products(mcp, products['rows'], catalog, time.time())
                        catalog_path.parent.mkdir(parents=True, exist_ok=True)
                        catalog_path.write_text(json.dumps(catalog, ensure_ascii=False), encoding='utf-8')
                    except SyncError:
                        logging.warning('Financial product attributes unavailable; retaining original financial metrics')
                        day_metadata_version = 2
                        metadata_version = 2
                days.append(day)
                if day['datasets']['daily']['status'] == 'complete':
                    cloud.post('day', {**job, 'metadataVersion': day_metadata_version, 'day': day['day'], 'datasets': day['datasets'], 'fetchedAt': day['fetchedAt']})
                logging.info('Day cache synchronized: %s; progress: %s / %s', day['day'], len(days), len(dates))
        datasets = merge_day_datasets(days)
        cloud.post('result', {**job, 'metadataVersion': metadata_version, 'datasets': datasets})
        logging.info('Sync completed: %s to %s; complete datasets: %s', job['range']['from'], job['range']['to'],
                     ','.join(name for name, value in datasets.items() if value['status'] == 'complete'))
    except Exception as error:
        logging.warning('Sync failed (%s); retaining previous cloud snapshot', type(error).__name__)
        try:
            cloud.post('result', {**job, 'error': True})
        except SyncError:
            pass
    finally:
        stop.set()
        thread.join(timeout=2)


ORDER_MODULE = '订单/订单中心/客户订单'
CATALOG_MODULE = '产品/产品管理/公司SKU管理'
ORDER_BASES = ('pay_time', 'create_time', 'ship_time')
ORDER_FIELDS = ['so_id', 'pay_time', 'create_time', 'ship_time', 'total_price', 'currency',
                'exchange_rate_rmb', 'order_source_id', 'account', 'country_code',
                'sales_user_name', 'sales_group_name', 'is_pay', 'order_status', 'order_state', 'product_list']
CATALOG_FIELDS = ['sku', 'pc_id', 'pc_name', 'pc_code', 'sm_name', 'sb_name', 'developer_name', 'grade', 'country_code']


def order_number(value):
    try:
        result = float(str(value).replace(',', ''))
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def collect_orders(mcp, day, basis):
    start = dt.datetime.fromisoformat(day+' 00:00:00')
    end = dt.datetime.fromisoformat(day+' 23:59:59')
    def query(left, right, fields):
        filters = {'time_type': basis, 'time_value': [left.isoformat(' '), right.isoformat(' ')],
                   'order_status_in': [], 'is_pay': ''}
        meta, rows = parse_result(mcp.call('query_module', {'module': ORDER_MODULE,
            'filters': filters, 'fields': fields, 'page': 1, 'page_size': 50 if len(fields)>2 else 200, 'apply_defaults': True}))
        context = meta.get('query_context', {}).get('filters', {})
        if any(context.get(key) != value for key, value in filters.items()) or meta.get('missing_fields'):
            raise SyncError('订单筛选未生效或缺少字段')
        total = meta.get('total')
        if not str(total).isdigit() or int(total)>20000:
            raise SyncError('订单总量无效或超限')
        meta['total'] = int(total)
        if meta.get('completeness', {}).get('status') not in ('complete', 'partial'):
            raise SyncError('订单完整性未知')
        return meta, rows
    def window(left, right):
        meta, rows = query(left, right, ['so_id', basis])
        if meta['total']>50:
            seconds = int((right-left).total_seconds())
            if seconds<1:
                raise SyncError('同一秒订单超过完整读取上限')
            middle = left+dt.timedelta(seconds=seconds//2)
            return window(left, middle)+window(middle+dt.timedelta(seconds=1), right)
        meta, rows = query(left, right, ORDER_FIELDS)
        complete = meta['completeness']
        if complete.get('status')!='complete' or not complete.get('safe_for_aggregate') or len(rows)!=meta['total'] or meta.get('summary_row_indexes'):
            raise SyncError('订单窗口未取全')
        for row in rows:
            if any(field not in row for field in ORDER_FIELDS):
                raise SyncError('订单明细缺字段')
            try:
                instant = dt.datetime.fromisoformat(row[basis])
            except (ValueError, TypeError):
                raise SyncError('订单时间无效') from None
            if not left<=instant<=right:
                raise SyncError('订单时间超出查询窗口')
        return rows
    before, _ = query(start, end, ['so_id', basis])
    rows = window(start, end)
    after, _ = query(start, end, ['so_id', basis])
    if before['total']!=after['total'] or len(rows)!=before['total'] or len({str(r['so_id']) for r in rows})!=len(rows):
        raise SyncError('订单数量变化或存在重复，请重试')
    # Strip all addresses, buyer fields, order notes and external identifiers before persistence.
    result = []
    for row in rows:
        rate = 1 if row['currency'] in ('RMB', 'CNY') else order_number(row['exchange_rate_rmb'])
        if rate is not None and rate<=0:
            rate = None
        amount = order_number(row['total_price'])
        out = {'id': str(row['so_id']), **{key: str(row[key] or '') for key in ORDER_BASES},
               'amount': amount*rate if amount is not None and rate is not None else None,
               'originalAmount': amount, 'currency': str(row['currency']), 'store': str(row['account'] or ''),
               'platform': '来源 #'+str(row['order_source_id']), 'country': str(row['country_code'] or ''),
               'seller': str(row['sales_user_name'] or ''), 'department': str(row['sales_group_name'] or ''),
               'source': str(row['order_source_id']), 'paid': str(row['is_pay']), 'order_status': str(row['order_status']),
               'shipping_status': str(row['order_state']), 'items': []}
        if not isinstance(row['product_list'], list):
            raise SyncError('订单商品明细不可用')
        for item in row['product_list']:
            quantity, price = order_number(item.get('qty')), order_number(item.get('product_price'))
            out['items'].append({'sku': str(item.get('sku') or ''),
                'channel_sku': str(item.get('seller_sku') or item.get('client_sku') or ''),
                'name': str(item.get('product_name_cn') or '')[:180], 'model': str(item.get('sm_name') or ''),
                'quantity': quantity, 'amount': price*quantity*rate if price is not None and quantity is not None and rate is not None else None})
        result.append(out)
    return result


def enrich_orders(mcp, orders, cache, now):
    skus = sorted({item['sku'] for order in orders for item in order['items'] if item['sku']})
    missing = [sku for sku in skus if sku not in cache or cache[sku].get('schema') != 3 or not 0 <= now-cache[sku].get('at', 0)<86400
               or (not cache[sku].get('category_l1') and not cache[sku].get('legacy_checked'))]
    if missing:
        tree = cache.get('_category_tree', {})
        if tree.get('schema') != 3 or not 0 <= now-tree.get('at', 0)<86400:
            tree = {'schema': 3, 'at': now, 'paths': mcp.category_paths()}
            cache['_category_tree'] = tree
        paths = tree['paths']
    for offset in range(0, len(missing), 100):
        batch = missing[offset:offset+100]
        meta, rows = parse_result(mcp.call('query_module', {'module': CATALOG_MODULE,
            'filters': {'sku': ','.join(batch), 'sku_match': 'exact'}, 'fields': CATALOG_FIELDS,
            'page': 1, 'page_size': 200, 'apply_defaults': True}))
        c = meta.get('completeness', {})
        if c.get('status')!='complete' or not c.get('safe_for_aggregate') or meta.get('missing_fields') or int(meta['total'])!=len(rows) or len({r['sku'] for r in rows})!=len(rows):
            raise SyncError('SKU 属性未完整返回')
        unresolved = [sku for sku in batch if sku not in {row['sku'] for row in rows}]
        if unresolved:
            meta, legacy = parse_result(mcp.call('query_module', {'module': '产品/产品管理/公司SKU管理（停用）',
                'filters': {'sku_arr': ','.join(unresolved)},
                'fields': ['pku', 'pc_id', 'pc_code', 'sm_name', 'sb_name', 'grade', 'country_code'],
                'page': 1, 'page_size': 200, 'apply_defaults': True}))
            c = meta.get('completeness', {})
            if c.get('status') != 'complete' or not c.get('safe_for_aggregate') or meta.get('missing_fields') or int(meta['total']) != len(legacy) or len({r['pku'] for r in legacy}) != len(legacy):
                raise SyncError('旧版 SKU 品类未完整返回')
            rows += [{**row, 'sku': row['pku'], 'pc_name': '', 'developer_name': ''} for row in legacy if row['pku'] in unresolved]
        # Some ERP SKU searches also return aliases. Join only literal requested SKUs.
        # Cache absent attributes explicitly; never substitute an alias or invent metrics.
        for sku in batch:
            cache[sku] = {'schema': 3, 'legacy_checked': True, 'at': now}
        for row in rows:
            if row['sku'] not in batch:
                continue
            parts=[part for part in str(row.get('pc_code') or '').split('-') if part]
            hierarchy = paths.get(parts[-1], {}) if parts else {}
            if hierarchy.get('code') != '-'.join(parts):
                hierarchy = {}
            # The ERP pc1/pc2/pc3 reports put explicitly unassigned catalog
            # records (pc_id=0) in the real 公共类目 root, not an invented ID.
            if not parts and str(row.get('pc_id')) == '0':
                hierarchy = next((path for path in paths.values() if path.get('category_l1') == '公共类目' and 'category_l2' not in path), {})
            cache[row['sku']] = {'schema': 3, 'legacy_checked': True, 'at': now, 'category': row['pc_name'] or hierarchy.get('category_l1', ''),
                **{field: hierarchy.get(field, '') for field in ('category_l1', 'category_l2', 'category_l3')}, 'brand': row['sb_name'],
                'model': row['sm_name'], 'developer': row['developer_name'], 'grade': row['grade'], 'market': row['country_code']}
    for order in orders:
        for item in order['items']:
            meta = cache.get(item['sku'], {})
            for field in ('category', 'category_l1', 'category_l2', 'category_l3', 'brand', 'model', 'developer', 'grade', 'market'):
                item[field] = str(meta.get(field) or ('' if field.startswith('category_l') else item.get(field)) or '')
    return orders


def enrich_order_platforms(mcp, orders, cache, now):
    module = '系统/基础数据/销售渠道管理'
    for account in sorted({o['store'] for o in orders if o.get('store')}):
        entry = cache.get(account)
        if entry and 0 <= now-entry.get('at', 0) < 86400:
            continue
        filters = {'account': account, 'account_status': ''}
        meta, rows = parse_result(mcp.call('query_module', {'module': module, 'filters': filters,
            'fields': ['isa_id', 'account', 'platform_code'], 'page': 1, 'page_size': 200, 'apply_defaults': True}))
        c = meta.get('completeness', {})
        if c.get('status') != 'complete' or not c.get('safe_for_aggregate') or meta.get('missing_fields') or int(meta['total']) != len(rows) or any(meta.get('query_context', {}).get('filters', {}).get(k) != v for k, v in filters.items()):
            raise SyncError('销售平台名称未通过完整性校验')
        exact = {r['platform_code'] for r in rows if r.get('account') == account and r.get('platform_code')}
        if len(exact) == 1:
            cache[account] = {'at': now, 'platform': str(next(iter(exact)))}
    for order in orders:
        if not order.get('source') and str(order.get('platform', '')).startswith('来源 #'):
            order['source'] = order['platform'][4:]
        entry = cache.get(order.get('store'))
        if entry and entry.get('platform'):
            order['platform'] = entry['platform']
    return orders


def enrich_finance_products(mcp, rows, catalog, now):
    # Financial measures retain their original SKU grain; only catalog attributes are joined.
    valid = [row for row in rows if row.get('group_name') and row['group_name'] not in ('未知', '未提供')]
    items = [{'sku': str(row['group_name'])} for row in valid]
    enrich_orders(mcp, [{'items': items}], catalog, now)
    for row, item in zip(valid, items):
        for field in ('category', 'category_l1', 'category_l2', 'category_l3', 'brand', 'model', 'developer', 'market', 'grade'):
            row[field] = item.get(field, '')


def process_orders_job(cloud, mcp_config, job, private):
    stop = threading.Event()
    def heartbeat():
        while not stop.wait(30):
            try:
                cloud.post('heartbeat', job)
            except SyncError:
                pass
    thread = threading.Thread(target=heartbeat, daemon=True)
    thread.start()
    try:
        mcp, folder = MCP(mcp_config), private/'order-cache'
        folder.mkdir(parents=True, exist_ok=True)
        try:
            catalog = json.loads((folder/'catalog.json').read_text(encoding='utf-8'))
        except (OSError, ValueError):
            catalog = {}
        try:
            platforms = json.loads((folder/'platforms.json').read_text(encoding='utf-8'))
        except (OSError, ValueError):
            platforms = {}
        start, end = dt.date.fromisoformat(job['range']['from']), dt.date.fromisoformat(job['range']['to'])
        dates = [(end-dt.timedelta(days=n)).isoformat() for n in range((end-start).days+1)]
        for day in dates:
            for basis in ORDER_BASES:
                path, now = folder/(day+'-'+basis+'.json'), time.time()
                recent = day >= (dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()-dt.timedelta(days=1)).isoformat()
                ttl = 300 if recent else 24*3600
                cached = None
                try:
                    candidate = json.loads(path.read_text(encoding='utf-8'))
                    if not job.get('force') and candidate.get('schema')==1 and 0<=now-candidate['at']<ttl:
                        cached = candidate
                except (OSError, ValueError, KeyError, TypeError):
                    pass
                if cached is None:
                    rows = enrich_orders(mcp, collect_orders(mcp, day, basis), catalog, now)
                    cached = {'schema': 1, 'at': now, 'orders': {'status': 'complete', 'rows': rows,
                        'receipt': {'complete': True, 'total': len(rows)}}}
                    tmp = path.with_suffix('.tmp')
                    tmp.write_text(json.dumps(cached, ensure_ascii=False), encoding='utf-8')
                    tmp.replace(path)
                    (folder/'catalog.json').write_text(json.dumps(catalog, ensure_ascii=False), encoding='utf-8')
                try:
                    # Also upgrade already cached order days after a metadata change.
                    enrich_orders(mcp, cached['orders']['rows'], catalog, now)
                    (folder/'catalog.json').write_text(json.dumps(catalog, ensure_ascii=False), encoding='utf-8')
                    enrich_order_platforms(mcp, cached['orders']['rows'], platforms, now)
                    (folder/'platforms.json').write_text(json.dumps(platforms, ensure_ascii=False), encoding='utf-8')
                    tmp = path.with_suffix('.tmp')
                    tmp.write_text(json.dumps(cached, ensure_ascii=False), encoding='utf-8')
                    tmp.replace(path)
                except SyncError:
                    logging.warning('Sales platform labels unavailable; retaining ERP source codes')
                metadata_version = 3 if all(catalog.get(item['sku'], {}).get('schema') == 3 for order in cached['orders']['rows'] for item in order['items'] if item['sku']) else 2
                cloud.post('orders-day', {**job, 'metadataVersion': metadata_version, 'day': day, 'basis': basis, 'orders': cached['orders'],
                    'fetchedAt': dt.datetime.fromtimestamp(cached['at'], dt.timezone.utc).isoformat()})
            logging.info('Order day synchronized: %s; progress: %s / %s', day, dates.index(day)+1, len(dates))
        cloud.post('orders-result', job)
        logging.info('Order detail synchronization completed: %s to %s', job['range']['from'], job['range']['to'])
    except Exception as error:
        logging.warning('Order synchronization incomplete (%s); retaining valid cached days', type(error).__name__)
        try:
            cloud.post('orders-result', {**job, 'error': True})
        except SyncError:
            pass
    finally:
        stop.set()
        thread.join(timeout=2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', default=str(Path.home() / '.icemen-erp-bridge' / 'config.json'))
    parser.add_argument('--once', action='store_true', help='Process at most one queued job')
    parser.add_argument('--check', action='store_true', help='Validate local MCP connection without reading business rows')
    args = parser.parse_args()
    private = Path(args.config).resolve().parent
    private.mkdir(parents=True, exist_ok=True)
    handler = logging.handlers.RotatingFileHandler(private / 'connector.log', maxBytes=256000, backupCount=2, encoding='utf-8')
    logging.basicConfig(level=logging.INFO, handlers=[handler], format='%(asctime)s %(levelname)s %(message)s')
    lock_stream = open(private / 'connector.lock', 'a+b')
    if os.name == 'nt':
        import msvcrt
        try:
            lock_stream.seek(0)
            if not lock_stream.read(1):
                lock_stream.write(b'1')
                lock_stream.flush()
            lock_stream.seek(0)
            msvcrt.locking(lock_stream.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return
    try:
        config = json.loads(Path(args.config).read_text(encoding='utf-8'))
        if args.check:
            MCP(config['codex_config']).call('diagnose', {'test_login': True})
            print('ERP MCP connection verified; credentials were not printed or copied.')
            return
        cloud = Cloud(config)
        connected = False
        while True:
            try:
                result = cloud.post('poll', {'refreshDefault': True})
                if not connected:
                    logging.info('Cloud connector online')
                    connected = True
                if result.get('job'):
                    if result['job'].get('kind')=='orders':
                        process_orders_job(cloud, config['codex_config'], result['job'], private)
                    else:
                        process_job(cloud, config['codex_config'], result['job'], private/'day-cache')
            except Exception as error:
                connected = False
                logging.warning('Synchronization unavailable (%s); will retry automatically', type(error).__name__)
            if args.once:
                break
            time.sleep(20)
    except Exception:
        # Tracebacks may include URLs or credential-bearing headers; never log them.
        logging.error('Connector stopped because its local configuration could not be used')
        raise SystemExit(1) from None
    finally:
        lock_stream.close()


if __name__ == '__main__':
    main()
