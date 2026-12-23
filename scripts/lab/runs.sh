#!/bin/sh
# runs.sh [per skill] [first seed]: plays runs for every skill, four at a time, and prints one line each. PACE=2, HEED=1, MIX, RULES and SIM as in fairness.ts, SKILLS="first expert" for some of them. KEEP=<folder> keeps every run there.
n=${1:-16}; s=${2:-1}; d=${KEEP:-$(mktemp -d)}; mkdir -p $d
for k in ${SKILLS:-first learning expert}; do i=0; while [ $i -lt $n ]; do m=$((n-i)); [ $m -gt 8 ] && m=8; echo $k $((s+i)) $m; i=$((i+8)); done; done | xargs -n 3 -P 4 sh -c 'npx tsx scripts/lab/fairness.ts $1 $2 $3 json > $0/$1.$2' $d
python3 - $d <<'P'
import glob,json,sys,os
d=sys.argv[1]
for k in os.environ.get("SKILLS","first learning expert").split():
    r=sorted((x for f in glob.glob(f'{d}/{k}.*') for x in json.load(open(f))),key=lambda x:x['seed']); c=sorted(x['cm'] for x in r); n=len(c); q=lambda p:c[min(n-1,int(p*n))]; sec=sum(x['sec'] for x in r)
    med=lambda f: sorted(x[f] for x in r)[n//2]
    tower=[x for x in r if x['reason']=='collapse']; un=[x['seed'] for x in tower if x['told']<2]; bare=[x['seed'] for x in tower if not x['strikes']]; quick=[(x['seed'],x['firstWarn']) for x in tower if x['told']>1 and x['firstWarn']<3]
    print(f"{k:9}{n} runs, cm p10 {q(.1)} median {q(.5)} p90 {q(.9)} max {c[-1]} | stack {med('stack')} pieces {med('pieces')} sec {med('sec')} scares {med('scares')} alarms {med('alarms')} hero {sum(x['hero'] for x in r)/n:.1f} | meter swollen {100*sum(x['hot'] for x in r)/sec:.1f}% red {100*sum(x['red'] for x in r)/sec:.1f}% | ends: collapse {len(tower)} strikes {sum(x['reason']=='strikes' for x in r)} cap {sum(x['reason']=='cap' for x in r)} | towers that ended a run after fewer than two scares {un}, with no cross {bare}, both scares inside 3 s {quick} | longest without a new best: median {med('dry')} s, most {max(x['dry'] for x in r)}")
P
[ -n "$KEEP" ] || rm -rf $d
