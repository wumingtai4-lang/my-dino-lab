import ast, math
from pathlib import Path
from playwright.sync_api import sync_playwright

src = ast.parse(Path('work/check_charge.py').read_text())
CLOCK = next(ast.literal_eval(n.value) for n in src.body if isinstance(n, ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
URL='http://127.0.0.1:3000/'

def run(browser,fps):
    p=browser.new_page(viewport={'width':1440,'height':900})
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.add_init_script(CLOCK)
    p.goto(URL)
    p.select_option('#trail-mode','grass')
    assert p.get_by_role('meter',name='Stamina').is_visible()
    get=p.evaluate
    assert get('[stamina,staminaBar.value,staminaValue.textContent]') == [100,100,'100']
    get("action.click()")
    # A long clear stretch allows us to spend a whole bar without colliding.
    get("obstacles[0].position = 10000")
    current=0
    def go(end):
        nonlocal current
        assert end>=current
        times=[]
        while current+1000/fps<end:
            current+=1000/fps;times.append(current)
        times.append(end);current=end
        p.evaluate("ts=>ts.forEach(renderAt)",times)
    def launch(hold):
        before=get('stamina')
        p.keyboard.down('Space')
        assert get('elevation===0 && upwardSpeed===0 && charge !== null')
        if hold>1:
            go(current+hold-1)
            assert get('stamina') == before
            go(current+1)
        if hold==150:
            if get('charge !== null'):
                go((get('completedTicks')+1)*1000/120+.001)
            assert get('charge===null && upwardSpeed > 0')
            after=get('stamina')
            p.keyboard.up('Space')
            assert get('stamina')==after
        else:p.keyboard.up('Space')
        assert get('charge===null')
        assert get("staminaBar.value === Math.floor(stamina) && +staminaValue.textContent === staminaBar.value")
        return get('[stamina,upwardSpeed]')
    def land():
        speed=get('upwardSpeed')
        land_tick=get('completedTicks')+math.ceil(2*speed/510*120)
        before=get('stamina')
        go(land_tick*1000/120+0.001)
        assert get('[elevation,upwardSpeed,stamina,landedAtTick]')==[0,0,before,land_tick]

    for balance in [76,52,28]:
        assert launch(150)==[balance,223]
        land()
    points,speed = launch(37.5);assert math.isclose(points,16) and math.isclose(speed,160.75)
    land()
    points,speed = launch(150);assert points==0 and math.isclose(speed,181.5)
    land()
    landed=get('landedAtTick')*1000/120
    assert launch(0)==[0,0]
    assert p.locator('#stamina-message').inner_text()=='Too tired to jump'
    if fps==60:
        p.set_viewport_size({'width':390,'height':844})
        p.screenshot(path='/workspace/work/stamina-tired-mobile.png')
        assert get('document.documentElement.scrollWidth===innerWidth')
        p.set_viewport_size({'width':1440,'height':900})
        p.wait_for_timeout(1300)
        assert p.locator('#stamina-message').inner_text()==''
    # Recovery uses grounded physics ticks. Failed attempts do not postpone it.
    go(landed+400+.001);assert get('stamina')==0
    go(landed+400+1000/120+.001);assert get('stamina')==.25
    go(landed+400+31*1000/120+.001);assert get('stamina')==7.75
    assert launch(0)==[7.75,0]
    go(landed+400+32*1000/120+.001);assert get('stamina')==8
    assert launch(0)==[0,140]
    assert p.locator('#stamina-message').inner_text()==''
    land()
    go(current+1400);assert get('stamina')==30
    go(current+5000);assert get('[stamina,staminaBar.value]')==[100,100]

    # Canceled crouch never pays, and restart while airborne refills.
    p.keyboard.down('Space');go(current+70)
    get("window.dispatchEvent(new Event('blur'))")
    p.keyboard.up('Space')
    assert get('[stamina, upwardSpeed, charge]')==[100,0,None]
    assert launch(75)==[84,181.5]
    p.keyboard.press('r')
    assert get('[stamina,staminaBar.value,elevation,upwardSpeed,charge]')==[100,100,0,0,None]
    p.keyboard.press('Space')
    assert get('stamina')==92
    get("document.getElementById('restart').click()")
    assert get('[stamina,staminaBar.value]')==[100,100]
    assert not errors,errors
    p.close()
    print(f'{fps} fps: once-only debit, 16-point fallback, tired warning, minimum boundary, delayed refill, cap and restart passed.',flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    for rate in [15,60,144]: run(browser,rate)
    page=browser.new_page()
    page.goto(URL);page.evaluate('document.fonts.ready')
    for width in [320,390,530,531,680,768,1440]:
        page.set_viewport_size({'width':width,'height':900})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('#stamina').bounding_box()['width']>30
        if width in [390,1440]:page.screenshot(path=f'/workspace/work/stamina-{width}.png')
    browser.close()
print('Responsive bar fits 320–1440 px.',flush=True)
