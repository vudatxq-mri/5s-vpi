"""GET /api/health -> kiểm tra trạng thái máy chủ (chỉ Admin có Bearer token mới xem thống kê CSDL)"""
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _core as core  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        core.handle_options(self)

    def do_GET(self):
        def go():
            auth = self.headers.get('Authorization') or self.headers.get('authorization') or ''
            if not auth.startswith('Bearer '):
                return 200, {'ok': True, 'service': '5s-vpi'}
            user = core.authenticate(self.headers)
            if not core.is_admin(user):
                return 200, {'ok': True, 'service': '5s-vpi'}
            staff = core.rest('GET', 'records', {'select': 'key', 'collection': 'eq.staff',
                                                 'deleted': 'eq.false', 'limit': '1000'}) or []
            auth_rows = core.rest('GET', 'staff_auth', {'select': 'code', 'limit': '1000'}) or []
            return 200, {
                'ok': True, 'database': 'connected',
                'staff_records': len(staff),
                'staff_with_password': len(auth_rows),
                'version': core.current_version(),
            }
        core.run(self, go)

    def log_message(self, *args):
        pass
