#!/usr/bin/env python3
"""Serve the game on this computer only. Usage: python3 serve.py [port]"""
import http.server, socketserver, sys, os, mimetypes

mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('text/javascript', '.mjs')
mimetypes.add_type('model/gltf+json', '.gltf')
mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('application/octet-stream', '.bin')

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def log_message(self, fmt, *args):
        pass

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
os.chdir(os.path.dirname(os.path.abspath(__file__)))
socketserver.TCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(('127.0.0.1', port), Handler) as httpd:
    print('Escape Route is running. Open  http://127.0.0.1:%d  in Chrome or Edge.  Press Ctrl+C to stop.' % port)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
