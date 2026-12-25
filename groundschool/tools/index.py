"""Turn the downloaded FAA publications into a searchable index of pages, paragraphs and sections.

Run tools/fetch.sh first. Writes content/build/idx.json (not committed) and content/codes.json.
"""
import os,re,json
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','content'))
os.makedirs('build',exist_ok=True)
import xml.etree.ElementTree as ET
B='https://www.faa.gov'
def cl(s):
    s=s.replace('\u00ad','').replace('−','-').replace('‑','-').replace('ﬁ','fi').replace('ﬂ','fl').replace('ﬀ','ff')
    s=re.sub(r'(\w)-\n(\w)',r'\1\2',s)
    return re.sub(r'\s+',' ',s).strip()
idx=[]
for k,name,url in (('PHAK','Pilot’s Handbook of Aeronautical Knowledge (FAA-H-8083-25C)',B+'/regulations_policies/handbooks_manuals/aviation/faa-h-8083-25c.pdf'),('AFH','Airplane Flying Handbook (FAA-H-8083-3C)',B+'/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/airplane_handbook/00_afh_full.pdf')):
    pages=open(f'build/src/{k.lower()}.txt').read().split('\f')
    # printed page label = the "chapter-page" number printed on the page. Accept it only when it continues the sequence;
    # a page whose number was not extracted is labelled only when both neighbours agree.
    cand=[re.findall(r'^([0-9]{1,2}-[0-9]{1,2}|[A-Z]-[0-9]{1,2})$',p,re.M) for p in pages]
    lab=[None]*len(pages); prev=None; on=False
    end=next((i for i,p in enumerate(pages) if i>300 and re.search(r'^(Index-1|I-1)$',p,re.M)),len(pages))
    def nxt(l): a,b=l.split('-'); return f'{a}-{int(b)+1}'
    first=max(i for i in range(60) if '1-1' in cand[i]) if k=='PHAK' else next(i for i in range(60) if cand[i] and cand[i][-1] in('1-1','1-2') and 'Chapter 1' in pages[i] or cand[i] and cand[i][-1]=='1-2' and '....' not in pages[i])
    for i in range(first,end):
        c=cand[i]
        if prev and nxt(prev) in c: lab[i]=nxt(prev)
        elif c and (prev is None or c[-1].split('-')[1]=='1'): lab[i]=c[-1]
        elif prev:
            nx=next((cand[j] for j in range(i+1,min(i+4,end)) if cand[j]),[])
            gap=next((j-i for j in range(i+1,min(i+4,end)) if cand[j]),0)
            t=prev
            for _ in range(gap+1): t=nxt(t)
            if t in nx: lab[i]=nxt(prev); print('inferred',k,i+1,lab[i])
            else: print('NO LABEL',k,i+1,c,'after',prev,'|',cl(pages[i])[:80])
        if lab[i]: prev=lab[i]
    for i in range(first,end):
        if lab[i]: idx.append(dict(s=k,ref=f'{k} p. {lab[i]}',ch=lab[i].split('-')[0],url=f'{url}#page={i+1}',t=cl(pages[i])))
    print(k,'pages',first+1,'to',end,'first',lab[first])
aim=open('build/src/aim.txt').read()
aim=re.sub(r'\f?\n?AIM\n+\d+/\d+/\d+\n','\n',aim); aim=re.sub(r'\n\d+/\d+/\d+\n+AIM\n','\n',aim)
aim=aim.replace('−','-').replace('\f','\n')
aim=aim[re.search(r'\n1-1-1\. +General\n+a\.',aim).start():]
parts=re.split(r'\n(?=\d{1,2}-\d{1,2}-\d{1,2}\. +[A-Z])',aim); seen={}
for p in parts[1:]:
    m=re.match(r'(\d+)-(\d+)-(\d+)\. +(.+)',p); r='-'.join(m.group(1,2,3))
    if len(p)<150 and '....' in p: continue
    d=dict(s='AIM',ref=f'AIM {r}',title=m[4].strip(),url=f'{B}/air_traffic/publications/atpubs/aim_html/chap{m[1]}_section_{m[2]}.html',t=cl(p))
    if r in seen:
        if len(d['t'])>len(seen[r]['t']): seen[r].update(d)
    else: seen[r]=d; idx.append(d)
for p in (1,21,39,43,61,68,71,91,830):
    for d in ET.parse(f'build/src/far{p}.xml').getroot().iter('DIV8'):
        h=cl(''.join(d.find('HEAD').itertext())); t=cl(' '.join(' '.join(e.itertext()) for e in d))
        T=49 if p==830 else 14
        idx.append(dict(s='FAR',ref=f"{T} CFR {d.get('N')}",title=h,url=f"https://www.ecfr.gov/current/title-{T}/section-{d.get('N')}",t=t))
    for d in ET.parse(f'build/src/far{p}.xml').getroot().iter('DIV9'):
        n=d.get('N')
        if n and n.startswith('Appendix'): idx.append(dict(s='FAR',ref=f'14 CFR {n}',title=n,url=f'https://www.ecfr.gov/current/title-14/part-{p}',t=cl(' '.join(d.itertext()))))
kt=cl(open('build/src/kt.lay').read()); idx.append(dict(s='ACS',ref='ACS Knowledge Test Table (Oct 2024)',url=B+'/training_testing/testing/acs/acs_knowledge_test_table.pdf',t=kt))
for i,p in enumerate(open('build/src/acs.lay').read().split('\f')):
    m=re.findall(r'\(FAA-S-ACS-6C\)\s+(\w+)\s*$',p)
    if m: idx.append(dict(s='ACS',ref=f'FAA-S-ACS-6C p. {m[-1]}',url=B+f'/training_testing/testing/acs/private_airplane_acs_6.pdf#page={i+1}',t=cl(p)))
# The AFH PDF has invisible layout numbers in its text layer, such as "1. Power 21586 2. Attitude". Readers never see them.
for d in idx:
    if d['s']=='AFH': d['t']=re.sub(r' \d{4,5}(?= \d\. [A-Z])','',d['t'])
json.dump(idx,open('build/idx.json','w'))
# ACS codes
codes={};L=open('build/src/acs.lay').read()
for m in re.finditer(r'^ *(PA\.[IVX]+\.[A-Z]\.[KRS]\d+[a-z]?) {2,}(.+(?:\n {14,}\S.*)*)',L,re.M):
    if 'PA.' in m[2]: continue
    codes.setdefault(m[1],cl(re.sub(r'^[a-z]\. ','',m[2])))
json.dump(codes,open('codes.json','w'))
from collections import Counter; print(Counter(d['s'] for d in idx),len(codes),codes['PA.I.D.K1'])
