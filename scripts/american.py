"""American spelling in scenario and lesson text. Takes the same pack lock as edit-scenario.ts. Run: python3 scripts/american.py"""
import re,glob,os,time
M={'aeroplane':'airplane','aeroplanes':'airplanes','practise':'practice','practised':'practiced','practising':'practicing','practises':'practices','manoeuvre':'maneuver','manoeuvres':'maneuvers','manoeuvring':'maneuvering','colour':'color','colours':'colors','centre':'center','centreline':'centerline','localiser':'localizer','stabilised':'stabilized','pressurisation':'pressurization','recognise':'recognize','recognised':'recognized','authorise':'authorize','authorises':'authorizes','authorised':'authorized','authorisation':'authorization','organise':'organize','metre':'meter','metres':'meters','tyre':'tire','tyres':'tires','defence':'defense','licence':'license','cancelled':'canceled','cancelling':'canceling','travelling':'traveling','behaviour':'behavior','favour':'favor','grey':'gray','programme':'program','judgement':'judgment','neighbour':'neighbor','apologise':'apologize','emphasise':'emphasize','prioritise':'prioritize','minimise':'minimize','realise':'realize','realised':'realized','memorise':'memorize','labelled':'labeled','signalling':'signaling','levelled':'leveled','levelling':'leveling','kerb':'curb','whilst':'while','towards':'toward'}
R=re.compile(r'\b('+'|'.join(sorted(M,key=len,reverse=True))+r')\b',re.I)
def f(m):
    w=m.group(0); r=M[w.lower()]; return r.capitalize() if w[0].isupper() else r
n=0
for p in glob.glob('content/scenarios/*.json')+glob.glob('content/lessons/*.json')+glob.glob('content/reference/*.json'):
    l=p+'.lock'
    while True:
        try: os.mkdir(l); break
        except FileExistsError: time.sleep(.1)
    try:
        s=open(p).read()
        t='\n'.join(x if '"url"' in x or 'CAP 413' in x else R.sub(f,x) for x in s.split('\n'))
        c=sum(a!=b for a,b in zip(s.split('\n'),t.split('\n')))
        if c: open(p+'.tmp','w').write(t); os.replace(p+'.tmp',p); n+=c
    finally: os.rmdir(l)
print('lines changed',n)
