#!/usr/bin/env python3
"""Serve the private Traça preview on a stable loopback port."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--no-browser", action="store_true")
parser.add_argument("--port", type=int, default=8767, help="Port local estable; 0 només per a proves.")
args = parser.parse_args()
root = Path(__file__).resolve().parent
if not (root / "dist" / "index.html").is_file():
    parser.error("No s’ha trobat la compilació web de Traca CAD.")

class LocalHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_error(403)
            return
        super().do_GET()

    def do_HEAD(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_error(403)
            return
        super().do_HEAD()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; connect-src 'none'; "
            "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; "
            "style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; "
            "font-src 'self' data:; worker-src 'self' blob:; "
            "object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        )
        super().end_headers()

try:
    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), partial(LocalHandler, directory=root / "dist"))
except OSError:
    parser.error("No s’ha pogut obrir el port local. Tanca l’altra còpia de prova i torna-ho a provar.")
with httpd as server:
    url = f"http://127.0.0.1:{server.server_port}/"
    print(url, flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
