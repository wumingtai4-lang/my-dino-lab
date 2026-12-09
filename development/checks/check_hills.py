import ast, math
from pathlib import Path
from zipfile import ZipFile
from io import BytesIO
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:3000/'
CLOCK=next(ast.literal_eval(n.value) for n in ast.parse(Path('work/check_charge.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
INSPECT="""() => {
  window.samples = [];
  window.changes = [];
  const original = update;
  update = function() {
    const wasGrounded = grounded, prevX = travelled, prevY = elevation, prevV = upwardSpeed, prevSpeed = runSpeed;
    original();
    samples.push({x: travelled, y: elevation, v: upwardSpeed, speed: runSpeed, grounded,
      h: groundSample.height, grade: groundSample.grade, wasGrounded, prevX, prevY, prevV, prevSpeed});
    if (grounded !== wasGrounded) changes.push(samples.at(-1));
  };
  window.goUntil = (predicate, maxTicks=2000) => {
    for (let i=0; i<maxTicks; i++) {
      renderAt((completedTicks+1)*1000/120+.00001);
      if (predicate()) return;
    }
    throw Error("condition not reached");
  };
  window.footPixels = () => {
    const image=ctx.getImageData(playerX,0,51,canvas.height).data;
    let touching=0,penetration=0;
    for(let x=0;x<51;x++) {
      let bottom=0;
      for(let y=0;y<canvas.height;y++) {
        const i=(y*51+x)*4;
        if(image[i]===43 && image[i+1]===74 && image[i+2]===70) bottom=y+1;
      }
      const top=art.ground-HillTrail.pixelHeight(Math.round(travelled)+x-FOOT_OFFSET);
      if(bottom===top)touching++;
      penetration=Math.max(penetration,bottom-top);
    }
    return {touching,penetration};
  };
}"""

def new(b,mode):
    p=b.new_page(viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.add_init_script(CLOCK);p.goto(URL)
    p.select_option('#trail-mode',mode)
    p.evaluate(INSPECT)
    p.evaluate("action.click()")
    return p

def natural(b,rate):
    p=new(b,'hills')
    p.evaluate("fps=>{for(let i=1;i<=fps*15;i++)renderAt(i*1000/fps);}",rate)
    rows=p.evaluate('samples');events=p.evaluate('changes')
    for row in rows:
        assert row['y'] >= row['h']-1e-10
        free=row['prevY']+row['prevV']/120-510/2/120**2
        if row['grounded']:
            assert row['y']==row['h'] and free<=row['h']+1e-9
        else:
            assert math.isclose(row['v'],row['prevV']-510/120,abs_tol=1e-9)
            assert math.isclose(row['y'], free,abs_tol=1e-9)
        assert abs(row['speed']-row['prevSpeed'])<=240/120+1e-8
    assert len(events)>=4 and [e['grounded'] for e in events[:4]]==[False,True,False,True],events
    launch,land=events[:2];assert 534<=launch['x']<=540 and 558<land['x']<632,(launch,land)
    assert land['grade']<0 and land['y']==land['h']
    assert p.evaluate("stamina===100 && obstacles.length===0")
    for joint in [72,216,360,408,508,534,558,632,672,756,860,896]:
        side=p.evaluate("x=>[HillTrail.sample(x-0.00001),HillTrail.sample(x),HillTrail.sample(x+0.00001)]",joint)
        assert max(abs(pt['grade']) for pt in side)<1e-5
        assert abs(side[2]['height']-side[0]['height'])<1e-8
    rise=next(row for row in rows if row['x']>=144);fall=next(row for row in rows if row['x']>=288)
    assert rise['speed']<.95*(122+rise['x']*.004)
    assert fall['speed']>1.05*(122+fall['x']*.004)
    print(f"{rate} fps: uphill {rise['speed']/8:.2f} m/s; downhill {fall['speed']/8:.2f} m/s; unassisted fall at {launch['x']/8:.2f} m, landed at {land['x']/8:.2f} m",flush=True)
    p.close()
    return [(e['x'],e['y'],e['grounded']) for e in events],rows[-1]

def practice_jump(b):
    p=new(b,'hills');g=p.evaluate
    assert g("obstacles.length===0 && document.getElementById('location-name').textContent==='Hill practice'")
    g("goUntil(()=> travelled>=HillTrail.flagPosition)")
    assert g("grounded && groundSample.grade>0")
    pix=g('footPixels()');assert pix['touching']>0 and pix['penetration']==0,pix
    p.keyboard.down('Space')
    g("goUntil(()=> !grounded)")
    air=g("({x:travelled,h:elevation,v:upwardSpeed,grade:groundSample.grade,speed:runSpeed})")
    assert 152<air['x']<216 and math.isclose(air['v'],223+air['speed']*air['grade'])
    p.keyboard.up('Space')
    g("goUntil(()=>sampleAirborne())") if False else None
    g("goUntil(()=> upwardSpeed<0)")
    p.screenshot(path='/workspace/work/hill-jump.png')
    g("goUntil(()=> grounded)")
    landing=g("changes.at(-1)")
    assert landing['grounded'] and 216<landing['x']<360 and landing['grade']<0
    assert landing['y']==landing['h'] and landing['prevY']>g("HillTrail.sample(samples.at(-1).prevX).height")
    pix=g('footPixels()');assert pix['touching']>0 and pix['penetration']==0,pix
    p.screenshot(path='/workspace/work/hill-landing.png')
    slopeV=g('upwardSpeed')
    p.keyboard.press('Space');assert g('!grounded') and math.isclose(g('upwardSpeed'),140+slopeV)
    p.keyboard.press('r'); assert g('grounded && travelled===0 && elevation===0 && obstacles.length===0')
    p.select_option('#trail-mode','sand');assert g("travelled===0 && obstacles.length>0 && trailMode==='sand'")
    print(f"Pennant jump left uphill at {air['x']/8:.2f} m and landed on the downhill at {landing['x']/8:.2f} m. Painted feet touched the surface, with zero pixel penetration.",flush=True)
    p.close()

errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    lo=natural(b,15);hi=natural(b,144);assert lo==hi
    practice_jump(b)
    page=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    page.goto(URL);page.select_option('#trail-mode','hills');page.evaluate('document.fonts.ready')
    page.screenshot(path='/workspace/work/hill-ready-mobile.png')
    page.locator('#action').tap();page.wait_for_function('travelled >= 150')
    page.locator('#game-canvas').tap();page.wait_for_function('!grounded && elevation>groundSample.height')
    page.wait_for_function('grounded && travelled>200')
    assert page.evaluate('document.documentElement.scrollWidth===innerWidth')
    assert not errors,errors
    b.close()
with ZipFile(BytesIO(urlopen(URL+'my-dino.zip').read())) as z:
    assert z.testzip() is None and 'my-dino/hills.js' in z.namelist()
    for name in z.namelist(): assert z.read(name)==(Path('/workspace')/name).read_bytes()
print('Touch jump, mobile layout, course switching, replay and packaged source passed.')
