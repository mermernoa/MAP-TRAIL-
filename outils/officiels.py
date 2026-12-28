"""Cherche le site officiel des courses qui n'ont qu'une page de calendrier (robots.txt respecté)."""
import json,re,time,html,socket,unicodedata,sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse,urljoin,unquote
from urllib.robotparser import RobotFileParser
import requests
UA='TakeTonTrail/1.0 (+https://taketontrail.fr)'
S=requests.Session();S.headers.update({'User-Agent':UA,'Accept-Language':'fr'})
ev=[e for e in json.load(open('public/data/races.json'))['events'] if e['dateEnd']>='2026-12-28']
ev=[e for e in ev if not e.get('website') or re.search('milesrepublic|finishers',e['website'])]
ev.sort(key=lambda e:(e['dateStart'],-e['popularity']))
sa=lambda s:unicodedata.normalize('NFD',s.lower()).encode('ascii','ignore').decode()
STOP={'le','la','les','de','du','des','d','l','et','a','au','aux','en','by','un','une','the','and','sur','dans'}
def txt(h):
    h=re.sub(r'(?is)<(script|style|noscript).*?</\1>',' ',h);return re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>',' ',h)))
def get(u,t=12):
    r=S.get(u,timeout=t)
    if 'html' not in r.headers.get('content-type',''):return r.status_code,'',r.url
    if r.encoding=='ISO-8859-1':r.encoding=r.apparent_encoding
    return r.status_code,r.text[:1500000],r.url
def robots(b):
    rp=RobotFileParser()
    try:
        r=S.get(b+'/robots.txt',timeout=15);rp.parse(r.text.splitlines() if r.status_code==200 else [])
    except Exception:rp.parse([])
    return rp
# 1. adresses probables d'après le nom
def noms(e):
    w=[x for x in re.split(r'[^a-z0-9]+',sa(e['name'])) if x and not re.fullmatch(r'20\d\d',x)]
    c=[x for x in re.split(r'[^a-z0-9]+',sa(e['city'])) if x]
    k=[x for x in w if x not in STOP]
    v={''.join(w),'-'.join(w),''.join(k),'-'.join(k)}
    if w and w[0] in('le','la','les','l'):v|={''.join(w[1:]),'-'.join(w[1:])}
    if len(k)<=2 or 'trail' not in w:v|={''.join(k)+'trail','trail'+''.join(k),'trail-'+'-'.join(k)}
    v={x for x in v if 7<=len(x)<=45 and x not in {'trailblanc','trail-blanc','trailurbain','urbantrail','urban-trail','trailnocturne'}}
    return [f'{x}.{t}' for x in v for t in('fr','com','org')]+([f'{x}.bzh' for x in v] if e['region']=='Bretagne' else [])+[f'{x}.wixsite.com' for x in()]
def dns(h):
    try:socket.getaddrinfo(h,443);return True
    except Exception:return False
def verif(e,h):
    for sch in('https://','http://'):
        try:
            if not robots(sch+h).can_fetch(UA,sch+h+'/'):return None
            st,d,f=get(sch+h+'/')
        except Exception:continue
        if st!=200:return None
        t=sa(txt(d));ti=re.search(r'(?is)<title[^>]*>(.*?)</title>',d)
        if len(t)<150 or re.search('domain (is )?for sale|domaine (est )?a vendre|parked|sedoparking|hugedomains',t):return None
        k=[x for x in re.split(r'[^a-z0-9]+',sa(e['name'])) if x and x not in STOP and x not in('trail','course','foulee','foulees')]
        ville=re.sub('[^a-z0-9]+',' ',sa(e['city']));T=re.sub('[^a-z0-9]+',' ',t)
        return dict(url=f,titre=html.unescape(ti[1]).strip()[:110] if ti else '',ville=ville in T,mots=sum(x in T for x in k),surs=len(k),trail='trail' in T or 'course' in T,dep=sa(e.get('department')or'~') in t,dates=[t[max(0,m.start()-25):m.end()+5] for m in re.finditer(r'\d{1,2} (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre) 202[67]',t)][:4])
    return None
def deviner(e):
    out=[]
    for h in noms(e):
        if dns(h):
            v=verif(e,h)
            if v and v['trail'] and (v['ville'] or v['mots']>=max(1,v['surs'])):out.append(v)
    return e['id'],out[:4]
# 2. lien « site » donné par la page de calendrier
def liens(h,f):
    L=[]
    for m in re.finditer(r'(?is)<a\b[^>]*href=["\'](https?://[^"\']+)["\'][^>]*>(.*?)</a>',h):
        L.append((html.unescape(m[1]),txt(m[2]).strip()[:60]))
    for m in re.finditer(r'"(?:website|websiteUrl|officialWebsite|officialWebsiteUrl|sameAs|facebookUrl|instagramUrl|url)\\?"\s*:\s*\\?"(https?:[^"\\]+)',h):L.append((m[1].replace('\\/','/'),'json'))
    bad=r'milesrepublic|finishers\.com|google\.|apple\.com|play\.|strava|twitter|x\.com|linkedin|youtube|tiktok|cloudinary|schema\.org|w3\.org|mapbox|openstreetmap|vercel|sentry|intercom|crisp|whatsapp|utmb\.world/?$|wikimedia|wikipedia|gstatic|sharer|garmin|trustpilot|discord|creativecommons'
    return [list(x) for x in dict.fromkeys(map(tuple,L)) if not re.search(bad,x[0],re.I)][:12]
def calendrier(hote,pause,maxi):
    l=[e for e in ev if hote in(e.get('website') or '')];out={};t0=time.time();rp={};refus=0
    for e in l:
        u=e['website'];b='https://'+urlparse(u).netloc
        if b not in rp:rp[b]=robots(b)
        if not rp[b].can_fetch(UA,u):out[e['id']]='robots';continue
        if time.time()-t0>maxi:break
        try:r=S.get(u,timeout=25)
        except Exception as x:out[e['id']]=type(x).__name__;continue
        if r.status_code==429:
            refus+=1;out[e['id']]='429'
            if refus>=3:break
            time.sleep(min(int(r.headers.get('Retry-After') or 120) if (r.headers.get('Retry-After') or '1').isdigit() else 120,300));continue
        r.encoding='utf-8';out[e['id']]=liens(r.text,r.url) if r.status_code==200 else r.status_code
        time.sleep(pause)
    return out
with ThreadPoolExecutor(3) as y:
    f=y.submit(calendrier,'finishers',2,1200);m=y.submit(calendrier,'milesrepublic',9,2700)
    with ThreadPoolExecutor(24) as x:dev=dict(x.map(deviner,ev))
    F=f.result();M=m.result()
res=[dict(id=e['id'],nom=e['name'],ville=e['city'],date=e['dateStart'],statut=e['dateStatus'],site=e.get('website'),devine=dev.get(e['id'],[]),lien=F.get(e['id'],M.get(e['id']))) for e in ev]
json.dump(res,open('outils/officiels.json','w'),ensure_ascii=False,indent=1)
print(len(res),'devinés',sum(bool(r['devine']) for r in res),'finishers',len(F),'miles',len(M),list(M.values()).count('429'))
