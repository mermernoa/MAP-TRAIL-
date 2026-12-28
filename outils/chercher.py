"""Photos de lieux (Wikimedia Commons, licences libres) pour les courses sans photo autorisée."""
import json,re,time,io,html,math,sys
from concurrent.futures import ThreadPoolExecutor
import requests
from PIL import Image,ImageDraw
S=requests.Session();S.headers['User-Agent']='TakeTonTrail/1.0 (https://taketontrail.fr; taketontrail@gmail.com)'
API='https://commons.wikimedia.org/w/api.php'
ev=json.load(open('public/data/races.json'))['events']
ev=[e for e in ev if re.search('Miles|Finishers',e.get('imageCredit') or '')]
ev.sort(key=lambda e:(e['dateEnd']<'2026-12-28',e['dateStart']))
BON=r"panorama|paysage|vue|vall[ée]e|\bmont\b|montagne|massif|sommet|\bcol\b|cr[êe]te|\blac\b|[ée]tang|for[êe]t|\bbois\b|rivi[èe]re|gorge|falaise|c[ôo]te|plage|\bcap\b|pointe|colline|vigne|vignoble|village|ch[âa]teau|canal|landscape|\bview\b|valley|mountain|forest|\blake\b|cascade|rocher|dune|marais|causse|puy|sentier|chemin|remparts|abbaye|moulin|pont"
MAL=r"plan\b|carte|\bmap\b|logo|blason|coat|inscription|tomb|plaque|gare\b|\btrain|sncf|\bter\b|locomotive|autorail|monument aux|war memorial|cimeti|int[ée]rieur|interior|vitrail|statue|retable|autel|orgue|cloche|portrait|carte postale|cpa\b|postcard|18\d\d|19[0-7]\d|panneau|sign\b|mairie|[ée]cole|coll[èe]ge|lyc[ée]e|parking|voiture|\bbus\b|tram|rond-point|zone |usine|magasin|supermarch|herbier|insect|papill|fossil|champignon|flower|fleur|bird|oiseau|gen[èe]ve|crash|accident|m[ée]tro|station|chapiteau|d[ée]tail|calvaire|croix|lavoir|puits|maison|rue |h[ôo]tel|poste|airport|a[ée]ro|avion|aircraft|satellite|sentinel|iss0|nasa|affiche|livre|manuscr|sceau|monnaie|minéral|mineral|mus[ée]e|sculpture|peinture|painting|drawing|dessin|gravure|estampe|maire|match|stade|football|rugby|festival|concert|soldier|military|guerre|bunker"
txt=lambda v:html.unescape(re.sub('<[^>]+>','',v or '')).strip()
def dist(a,b,c,d):
    p=math.radians;return 6371*math.hypot(p(c-a),p(d-b)*math.cos(p(a)))
def ask(e):
    for t in range(5):
        try:
            r=S.get(API,params=dict(action='query',format='json',generator='geosearch',ggscoord=f"{e['lat']}|{e['lng']}",ggsradius=10000,ggslimit=250,ggsnamespace=6,prop='imageinfo|coordinates',colimit=250,iilimit=1,iiprop='url|size|mime|extmetadata',iiurlwidth=1280,iiextmetadatafilter='LicenseShortName|Artist|Categories|Assessments|LicenseUrl|DateTimeOriginal'),timeout=60)
            if r.status_code==200:return (r.json().get('query') or {}).get('pages',{}).values()
        except Exception as x:pass
        time.sleep(3*(t+1))
    return []
def score(e,p):
    ii=(p.get('imageinfo') or [None])[0]
    if not ii or ii.get('mime')!='image/jpeg':return None
    m={k:txt(str(v.get('value',''))) for k,v in ii.get('extmetadata',{}).items()}
    lic=m.get('LicenseShortName','')
    if not re.match(r'(CC0|Public domain|CC BY(-SA)? \d)',lic) or not m.get('Artist') and not re.match('CC0|Pub',lic):return None
    w,h=ii['width'],ii['height'];r=w/h
    if w<1500 or not 1.25<=r<=2.4:return None
    n=p['title'][5:].lower();cat=m.get('Categories','').lower();t=n+' '+cat
    if re.search(MAL,n):return None
    s=14*bool(re.search(BON,n))+6*bool(re.search(BON,cat))-12*bool(re.search(MAL,cat))
    s+=22*('featured pictures' in cat)+14*('quality images' in cat)+8*('valued' in cat)+4*bool(m.get('Assessments'))
    if e['city'].lower() in t:s+=9
    c=(p.get('coordinates') or [{}])[0]
    d=dist(e['lat'],e['lng'],c['lat'],c['lon']) if c.get('lat') else 8
    s-=1.3*d
    y=re.search(r'(20\d\d)',m.get('DateTimeOriginal',''));s+=min(4,(int(y[1])-2008)/4) if y else -3
    if re.search(r'église|church|chapelle|basili|cath[ée]dr',n):s-=7
    return dict(score=round(s,1),titre=p['title'],page=ii['descriptionurl'],url=ii['thumburl'],auteur=m.get('Artist','')[:70],licence=lic,km=round(d,1))
def one(e):
    c=sorted(filter(None,(score(e,p) for p in ask(e))),key=lambda x:-x['score'])
    return e['id'],c[:8]
with ThreadPoolExecutor(4) as x:res=dict(x.map(one,ev))
used={};out={}
for e in ev:
    c=sorted(res[e['id']],key=lambda x:-(x['score']-9*used.get(x['titre'],0)))[:3]
    out[e['id']]=dict(nom=e['name'],ville=e['city'],passe=e['dateEnd']<'2026-12-28',choix=c)
    if c:used[c[0]['titre']]=used.get(c[0]['titre'],0)+1
json.dump(out,open('outils/candidats.json','w'),ensure_ascii=False,indent=1)
print(len(out),'courses,',sum(not v['choix'] for v in out.values()),'sans candidat')
def th(u):
    for t in range(4):
        try:
            r=S.get(u,timeout=60)
            if r.status_code==200:
                i=Image.open(io.BytesIO(r.content)).convert('RGB');i.thumbnail((220,150));return i
        except Exception:pass
        time.sleep(2*(t+1))
ids=[i for i in out if out[i]['choix']];N=24
for k in range(0,len(ids),N):
    g=ids[k:k+N];im=Image.new('RGB',(4*345,6*0+6*190),'white');im=Image.new('RGB',(3*690,8*178),'white');d=ImageDraw.Draw(im)
    jobs=[(j,m,c['url']) for j,i in enumerate(g) for m,c in enumerate(out[i]['choix'])]
    with ThreadPoolExecutor(3) as x:pics=list(x.map(lambda q:th(q[2]),jobs))
    for (j,m,_),p in zip(jobs,pics):
        X,Y=(j%3)*690+m*225,(j//3)*178
        if p:im.paste(p,(X+4,Y+18))
        else:d.text((X+20,Y+60),'(echec)',fill='red')
    for j,i in enumerate(g):d.text(((j%3)*690+4,(j//3)*178+3),f"{k+j} {i.split('-')[0]} {out[i]['nom']} / {out[i]['ville']}".encode('latin1','replace').decode('latin1')[:100],fill='black')
    im.save(f'outils/planche-{k//N:02d}.jpg',quality=80)
