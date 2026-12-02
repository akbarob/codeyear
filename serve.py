#!/usr/bin/env python3
"""Local dev server for Codeyear. Same as `python3 -m http.server`, but tells the browser
never to cache, so edits show up on a normal reload.  Usage: python3 serve.py [port]"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
print(f"Codeyear on http://localhost:{port}")
ThreadingHTTPServer(("127.0.0.1", port), NoCache).serve_forever()
