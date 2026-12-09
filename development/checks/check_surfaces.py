import ast, math
from pathlib import Path
from playwright.sync_api import sync_playwright

URL='http://127.0.0.1:3000/'
src=ast.parse(Path('work/check_charge.py').read_text())
clock=next(ast.literal_eval(n.value) for n in src.body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
colors={'grass':[167,196,110],'sand':[102,78,73],'snow':[255,248,233],'ice':[224,252,245]}

def make(browser,mode='mixed'):
    p=browser.new_page(viewport={'width':1440,'height':900})
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.add_init_script(clock)
    p.goto(URL)
    p.select_option('#trail-mode',mode)
    p.evaluate("""() => {
      window.crystals = [];
      const paintCrystal = art.obstacle;
      art.obstacle = function(ctx,x,variant) { crystals.push(x); paintCrystal(ctx,x,variant); };
      window.groundPixel = x => Array.from(ctx.getImageData(x,art.ground,1,1).data).slice(0,3);
      action.click();
    }""")
    return p

def render(p,t):
    p.evaluate('t=>renderAt(t)',t)

def test_pinned(b,kind):
    p=make(b,kind)
    get=p.evaluate
    assert get('surfaceLabel.textContent').lower()==kind
    assert get('groundPixel(playerX + FOOT_OFFSET)')==colors[kind]
    start_x=get('crystals.at(-1)')
    render(p,300)
    rate={'grass':240,'sand':170,'snow':65,'ice':34}[kind]
    assert math.isclose(get('runSpeed'),rate*.3)
    assert math.isclose(get('travelled'),rate*.3*.3/2)
    assert abs((start_x-get('crystals.at(-1)'))-get('travelled'))<1
    assert get("Number(distanceLabel.textContent)===Math.floor(travelled/8)")
    assert get("speedLabel.textContent===(runSpeed/8).toFixed(1)")
    # Keep the measurements independent of collisions with the normal crystals.
    get('obstacles.forEach((o,i)=>o.position=50000+i*1000)')
    render(p,5000)
    assert math.isclose(get('runSpeed/grassPace(travelled)'),.78 if kind=='sand' else 1,abs_tol=.0001)

    # A full charge has the same ballistic trajectory on every surface.
    p.keyboard.down('Space'); render(p,5150)
    assert get('stamina===76 && upwardSpeed===223')
    v=get('runSpeed')
    p.keyboard.up('Space')
    render(p,5150+1000*52/120+.0001)
    assert math.isclose(get('elevation'),48.75) and get('runSpeed')==v
    render(p,6025);assert get('elevation===0 && upwardSpeed===0 && stamina===76')
    render(p,6425);assert get('stamina')==76
    render(p,6825)
    assert get('stamina')==(82 if kind=='sand' else 88)
    # Restart the isolated course, holding on to its selected surface.
    p.keyboard.press('r')
    assert get('distanceLabel.textContent==="0000" && runSpeed===0 && stamina===100')
    assert get('trailSelector.value')==kind
    p.close()
    print(kind,'verified texture, startup acceleration, cruise speed, obstacle closing distance, jump and recovery',flush=True)

def test_coast(b,kind):
    p=make(b,'grass')
    get=p.evaluate
    get('obstacles.forEach((o,i)=>o.position=50000+i*1000)')
    render(p,1000)
    before=get('[runSpeed, travelled]')
    p.select_option('#trail-mode',kind)
    p.locator('#ease-pace').evaluate('el=>el.click()')
    assert get('[runSpeed, travelled]')==before
    assert get('easedPace') and get('document.activeElement === canvas')
    render(p,1050)
    actual=before[0]-get('runSpeed')
    assert math.isclose(actual,(18 if kind=='ice' else 240)*.05,abs_tol=1e-8)
    render(p,3000)
    before=get('runSpeed')
    p.locator('#ease-pace').evaluate('el=>el.click()')
    render(p,3050)
    assert math.isclose(get('runSpeed')-before,(34 if kind=='ice' else 240)*.05,abs_tol=1e-8)
    p.close()
    return actual

def test_mixed(b,fps):
    p=make(b);g=p.evaluate
    g('obstacles.forEach((o,i)=>o.position=50000+i*1000)')
    assert g('groundPixel(playerX+FOOT_OFFSET+SECTION_LENGTH)')==colors['sand']
    g("""() => {
      window.crossings=[];window.integrationError=0;window.velocityError=0;
      const original=update;
      update = function () {
        const d=travelled, v=runSpeed, previous=surfaceAt(d), tuning=SURFACES[previous];
        original();
        integrationError=Math.max(integrationError,Math.abs((travelled-d)-(v+runSpeed)*.5/120));
        velocityError=Math.max(velocityError,runSpeed-v-tuning.acceleration/120,v-runSpeed-tuning.braking/120);
        if(previous!==surfaceAt(travelled))crossings.push([previous,surfaceAt(travelled),v,runSpeed]);
      };
    }""")
    p.evaluate("fps=>{for(let i=1;i<=fps*16;i++)renderAt(i*1000/fps)}",fps)
    result=g('[travelled,runSpeed,completedTicks,crossings,Number(distanceLabel.textContent)]')
    assert [s[1] for s in result[3]][:4]==['sand','snow','ice','grass'],result
    assert g('integrationError<1e-8 && velocityError<1e-8')
    assert g('groundPixel(playerX+FOOT_OFFSET)')==colors[g('surfaceAt(travelled)')]
    assert result[4]==int(result[0]/8)
    p.close()
    return result

def test_real_course(b,kind):
    p=make(b,kind);g=p.evaluate
    # Use the actual keyboard events to jump a crystal on a fresh course.
    for tick in range(1,750):
        render(p,tick*1000/120+.0001)
        if g('obstacles[0].position-travelled <= 12 + runSpeed*(.15+223/510)'): break
    else:raise AssertionError('missing first crystal')
    p.keyboard.down('Space')
    for step in range(tick+1,tick+175):
        render(p,step*1000/120+.0001)
    p.keyboard.up('Space')
    assert g("state==='running' && elevation===0 && travelled>obstacles[0].position"),kind
    render(p,20000)
    assert g("state==='over' && runSpeed===0")
    p.close()

errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    for kind in colors:
        test_pinned(b,kind)
        test_real_course(b,kind)
    grass=test_coast(b,'grass');ice=test_coast(b,'ice')
    print('50 ms slowdown: grass',round(grass,2),'px/s, ice',round(ice,2),'px/s.',flush=True)
    at15=test_mixed(b,15);at144=test_mixed(b,144)
    assert at15==at144
    print('15 and 144 fps completed identical mixed-trail transitions and distances.',flush=True)
    page=b.new_page()
    page.goto(URL);page.evaluate("document.fonts.ready")
    for width in [320,390,600,760,761,880,1440]:
        page.set_viewport_size({'width':width,'height':900})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if width in [390,1440]: page.screenshot(path=f'/workspace/work/surfaces-{width}.png')
    assert not errors,errors
    b.close()
