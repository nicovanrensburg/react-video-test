import os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','content'))
# usage: printf 'SOURCE regex\n' | find.py <max hits> <chars>  (SOURCE: PHAK, AFH, AIM, ACS, KT or a CFR section)
import json,re,sys
M=int(sys.argv[1]);N=int(sys.argv[2])
idx=json.load(open('build/idx.json'))
for line in sys.stdin:
    line=line.strip()
    if not line: continue
    s,rx=(line+" .").split(" ",1); rx=rx[:-2] or "."; n=0; print("##",line)
    for d in idx:
        if not (d['s']==s or d['ref'].endswith(' '+s)): continue
        for x in re.split(r'(?<=[.;:?]) (?=[A-Z(•])',d['t']):
            if re.search(rx,x,re.I) and n<M: n+=1; print(f"[{d['ref'].replace(' CFR','').replace(' p.','')}] {x[:N]}")
