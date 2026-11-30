#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
开发用静态服务：比 http.server 多两件事
1) 全部响应带 no-store，避免 304 空响应把 JSON/图集喂坏；
2) 打印请求路径，方便定位 404。
用法: python tools/serve.py [port]
"""
import http.server
import socketserver
import sys
import os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8124
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write('%s - %s\n' % (self.address_string(), fmt % args))


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    print('serving %s on http://127.0.0.1:%d' % (ROOT, PORT))
    Server(('127.0.0.1', PORT), Handler).serve_forever()
