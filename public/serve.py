"""Serve the viewer: python3 public/serve.py [port]

Live traffic is optional. With a TomTom key in data/tomtom.key, the viewer asks this server for traffic tiles and incidents
and this server asks TomTom, so the key never reaches the page. Answers are kept for a while and requests are counted per
day and month in data/tomtom.used.json, so that it stays inside TomTom's free allowance.
"""
import functools, http.server, json, math, os, sys, threading, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data')
KEY, USED = os.path.join(DATA, 'tomtom.key'), os.path.join(DATA, 'tomtom.used.json')
API = os.environ.get('TOMTOM_URL', 'https://api.tomtom.com/traffic')
# free per month in December 2026: 200,000 vector tiles and 2,500 incident requests. (a day, a month, seconds an answer is kept)
LIMIT = dict(tile=(6000, 190000, 150), incidents=(75, 2400, 1200))
FIELDS = '{incidents{geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,events{description},startTime,endTime,from,to,length,delay}}}'
BOX = '120.90,14.34,121.14,14.79'
kept, lock = {}, threading.Lock()


def key():
    try:
        with open(KEY) as f: return f.read().strip()
    except OSError: return ''


def allowed(kind):
    """Count one request, unless the day's or the month's share is used up."""
    day, month = time.strftime('%Y-%m-%d', time.gmtime()), time.strftime('%Y-%m', time.gmtime())
    with lock:
        try:
            with open(USED) as f: n = json.load(f)
        except (OSError, ValueError): n = {}
        if n.get('month') != month: n = dict(month=month, months={})
        if n.get('day') != day: n.update(day=day, days={})
        if n['days'].get(kind, 0) >= LIMIT[kind][0] or n['months'].get(kind, 0) >= LIMIT[kind][1]: return False
        for q in ('days', 'months'): n[q][kind] = n[q].get(kind, 0) + 1
        with open(USED + '.new', 'w') as f: json.dump(n, f)
        os.replace(USED + '.new', USED)
        return True


def ask(kind, name, path, **query):
    now = time.time(); old = kept.get(name)
    if old and now - old[0] < LIMIT[kind][2]: return 200, old[1]
    if not allowed(kind): return (200, old[1]) if old and now - old[0] < 3600 else (429, b'')
    try:
        with urllib.request.urlopen(f'{API}{path}?{urllib.parse.urlencode(dict(key=key(), **query))}', timeout=10) as r: body = r.read()
    except Exception as e:                  # never print the address: it holds the key
        print('TomTom did not answer:', type(e).__name__, getattr(e, 'code', ''), flush=True)
        return 502, b''
    if len(kept) > 600: kept.clear()
    kept[name] = (now, body)
    return 200, body


def tile(kind, z, x, y):
    n = 2 ** z; lon = (x + .5) / n * 360 - 180; lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + .5) / n))))
    if kind not in ('absolute', 'relative') or z not in (12, 13) or not (14.2 < lat < 14.95 and 120.75 < lon < 121.3): return 400, b''
    return ask('tile', (kind, z, x, y), f'/map/4/tile/flow/{kind}/{z}/{x}/{y}.pbf', margin='0.0')


class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if not u.path.startswith('/live/'): return super().do_GET()
        code, text, mime = 404, b'{}', 'application/json'
        if u.path == '/live/status': code, text = 200, json.dumps(dict(on=bool(key()))).encode()
        elif u.path == '/live/incidents' and key(): code, text = ask('incidents', 'incidents', '/services/5/incidentDetails', bbox=BOX, fields=FIELDS, language='en-GB', timeValidityFilter='present')
        elif u.path == '/live/tile' and key():
            q, mime = urllib.parse.parse_qs(u.query), 'application/x-protobuf'
            try: code, text = tile(q['type'][0], *(int(q[k][0]) for k in 'zxy'))
            except (KeyError, ValueError): code, text = 400, b''
        self.send_response(code); self.send_header('Content-Type', mime); self.send_header('Content-Length', str(len(text))); self.end_headers(); self.wfile.write(text)
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, *a): pass


http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8840), functools.partial(H, directory=HERE)).serve_forever()
