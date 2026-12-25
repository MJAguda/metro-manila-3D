"""Serve the viewer: python3 public/serve.py [port]

Live traffic is optional. With a TomTom key in data/tomtom.key, the viewer asks this server for road speeds and this
server asks TomTom, so the key never reaches the page. Answers are kept 5 minutes, and it stops at 600 requests a day.
"""
import functools, http.server, json, os, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = os.path.join(HERE, '..', 'data', 'tomtom.key')
API = os.environ.get('TOMTOM_URL', 'https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json')
DAILY, seen, used = 600, {}, [0, 0]


def key():
    try:
        with open(KEY) as f: return f.read().strip()
    except OSError: return ''


def flow(lat, lon):
    now, day = time.time(), int(time.time() // 86400)
    if (lat, lon) in seen and now - seen[lat, lon][0] < 300: return 200, seen[lat, lon][1]
    if used[0] != day: used[:] = [day, 0]
    if used[1] >= DAILY: return 429, {}
    used[1] += 1
    try:
        with urllib.request.urlopen(f'{API}?{urllib.parse.urlencode(dict(key=key(), point=f"{lat},{lon}", unit="KMPH"))}', timeout=8) as r: d = json.load(r)['flowSegmentData']
    except Exception as e:                  # never print the address: it holds the key
        print('TomTom did not answer:', type(e).__name__, getattr(e, 'code', ''), flush=True)
        return 502, {}
    if len(seen) > 5000: seen.clear()
    seen[lat, lon] = (now, dict(speed=0 if d.get('roadClosure') else d['currentSpeed'], free=d['freeFlowSpeed']))
    return 200, seen[lat, lon][1]


class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if not u.path.startswith('/live/'): return super().do_GET()
        code, out = 404, {}
        if u.path == '/live/status': code, out = 200, dict(on=bool(key()))
        elif u.path == '/live/flow' and key():
            q = urllib.parse.parse_qs(u.query)
            try: lat, lon = (round(float(q[k][0]), 4) for k in ('lat', 'lon'))
            except (KeyError, ValueError): lat = lon = 0
            code, out = flow(lat, lon) if 14.3 < lat < 14.85 and 120.85 < lon < 121.2 else (400, {})
        text = json.dumps(out).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(text))); self.end_headers(); self.wfile.write(text)
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, *a): pass


http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8840), functools.partial(H, directory=HERE)).serve_forever()
