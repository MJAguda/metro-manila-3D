"""Adds up the lanes of every road in Metro Manila by road class, so a vehicle count for the whole metro can be spread over
the roads near the camera. Run it after rebuilding roads:  python3 tools/lanes.py   ->  public/metro/roads.json"""
import json, math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent; CITIES = ROOT / 'public/cities'
seen, metres = set(), [0.0] * 5
for f in sorted(CITIES.glob('*/tiles/n_*.json')):
    for e in json.loads(f.read_text())['e']:
        if e[0] in seen: continue
        seen.add(e[0]); p = e[12:]
        metres[e[3]] += e[4] * sum(math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]) for i in range(0, len(p) - 3, 3)) / 10
(ROOT / 'public/metro/roads.json').write_text(json.dumps({'laneMetres': [round(m) for m in metres]}) + '\n')
print('lane km by class:', [round(m / 1000) for m in metres])
