"""All roads of the metro in one small file, for trip times and the list of main roads: python3 tools/graph.py   (after the cities, half a minute)

public/cities/graph.json, loaded when it is first needed:
  names   road names
  n       junctions: x, y in decimetres, 1 if it has traffic lights, one after the other
  e       pieces of road: from, to, class, flags, name (-1: none), length in dm, points between the ends, x, y, ... from the start
          flags: 1 both directions, 2 expressway, 4 closed to private vehicles, 8 residents only"""
import collections, json, math, pickle, re, time
from pathlib import Path
from shapely import LineString
ROOT = Path(__file__).resolve().parent.parent

def main():
    t0 = time.time(); R = json.loads((ROOT / 'public/cities/routes.json').read_text(encoding='utf-8')); bans = {k: {R['ways'][i] for i in v} for k, v in R['bans'].items()}
    tag = {w[0]: w[2] for w in pickle.load(open(ROOT / 'data/work/ncr.pkl', 'rb'))['ways'] if w[2].get('highway')}
    names, node, N, E, seen = {}, {}, [], [], {}
    for f in sorted((ROOT / 'public/cities').glob('*/tiles/n_*.json')):
        d = json.loads(f.read_text(encoding='utf-8'))
        def at(i):
            x, y = d['n'][i][:2]; k = (x, y)
            if k not in node: node[k] = len(N) // 3; N.extend((round(x / 10), round(y / 10), 0))
            return node[k]
        for q in d['e']:
            if q[0] in seen: continue
            seen[q[0]] = 1; a, b = at(q[1]), at(q[2])
            if q[7] >= 0: N[b * 3 + 2] = 1
            if q[3] == 4: continue                                     # the busway is not for trips by car
            base, way = q[0][:-1], int(q[0].split('.')[0])
            if q[0][-1] == '1' and base + '0' in seen: E[seen[base + '0'] - 2][3] |= 1; continue
            P = [(q[i], q[i + 1]) for i in range(12, len(q) - 2, 3)]; T = sum(math.dist(p, r) for p, r in zip(P, P[1:]))
            if T < 2: continue
            nm = re.sub(r'^Epifanio de los Santos Avenue.*', 'EDSA', tag.get(way, {}).get('name', ''))
            nm = names.setdefault(nm, len(names)) if nm else -1
            S = list(LineString(P).simplify(12).coords)[1:-1] if len(P) > 2 else []; out = []; x, y = P[0]
            for u, v in S: out += [round(u - x), round(v - y)]; x, y = round(u), round(v)
            seen[q[0]] = len(E) + 2
            E.append([a, b, q[3], (2 if way in bans['motorcycle'] else 0) | (4 if way in bans['car'] else 0) | (8 if way in bans['private'] else 0), nm, round(T), len(S), *out])
    f = ROOT / 'public/cities/graph.json'; f.write_text(json.dumps(dict(names=list(names), n=N, e=[v for q in E for v in q]), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(len(E), 'pieces of road,', len(N) // 3, 'junctions,', len(names), 'names,', f'{f.stat().st_size / 1e6:.1f} MB, {time.time() - t0:.0f}s')

if __name__ == '__main__': main()
