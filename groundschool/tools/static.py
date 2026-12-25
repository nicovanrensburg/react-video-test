"""Build a copy that needs no server: the same front end, reading bank.json directly. Progress stays in the browser.

python3 tools/static.py       build/static, plain files for embedding anywhere
python3 tools/static.py web   build/web, for its own web address: installs to the home screen and works offline
"""
import hashlib,json,os,re,shutil,sys
WEB=sys.argv[1:]==['web']
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
OUT='build/web' if WEB else 'build/static'; shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT)
SEARCH='''<meta name="claude:search" content="A phone study app for the FAA private pilot airplane knowledge test. Swipe flashcards left or right to sort what you understand from what you need to learn, then take a timed 60-question multiple choice test by swiping in four directions. Every card and answer quotes and links the FAA handbook, AIM or regulation it comes from. Dark, terminal-like instrument styling in green and amber.">'''
h=open('resources/views/app.blade.php').read()
h=re.sub(r'@php\(.*\)\n','',h)
if WEB:
    h=re.sub(r"\{\{ asset\('([^']+)'\) \}\}",r'/\1',h).replace("{ bank: '/api/bank', api: '/api', worker: '/sw.js' }","{ bank: '/bank.json', worker: '/sw.js', offline: true }")
    assert '/bank.json' in h and '/manifest.webmanifest' in h
    h=re.sub(r'<!-- server:(start|end) -->\n','',h)
h=re.sub(r'<!-- server:start -->.*?<!-- server:end -->\n','',h,flags=re.S)
h=re.sub(r"\{\{ \$v\('([^']+)'\) \}\}",r'\1',h)
if not WEB: h=h.replace('</title>\n','</title>\n'+SEARCH+'\n',1)
assert '{{' not in h and '@php' not in h
open(OUT+'/index.html','w').write(h)
for d in('css','js','fonts'): shutil.copytree('public/'+d,f'{OUT}/{d}')
json.dump(json.load(open('content/bank.json')),open(OUT+'/bank.json','w'),ensure_ascii=False,separators=(',',':'))
if WEB:
    for f in('manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png'): shutil.copy('public/'+f,OUT)
    # The worker lists every file and a hash of them all, so any change installs a complete new copy.
    files=sorted(os.path.relpath(os.path.join(d,f),OUT) for d,_,fs in os.walk(OUT) for f in fs if not f.startswith('LICENSE'))
    v=hashlib.sha256(b''.join(f.encode()+open(os.path.join(OUT,f),'rb').read() for f in files)).hexdigest()[:12]
    w=open('tools/offline-sw.js').read().replace('__VERSION__',v).replace('__FILES__',json.dumps(['/' if f=='index.html' else '/'+f for f in files]))
    open(OUT+'/sw.js','w').write(w)
print(OUT,sorted(os.listdir(OUT)))
