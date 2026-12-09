import ast, json, math
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path('/workspace/work')
clock=next(ast.literal_eval(n.value) for n in ast.parse((root/'check_charge.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
starts=json.loads((root/'tap-mixed-False.json').read_text())
watch="""() => {
  window.events=[]; window.terrains=[];window.clearance=0;
  const updateGame=update, launch=takeOff;
  takeOff = function(ms) {
    const before=stamina; launch(ms);
    if (!grounded) events.push({type:'jump',x:travelled,speed:upwardSpeed,h:elevation,grade:groundSample.grade,before,after:stamina,ms});
  };
  update = function() {
    const wasGrounded=grounded, x=travelled, before=stamina, oldSpeed=runSpeed, oldY=elevation,oldVertical=upwardSpeed;
    updateGame();
    const sur=surfaceAt(travelled);
    if (terrains.at(-1)!==sur) terrains.push(sur);
    if (Math.abs(travelled-x-(oldSpeed+(state==='over'?oldSpeed:runSpeed))*.5/120)>.015)throw Error('distance drift');
    if (Math.floor(travelled/8)!==Number(distanceLabel.textContent))throw Error('score drift');
    if (grounded && elevation!==groundSample.height || elevation<groundSample.height)throw Error('foot penetration');
    if (!grounded && Math.abs(upwardSpeed-(oldVertical-GRAVITY/120))>.00001)throw Error('flight gravity');
    if (stamina<0 || stamina>100 || (!grounded && stamina!==before))throw Error('stamina');
    clearance=Math.max(clearance,elevation-groundSample.height);
    if (grounded && !wasGrounded) {
      events.push({type:'land',x:travelled,h:elevation,grade:groundSample.grade,apex:clearance,after:stamina});
      clearance=0;
    }
  };
  window.stepTicks = n => renderAt(clockStart-1000 + (completedTicks+n)*1000/120+.00001);
  window.until = (predicate,limit=6000) => {
    let i=0;
    while (!predicate() && state==='running' && i++<limit) stepTicks(1);
    if (!predicate()) throw Error(JSON.stringify({x:travelled,state,stamina,events:events.slice(-4)}));
  };
}"""
def run(b):
 p=b.new_page(viewport={'width':1280,'height':800})
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script(clock);p.goto('http://127.0.0.1:3000/')
 g=p.evaluate;p.wait_for_function('scene!=null')
 assert g("state==='ready' && trailMode==='mixed' && !distanceLabel.textContent.match(/[1-9]/) && staminaBar.value===100")
 g(watch);p.locator('#action').click()
 def tick(n):g('stepTicks',n)
 def until(s):g('until(()=>'+s+')')
 def jump(hold,keep=0):
  assert g("grounded && state==='running'")
  p.keyboard.down('Space')
  assert g("charge?.input==='Space'")
  if hold:tick(hold)
  if hold<18: p.keyboard.up('Space')
  else: until('!grounded')
  assert g("!grounded && state==='running' && !charge")
  if hold>=18 and not keep: p.keyboard.up('Space')
  until('grounded')
  if keep:
   spent=g("events.filter(e=>e.type==='jump').length")
   # Repeated keydown events while still holding after landing.
   for _ in range(3):
    p.keyboard.down('Space');tick(2)
   assert g("grounded && !charge && spaceDown && events.filter(e=>e.type==='jump').length")==spent
   p.keyboard.up('Space')
   assert g('grounded && charge===null && !spaceDown')
  return g('events.at(-1)')
 jump(1)
 for _ in range(6):jump(0)
 jump(18,keep=True)
 jump(18)
 assert g('stamina===0 && staminaBar.value===0')
 log=g('events')
 print('start through depletion',[(e['type'],round(e['x']/8,2),round(e.get('apex',0),1),round(e['after'],2)) for e in log],flush=True)
 assert log[1]['apex'] < log[-3]['apex'] and log[-2]['before']<24 and log[-2]['after']==0 and log[-2]['speed']<223
 p.keyboard.press('Space')
 assert g("grounded && !charge && staminaMessage.textContent==='Too tired to jump'")
 tick(48); assert g('stamina===0')
 tick(1); assert g('stamina===.25')
 until('stamina>=8'); assert g('staminaBar.value===8')
 print('Blocked at zero, recovery began after 0.4 s on grass.',flush=True)
 for row in starts[:9]:
  if row['pos']<g('travelled'): continue
  lead=(row['pos']-row['at'])/row['speed']
  until(f"{row['pos']}-travelled<=runSpeed*{lead}")
  assert g('surfaceLabel.dataset.surface===surfaceAt(travelled)')
  # The first sandy crest is an opportunity to jump from one face onto the other.
  hold=({'pebble':3,'shards':3,'cluster':12,'spire':18})[row['kind']]
  jump(hold)
 assert g("terrains.join(',')==='grass,sand,snow,ice'")
 assert g("events.some((e,i)=>e.type==='jump' && e.grade>0.02 && events[i+1]?.type==='land' && events[i+1].grade<-.02)")
 assert g('events.some(e=>e.type==="jump" && e.x>500 && e.before===100)')
 print('Surfaces',g('terrains'),'; slope jumps',g("events.flatMap((e,i)=> e.type==='jump' && e.grade>.02 && events[i+1]?.grade<-.02?[[e.x/8,events[i+1].x/8]]:[])"),flush=True)
 # Jump too low deliberately for the second ice spire.
 target=starts[9]['pos']
 until(f'{target}-travelled<=runSpeed*.32')
 p.keyboard.press('Space')
 until("state==='over'")
 score=g('Number(distanceLabel.textContent)');bal=g('staminaBar.value')
 assert score>392 and bal<100 and g("Number(bestLabel.textContent)===Number(distanceLabel.textContent) && !overlay.hidden")
 print('Ice collision at',score,'m with',bal,'stamina.',flush=True)
 p.keyboard.down('Space');tick(18);p.keyboard.down('Space');p.keyboard.up('Space')
 assert g("state==='running' && grounded && !charge && staminaBar.value===100 && travelled<8 && Number(distanceLabel.textContent)===0 && Number(bestLabel.textContent)==="+str(score))
 p.keyboard.press('Space');assert g("!grounded && stamina<100")
 p.keyboard.press('r');assert g("grounded && staminaBar.value===100 && travelled===0")
 until("state==='over'");p.get_by_role('button',name='Run again').click()
 assert g("grounded && !charge && travelled===0 && staminaBar.value===100 && Number(bestLabel.textContent)==="+str(score))
 assert not errors,errors
 print('Space, R and Run again reset the run; best distance survived.',flush=True)
 p.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium')
  run(b);b.close()
