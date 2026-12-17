// v103: on-chain map coverage is capped at 100 % instead of failing validation (Lighter MU read 148 % on Dec 15 and the whole map was dropped)
import { execFileSync } from 'node:child_process';
const py = `
import importlib.util, json, sys
sys.argv = ['x']
spec = importlib.util.spec_from_file_location('h', 'scripts/build_hl_liq.py'); h = importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
big = h.MIN_NTL * 2
out = {}
for name, oi in [('over', big * 0.74), ('normal', big * 2), ('zero', 0)]:
    r = h.aggregate([('MU', 'L', big, 90.0), ('MU', 'S', big, 110.0)], {'MU': 100.0}, {'MU': oi})
    out[name] = r['MU']['cov']
print(json.dumps(out))
`;
const r = JSON.parse(execFileSync('python3', ['-c', py], { encoding: 'utf8' }).trim().split('\n').pop());
const ok = (c, m) => { if (!c) { console.error('FAIL', m, JSON.stringify(r)); process.exit(1); } };
ok(r.over === 100, 'tracked notional above OI is capped at 100 %');
ok(r.normal === 50, 'normal coverage is unchanged');
ok(r.zero === null, 'no OI gives no coverage');
console.log('3/3 passed');
