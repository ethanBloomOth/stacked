import sys,json
for l in sys.stdin:
    if ' {"n"' not in l: print(l.strip()[:200]); continue
    i=l.rindex(' {"n"'); j=json.loads(l[i:]); print(l[:i].strip().ljust(60),'n',j['n'],'top',j['topCm'],'drift',j['driftMm'],'sink',j['sinkMm'],'vmax',j['vmaxAfter'],'sleep',j['sleepAt'],'danger',j['danger'],'spare',j['spare'],'strikes',j['strikes'],'ms',j['msAvg'])
