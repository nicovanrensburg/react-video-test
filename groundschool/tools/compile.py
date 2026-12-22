"""Compile content/areas/*.txt into content/bank.json, checking every quotation against the FAA text.

A quotation that cannot be found word for word (ignoring case, spacing and punctuation) in the named source is an
error, and bank.json is not written. The stored text, page or section and link always come from the source itself.
Run with --check to verify without writing.
"""
import os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','content'))
import json,re,glob,sys,difflib,hashlib
idx=json.load(open('build/idx.json')); codes=json.load(open('codes.json'))
def norm(t):
    o=[];pos=[]
    for i,c in enumerate(t):
        if c.isalnum(): 
            for x in c.lower(): o.append(x);pos.append(i)
    return ''.join(o),pos
for d in idx: d['n'],d['p']=norm(d['t'])
W={'one':1,'two':2,'three':3,'four':4,'five':5,'six':6,'seven':7,'eight':8,'nine':9,'ten':10,'twelve':12,'half':.5}
def nums(s):
    s=re.sub(r'(\d),(\d{3})',r'\1\2',s); r=set(re.findall(r'\d+(?:\.\d+)?',s))
    r={str(float(x)) for x in r}
    for w in re.findall(r'[a-z]+',s.lower()):
        if w in W: r.add(str(float(W[w])))
    return r
def cands(h):
    if h=='KT': return [d for d in idx if 'Table' in d['ref']]
    if h in('PHAK','AFH','ACS'): return [d for d in idx if d['s']==h]
    if h=='AIM': return [d for d in idx if d['s']=='AIM']
    if h.startswith('AIM '): return [d for d in idx if d['ref']==h]
    return [d for d in idx if d['ref'].endswith(' CFR '+h)]
def find(h,q):
    n=norm(q)[0]
    C=cands(h)
    for d in C:
        k=d['n'].find(n)
        if k>=0:
            a,b=d['p'][k],d['p'][k+len(n)-1]+1
            while b<len(d['t']) and d['t'][b] in '.”"%°)': b+=1
            s=d['t'][a:b]
            if s.count('(')<s.count(')') : s=s.rstrip(')')
            return dict(ref=d['ref'],title=d.get('title',''),url=d['url'],src=d['s'],text=s)
    return None
err=0;warn=0;areas=[];cards=[];qs=[]
for f in sorted(glob.glob('areas/*.txt')):
    card=None;q=None
    for ln,l in enumerate(open(f),1):
        l=l.rstrip('\n'); w=f'{f}:{ln}'
        if not l.strip(): continue
        t,r=l[:2],l[2:].strip()
        if l.startswith('## '):
            h=[x.strip() for x in l[3:].split('|')]; area=h[0]   # "## key" alone adds to a subject named earlier
            if len(h)==3: areas.append(dict(key=h[0],name=h[1],blurb=h[2]))
            elif area not in [a['key'] for a in areas]: err+=1; print(w,'UNKNOWN SUBJECT',area)
        elif t=='* ':
            c,ti=[x.strip() for x in r.split(' | ',1)]
            if c not in codes: err+=1; print(w,'BAD CODE',c)
            card=dict(area=area,acs=c,title=ti,body='',quotes=[],w=w); cards.append(card); q=None
        elif t=='> ':
            h,qt=r.split(' | ',1)
            if len(norm(qt)[0])<(12 if h[0].isdigit() else 18): err+=1; print(w,'THIN',qt)
            parts=qt.split(' ... '); got=[find(h,p) for p in parts]
            if any(g is None for g in got):
                err+=1; print(w,'NOT FOUND',h,'|',qt[:90])
                n=set(re.findall(r'\w{4,}',qt.lower())); best=[]
                for d in cands(h):
                    for x in re.split(r'(?<=[.;:?]) (?=[A-Z(•⦁])',d['t']):
                        ws=set(re.findall(r'\w{4,}',x.lower())); best.append((len(n&ws)/(len(n)+.2*len(ws)+1),d['ref'],x))
                for b in sorted(best,reverse=True)[:2]: print('    ~',b[1],b[2][:380])
            else:
                card['quotes'].append(got[0])
        elif t=='? ': q=dict(card=card,stem=r,wrong=[],w=w); qs.append(q)
        elif t=='= ': q['right']=r
        elif t=='! ': q['why']=r
        elif t=='- ': q['wrong'].append(r)
        else: card['body']=(card['body']+' '+l).strip()
for c in cards:
    Q=' '.join(x['text']+' '+x['ref'] for x in c['quotes']) ; m=nums(c['body'])-nums(Q)
    if not c['quotes']: err+=1; print(c['w'],'NO QUOTE')
    if m: warn+=1; print(c['w'],'num?',c['title'],m)
    for q in qs:
        if q['card'] is c:
            m=nums(q['right'])-nums(Q)-nums(q['stem'])
            if m and not q.get('why'): warn+=1; print(q['w'],'num answer?',q['right'],m)
            if len(q['wrong'])!=3 or len({q['right'],*q['wrong']})!=4: err+=1; print(q['w'],'OPTS')
rank={a['key']:i for i,a in enumerate(areas)}
cards.sort(key=lambda c:rank[c['area']]); qs.sort(key=lambda q:rank[q['card']['area']])
def sid(*a): return hashlib.sha1('|'.join(a).encode()).hexdigest()[:10]
out=dict(areas=areas,cards=[dict(id=sid(c['area'],c['title']),area=c['area'],acs=c['acs'],acs_text=codes[c['acs']] if c['acs'] in codes else '',title=c['title'],body=c['body'],sources=c['quotes']) for c in cards],
 questions=[dict(id=sid(q['stem'],q['right']),card=sid(q['card']['area'],q['card']['title']),stem=q['stem'],correct=q['right'],wrong=q['wrong'],why=q.get('why','')) for q in qs])
assert len({c['id'] for c in out['cards']})==len(cards) and len({q['id'] for q in out['questions']})==len(qs)
print(len(areas),'areas',len(cards),'cards',len(qs),'questions; errors',err,'warnings',warn)

if err: sys.exit('bank.json not written: fix the errors above')
if '--check' in sys.argv:
    if json.load(open('bank.json'))!=out: sys.exit('bank.json is out of date: run tools/compile.py')
else: json.dump(out,open('bank.json','w'),ensure_ascii=False,indent=1)
