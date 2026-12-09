import ast, json, math
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
root=Path('/workspace/work')
CLOCK=next(ast.literal_eval(n.value) for n in ast.parse((root/'check_charge.py').read_text()).body if isinstance(n, ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
def trial(b,url,version,hold,fps=60,slope=False,remaining=None):
 p=b.new_page(); p.add_init_script(CLOCK)
 p.add_init_script('window.StudyUI={blocksPlay:()=>false}')
 p.goto(url)
 if slope:p.select_option('#trail-mode','hills')
 p.locator('#action').click()
 p.evaluate("""version=>{
   jumpVersion=version;
   window.samples=[];
   const original=updateJump;
   updateJump=function(surface){
     original(surface);
     samples.push([completedTicks+1,travelled,elevation,grounded,groundSample.grade,stamina]);
   }
 }""",version)
 if remaining is not None:p.evaluate('v=>stamina=v',remaining)
 if slope:
  p.evaluate("""()=>{for(let i=0;i<600 && travelled<HillTrail.flagPosition;i++)renderAt(((completedTicks+1)*1000/120)+.00001)}""")
 start=p.evaluate('testNow-1000')
 p.keyboard.down('Space');assert p.evaluate('charge?.input==="Space"')
 p.evaluate("""([a,h,f])=>{for(let t=a+1000/f;t<a+h;t+=1000/f)renderAt(t); renderAt(a+h)}""",[start,hold,fps])
 p.keyboard.up('Space')
 st=p.evaluate('({tick:completedTicks,x:travelled,y:elevation,grade:groundSample.grade,v:upwardSpeed,points:stamina,preset:!!presetJump})')
 assert st['preset']==(version=='A') and p.evaluate('!grounded')
 p.evaluate("""([a,h,f])=>{for(let t=a+h+1000/f;t<a+h+1500;t+=1000/f)renderAt(t);renderAt(a+h+1500)}""",[start,hold,fps])
 rows=p.evaluate('samples').copy();p.close()
 flight=[r for r in rows if r[0]>st['tick']]
 land=next(r for r in flight if r[3])
 flight=[r for r in flight if r[0]<=land[0]]
 assert all(r[-1]==st['points'] for r in flight)
 ys=[r[2]-st['y'] for r in flight]
 return dict(height=max(ys),flight=(land[0]-st['tick'])/120,x0=st['x'],x1=land[1],g0=st['grade'],g1=land[4],after=st['points'],trajectory=ys)

with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory='/workspace/my-dino')) as server:
 Thread(target=server.serve_forever,daemon=True).start()
 url='http://127.0.0.1:'+str(server.server_port)+'/'
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  for hold,bal in [(0,None),(25,None),(75,None),(150,None),(150,16)]:
   a=trial(b,url,'A',hold,15,remaining=bal); bb=trial(b,url,'B',hold,15,remaining=bal)
   for v,ref in [('A',a),('B',bb)]:assert trial(b,url,v,hold,144,remaining=bal)==ref
   gap=max(abs(y-z) for y,z in zip(a['trajectory'],bb['trajectory']))
   print(f'Flat {hold}ms, balance {bal or 100}: A={a["height"]:.3f}px B={bb["height"]:.3f}px; air={a["flight"]:.5f}/{bb["flight"]:.5f}s; max curve difference {gap:.3f}px; end stamina {a["after"]}',flush=True)
   assert a['after']==bb['after'] and abs(a['flight']-bb['flight'])<=1/120 and abs(a['height']-bb['height'])<0.8 and gap>2
  for v in 'AB':
   h=trial(b,url,v,150,60,slope=True)
   print('hill',v,{k:round(i,4) for k,i in h.items() if k!='trajectory'},flush=True)
   assert h['g0']>0 and h['g1']<0
  b.close()
 server.shutdown()
