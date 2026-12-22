import os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','content'))
# usage: f.py SRC regex... ; prints matching sentences
import json,re,sys
M=int(sys.argv[1]);N=int(sys.argv[2])
idx=json.load(open('/tmp/claude-0/s/433928124205/scratchpad/idx.json'))
for line in sys.stdin:
    line=line.strip()
    if not line: continue
    s,rx=(line+" .").split(" ",1); rx=rx[:-2] or "."; n=0; print("##",line)
    for d in idx:
        if not (d['s']==s or d['ref'].endswith(' '+s)): continue
        for x in re.split(r'(?<=[.;:?]) (?=[A-Z(•])',d['t']):
            if re.search(rx,x,re.I) and n<M: n+=1; print(f"[{d['ref'].replace(' CFR','').replace(' p.','')}] {x[:N]}")
