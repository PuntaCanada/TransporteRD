#!/usr/bin/env python3
"""Prepare, validate and live-check static social cards. No runtime image service."""
import argparse, html, json, re, struct, subprocess, time
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.robotparser import RobotFileParser
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parent.parent
CFG=json.loads((ROOT/'scripts/social-card.json').read_text(encoding='utf8'))
BASE='https://'+CFG['slug']+'.pages.dev'
PUBLIC=ROOT/CFG['public']
IMAGE=CFG['image']
IMAGE_URL=BASE+'/'+IMAGE
PAGES=CFG['pages']
class Head(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True);self.meta={};self.canonical=None;self.title='';self.in_title=False;self.in_head=True
 def handle_starttag(self,tag,attrs):
  if not self.in_head:return
  a=dict(attrs)
  if tag=='meta':
   key=a.get('property') or a.get('name')
   if key and 'content' in a:self.meta.setdefault(key,[]).append(a['content'])
  if tag=='link' and a.get('rel')=='canonical':self.canonical=a.get('href')
  if tag=='title':self.in_title=True
 def handle_endtag(self,tag):
  if tag=='title':self.in_title=False
  if tag=='head':self.in_head=False
 def handle_data(self,data):
  if self.in_head and self.in_title:self.title+=data
 def get(self,key,default=''):return self.meta.get(key,[default])[0]
def parse(source):
 p=Head();p.feed(source);return p
def home_url(rel):
 return BASE+'/'+str(Path(rel).parent).replace('.','',1).strip('/')+'/' if '/' in rel else BASE+'/'
def tag(key,value):
 return '<meta '+('property' if key.startswith('og:') else 'name')+'="'+key+'" content="'+html.escape(value,quote=True)+'">'
def modify_home(rel):
 path=PUBLIC/rel;source=path.read_text(encoding='utf8');p=parse(source)
 title=p.get('og:title') or p.title.strip()
 desc=p.get('og:description') or p.get('description')
 assert title and desc, f'Missing title/description: {rel}'
 desired={'og:type':p.get('og:type') or 'website','og:site_name':CFG['name'],'og:title':title,'og:description':desc,'og:url':p.get('og:url') or p.canonical or home_url(rel),'og:image':IMAGE_URL,'og:image:type':'image/png','og:image:width':'1200','og:image:height':'630','og:image:alt':CFG['name'],'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':desc,'twitter:image':IMAGE_URL,'twitter:image:alt':CFG['name']}
 def replace_head(m):
  head=m.group(0)
  def remove_meta(match):
   a=parse(match.group(0))
   return '' if any(k in desired for k in a.meta) else match.group(0)
  head=re.sub(r'<meta\b[^>]*>',remove_meta,head,flags=re.I)
  return head[:-7]+''.join(tag(k,v) for k,v in desired.items())+head[-7:]
 result,n=re.subn(r'<head\b[^>]*>[\s\S]*?</head>',replace_head,source,count=1,flags=re.I)
 assert n==1,rel
 path.write_text(result,encoding='utf8')
def render():
 from PIL import Image,ImageDraw,ImageFont
 im=Image.new('RGB',(1200,630),CFG['bg']);d=ImageDraw.Draw(im)
 def font(size,bold=False):return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if bold else '')+'.ttf',size)
 accent=CFG['accent'];bg=CFG['bg'];head=CFG['headline']
 d.rectangle((0,0,13,630),fill=accent);d.rounded_rectangle((76,58,142,124),radius=14,fill=accent)
 d.text((109,91),CFG['mark'],font=font(23,True),fill=bg,anchor='mm')
 d.text((164,91),CFG['name'],font=font(39,True),fill='white',anchor='lm')
 d.line((76,153,1124,153),fill=accent,width=2)
 size=72
 while any(d.textlength(line,font=font(size,True))>1048 for line in head.split('\n')):size-=1
 d.multiline_text((76,206),head,font=font(size,True),fill='white',spacing=13)
 d.text((76,460),CFG['subtitle'],font=font(30),fill=accent)
 d.line((76,530,1124,530),fill=accent,width=2)
 d.text((76,555),CFG['slug']+'.pages.dev',font=font(24),fill='white')
 im.save(PUBLIC/IMAGE,optimize=True)
 with Image.open(PUBLIC/IMAGE) as check:check.verify()
def edit(path,transform):
 p=ROOT/path;old=p.read_text(encoding='utf8');new=transform(old)
 assert new!=old, f'Expected change missing: {path}'
 p.write_text(new,encoding='utf8')
def prepare():
 render()
 if CFG['slug']=='islaviva-rd':
  modify_home('index.html')
  def patch(s):
   anchor=' html=html.replace(textPattern,'
   assert s.count(anchor)==1
   return s.replace(anchor,''' html=html.replace(/<meta name="twitter:title" content="[^"]*">/,data.head.ogTitle.replace('property="og:title"','name="twitter:title"'));
 html=html.replace(/<meta name="twitter:description" content="[^"]*">/,data.head.ogDescription.replace('property="og:description"','name="twitter:description"'));
'''+anchor)
  edit('scripts/build-homepages.mjs',patch)
  subprocess.run(['node','scripts/build-homepages.mjs'],cwd=ROOT,check=True)
 elif CFG['slug']=='boellerfakten':
  modify_home('index.html')
  def patch(s):
   assert "import {writeSocialCard} from './social-card.mjs';" in s and "writeSocialCard(path.join(out,'social-card.png'));" in s
   s=s.replace("import {writeSocialCard} from './social-card.mjs';\n",'').replace("writeSocialCard(path.join(out,'social-card.png'));","fs.copyFileSync('"+IMAGE+"',path.join(out,'"+IMAGE+"'));fs.copyFileSync('"+IMAGE+"',path.join(out,'social-card.png'));")
   s=s.replace(BASE+'/social-card.png',IMAGE_URL)
   s=s.replace('<meta property="og:title" content="${esc(x.title)}">','<meta property="og:title" content="${esc(x.title)}"><meta name="twitter:title" content="${esc(x.title)}">')
   for v in ['x.body','description']:
    old='<meta property="og:description" content="${esc('+v+')}">'
    assert old in s
    s=s.replace(old,old+'<meta name="twitter:description" content="${esc('+v+')}">')
   return s
  edit('build.mjs',patch)
  edit('build-test.mjs',lambda s:s.replace('social-card.png',IMAGE))
 else:
  for rel in PAGES:modify_home(rel)
def check_png(b):
 assert b[:8]==b'\x89PNG\r\n\x1a\n' and b[12:16]==b'IHDR'
 assert struct.unpack('>II',b[16:24])==(1200,630)
 assert len(b)<1_000_000 and b[-12:-8]==b'\x00\x00\x00\x00' and b[-8:-4]==b'IEND'
def check_html(source,label):
 p=parse(source)
 for key in ['og:title','og:description','og:url','og:image','twitter:card','twitter:title','twitter:description','twitter:image']:
  assert len(p.meta.get(key,[]))==1 and p.get(key),f'{label}: missing/duplicate {key}'
 for key in ['og:image','twitter:image']:assert p.get(key)==IMAGE_URL,f'{label}: wrong {key}'
 assert p.get('twitter:card')=='summary_large_image'
 assert p.get('og:image:width')=='1200' and p.get('og:image:height')=='630'
 assert p.get('og:title')==p.get('twitter:title')
 assert p.get('og:description')==p.get('twitter:description')
 assert urlsplit(p.get('og:url')).netloc==urlsplit(BASE).netloc
def check():
 check_png((PUBLIC/IMAGE).read_bytes())
 if CFG['slug']=='boellerfakten':
  subprocess.run(['node','build.mjs'],cwd=ROOT,check=True)
  subprocess.run(['node','build-test.mjs'],cwd=ROOT,check=True)
  root=ROOT/'dist';pages=list(root.rglob('index.html'));check_png((root/IMAGE).read_bytes())
 elif CFG['slug']=='islaviva-rd':
  subprocess.run(['node','scripts/build-homepages.mjs','--check'],cwd=ROOT,check=True)
  pages=[PUBLIC/p for p in PAGES]
 else:pages=[PUBLIC/p for p in PAGES]
 for path in pages:check_html(path.read_text(encoding='utf8'),str(path))
 print(f'SOCIAL_CARD_OK {len(pages)} pages, 1200x630 PNG')
def get(url,ua='Twitterbot/1.0'):
 with urlopen(Request(url,headers={'User-Agent':ua}),timeout=15) as response:
  assert response.status==200
  assert urlsplit(response.geturl()).netloc==urlsplit(BASE).netloc
  return response.headers.get_content_type(),response.read()
def live_once():
 try:
  _,b=get(BASE+'/robots.txt');rp=RobotFileParser();rp.parse(b.decode('utf8').splitlines())
  for bot in ['Twitterbot','facebookexternalhit','LinkedInBot','WhatsApp']:
   for url in [BASE+'/',IMAGE_URL]:assert rp.can_fetch(bot,url),f'robots.txt blocks {bot}: {url}'
 except HTTPError as e:
  if e.code!=404:raise
 for rel in PAGES:
  url=home_url(rel);typ,b=get(url);assert typ=='text/html';check_html(b.decode('utf8'),url)
 typ,b=get(IMAGE_URL);assert typ=='image/png';check_png(b)
 print('LIVE_TWITTERBOT_OK',len(PAGES),'homepages and PNG; other bot robots rules checked')
def live():
 for attempt in range(4):
  try:live_once();return
  except Exception as e:
   print('Live check failed:',repr(e),flush=True)
   if attempt==3:raise
   time.sleep(15)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('mode',choices=['prepare','check','live']);a=p.parse_args()
 {'prepare':prepare,'check':check,'live':live}[a.mode]()
