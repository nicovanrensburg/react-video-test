"""Build a copy that needs no server, in build/static: the same front end, reading bank.json directly.

Progress stays in the browser. Usage: python3 tools/static.py
"""
import json,os,re,shutil
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
OUT='build/static'; shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT)
SEARCH='''<meta name="claude:search" content="A phone study app for the FAA private pilot airplane knowledge test. Swipe flashcards left or right to sort what you understand from what you need to learn, then take a timed 60-question multiple choice test by swiping in four directions. Every card and answer quotes and links the FAA handbook, AIM or regulation it comes from. Dark, terminal-like instrument styling in green and amber.">'''
h=open('resources/views/app.blade.php').read()
h=re.sub(r'@php\(.*\)\n','',h); h=re.sub(r'<!-- server:start -->.*?<!-- server:end -->\n','',h,flags=re.S)
h=re.sub(r"\{\{ \$v\('([^']+)'\) \}\}",r'\1',h).replace('</title>\n','</title>\n'+SEARCH+'\n',1)
assert '{{' not in h and '@php' not in h
open(OUT+'/index.html','w').write(h)
for d in('css','js','fonts'): shutil.copytree('public/'+d,f'{OUT}/{d}')
json.dump(json.load(open('content/bank.json')),open(OUT+'/bank.json','w'),ensure_ascii=False,separators=(',',':'))
print(OUT,sorted(os.listdir(OUT)))
