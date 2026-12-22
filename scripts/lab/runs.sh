#!/bin/sh
# runs.sh <per-skill>: plays runs for every skill in parallel and prints one summary line each.
n=${1:-16}; h=$((n/2)); d=$(mktemp -d)
for k in ${SKILLS:-first learning expert}; do npx tsx scripts/lab/fairness.ts $k 1 $h json > $d/$k.1 & npx tsx scripts/lab/fairness.ts $k $((h+1)) $h json > $d/$k.2 & done; wait
python3 - $d <<'P'
import json,sys,os
d=sys.argv[1]
for k in os.environ.get("SKILLS","first learning expert").split():
    r=json.load(open(f'{d}/{k}.1'))+json.load(open(f'{d}/{k}.2')); c=sorted(x['cm'] for x in r); n=len(c); q=lambda p:c[min(n-1,int(p*n))]
    med=lambda f: sorted(x[f] for x in r)[n//2]
    un=[x['seed'] for x in r if x['reason']=='collapse' and x['told']<2]; quick=[(x['seed'],x['firstWarn']) for x in r if x['reason']!='cap' and x['firstWarn']<0.8]
    print(f"{k:9} cm p10 {q(.1)} median {q(.5)} p90 {q(.9)} max {c[-1]} | pieces {med('pieces')} sec {med('sec')} alarms {med('alarms')} hero {sum(x['hero'] for x in r)/n:.1f} | ends: collapse {sum(x['reason']=='collapse' for x in r)} strikes {sum(x['reason']=='strikes' for x in r)} cap {sum(x['reason']=='cap' for x in r)} | unwarned {un} | under 0.8s since 2nd-last warning {quick}")
P
rm -rf $d
