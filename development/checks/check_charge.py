from io import BytesIO
from math import isclose
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:3000/"
CLOCK = """
window.testNow = 1000;
let nextId = 0;
const frames = new Map();
Object.defineProperty(performance, "now", { value: () => window.testNow });
window.requestAnimationFrame = callback => { frames.set(++nextId, callback); return nextId; };
window.cancelAnimationFrame = id => frames.delete(id);
window.renderAt = offset => {
  window.testNow = 1000 + offset;
  const batch = Array.from(frames.values());
  frames.clear();
  for (const callback of batch) callback(window.testNow);
};
"""
INSPECT = """() => {
  window.launches = [];
  window.positions = [];
  const launch = takeOff;
  takeOff = function (ms) {
    launch(ms);
    launches.push([completedTicks, upwardSpeed]);
  };
  const tick = updateJump;
  updateJump = function (surface) {
    tick(surface);
    positions.push([elevation, upwardSpeed]);
  };
  window.spriteBounds = () => {
    const { data } = ctx.getImageData(playerX, art.ground - 100, 50, 102);
    let top = 999, bottom = -1;
    for (let i=0; i<data.length; i+=4) {
      if (data[i] !== 43 || data[i+1] !== 74 || data[i+2] !== 70) continue;
      const y = Math.floor(i / 4 / 50) + art.ground - 100;
      top = Math.min(top,y);
      bottom = Math.max(bottom,y+1);
    }
    return [top,bottom];
  };
}"""
def create_page(browser, **kwargs):
    page=browser.new_page(viewport={'width':1440,'height':900},**kwargs)
    page.add_init_script(CLOCK)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.evaluate(INSPECT)
    return page

def render(page, times):
    page.evaluate('times => times.forEach(renderAt)',times)

def set_time(page, ms):
    page.evaluate('ms => window.testNow = 1000 + ms',ms)

def test_arc(browser, hold, fps):
    p=create_page(browser)
    rest=p.evaluate("spriteBounds()")
    p.keyboard.down("Space")
    bend=p.evaluate("spriteBounds()")
    assert p.evaluate("charge.input === 'Space' && elevation === 0 && upwardSpeed === 0")
    assert bend == [rest[0]+6,rest[1]] and rest[1] == p.evaluate('art.ground'), (rest,bend)
    times=[n*1000/fps for n in range(1,2*fps)]
    render(p,[t for t in times if t < hold])
    set_time(p,hold)
    if hold<150:
        p.keyboard.up("Space")
        assert p.evaluate("charge === null && upwardSpeed > 0 && elevation === 0")
    else:
        render(p,[hold])
        assert p.evaluate("charge === null && launches.length === 1 && spaceDown")
    speed=140+(223-140)*min(1,hold/150)
    assert isclose(p.evaluate('launches[0][1]'),speed)
    if hold>=150:
        assert p.evaluate('launches[0][0]')==18
    render(p,[t for t in times if hold<t<320])
    if hold<150:
        # This press begins in flight. Keep it held through landing.
        set_time(p,320)
        p.keyboard.down('Space')
    render(p,[t for t in times if 320<=t<1250])
    render(p,[1250])
    p.keyboard.down('Space')  # Native repeated keydown on an already held key.
    assert p.evaluate("[state,elevation,upwardSpeed,charge,launches.length]")==["running",0,0,None,1]
    assert p.evaluate('spriteBounds()[1] === art.ground')
    p.keyboard.up('Space')
    assert p.evaluate('launches.length === 1 && upwardSpeed === 0')
    trace=p.evaluate('positions')
    takeoff_tick=p.evaluate('launches[0][0]')
    predicted_flight=2*speed/510
    for i,(y,v) in enumerate(trace[takeoff_tick:],1):
        t=i/120
        expected=speed*t-0.5*510*t*t
        if t<predicted_flight:
            assert isclose(y,expected,abs_tol=1e-8) and isclose(v,speed-510*t,abs_tol=1e-8)
        else: assert [y,v]==[0,0]
    # Fresh down alone crouches; keyup starts a new jump even at zero duration.
    p.keyboard.down("Space"); assert p.evaluate("charge !== null && upwardSpeed === 0")
    p.keyboard.up("Space"); assert p.evaluate("upwardSpeed === 140 && launches.length === 2")
    result=(max(y for y,_ in trace),speed,trace)
    p.close()
    return result

errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    peaks=[]
    for hold in [20,75,150]:
        baseline=None
        for fps in [5,30,60,144]:
            peak,speed,trace=test_arc(b,hold,fps)
            if baseline is not None: assert baseline==trace
            baseline=trace
        print(f"{hold} ms: speed {speed:.2f} px/s, peak {peak:.3f} px, matching trajectories at 5/30/60/144 fps",flush=True)
        peaks.append(peak)
    assert peaks[0]<peaks[1]<peaks[2]
    # Release a full charge with no animation frame between press and release.
    p=create_page(b)
    p.locator('#action').focus();p.keyboard.down('Space')
    set_time(p,220);p.keyboard.up('Space')
    assert p.evaluate("launches.length === 1 && launches[0][0] === 18 && upwardSpeed < 223 && elevation > 0")
    render(p,[6500]);assert p.evaluate("state === 'over'")
    p.keyboard.press('r');assert p.evaluate("state === 'running' && upwardSpeed === 0 && charge === null")
    p.keyboard.down('Space');p.keyboard.press('r');p.keyboard.up('Space')
    assert p.evaluate('charge === null && upwardSpeed === 0')
    p.keyboard.down('Space')
    p.evaluate("window.dispatchEvent(new Event('blur'))")
    render(p,[6725]);p.keyboard.up('Space')
    assert p.evaluate("charge === null && upwardSpeed === 0")
    p.close()
    # Test the existing mobile entry point with actual Chromium touch events.
    p=create_page(b,has_touch=True)
    cdp=p.context.new_cdp_session(p)
    box=p.locator('#game-canvas').bounding_box()
    point={'x':box['x']+65,'y':box['y']+65}
    def touch(kind, points):
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':points})
    touch('touchStart',[point]);assert p.evaluate("typeof charge.input === 'number'")
    set_time(p,75);touch('touchEnd',[])
    assert p.evaluate('upwardSpeed === 181.5')
    render(p,[1000])
    touch('touchStart',[point]);touch('touchCancel',[]);render(p,[1250])
    assert p.evaluate('charge === null && elevation === 0 && launches.length === 1')
    p.close()
    # Exercise the real browser clock and a full jump over the first obstacle.
    normal=b.new_page(viewport={'width':1440,'height':900})
    normal.goto(URL);normal.locator('#action').click()
    normal.wait_for_function('obstacles[0].position - travelled < 91')
    normal.keyboard.down('Space')
    normal.wait_for_function('elevation > 40')
    normal.wait_for_function('elevation === 0 && upwardSpeed === 0')
    normal.keyboard.up('Space')
    assert normal.evaluate("state === 'running' && obstacles[0].position < travelled")
    normal.wait_for_function("state === 'over'",timeout=9000)
    normal.get_by_role('button',name='Run again').click()
    assert normal.evaluate("state === 'running' && charge === null")
    print("Crouch, landing, input latching, cancellation, touch, crystal clearance and restart passed.",flush=True)
    b.close()
assert not errors,errors
with ZipFile(BytesIO(urlopen(URL+'my-dino.zip').read())) as z:
    assert z.testzip() is None
    for name in z.namelist():
        assert z.read(name)==(Path('/workspace')/name).read_bytes(),name
print("Download matches the tested project.",flush=True)
