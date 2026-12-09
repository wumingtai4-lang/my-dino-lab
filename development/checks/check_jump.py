from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
from urllib.request import urlopen
import json, math
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:3000/"
ORIGIN = 1000
CLOCK = """
window.testNow = 1000;
let handle = 0;
let frames = new Map();
Object.defineProperty(performance, "now", {value: () => window.testNow});
window.requestAnimationFrame = cb => { frames.set(++handle, cb); return handle; };
window.cancelAnimationFrame = id => frames.delete(id);
window.renderAt = (time) => {
  window.testNow = time;
  const callbacks = Array.from(frames.values());
  frames.clear();
  for (const cb of callbacks) cb(time);
};
"""
# Advance only the browser clock. The game's own event listeners, scheduler,
# physics, renderer and collision detection run normally.
def run(browser, rate):
    page = browser.new_page(viewport={"width":1440,"height":900})
    errors = []
    page.on('pageerror',lambda exc: errors.append(str(exc)))
    page.add_init_script(CLOCK)
    page.goto(URL)
    page.evaluate("""() => {
      window.trace = [];
      const originalUpdate = update;
      update = function () {
        originalUpdate();
        trace.push([elevation, upwardSpeed]);
      };
    }""")
    page.keyboard.press('Space')
    assert page.evaluate('[state,elevation,upwardSpeed]') == ['running', 0, 223]
    page.keyboard.press('Space')  # Repeated before the first tick, too.
    if rate == "uneven":
        offsets = []
        elapsed = 0
        while elapsed < 2000:
            for delta in [7, 62, 10, 13, 40, 5, 16, 28, 140, 6]:
                elapsed += delta
                offsets.append(elapsed)
    else:
        offsets = [i * 1000/rate for i in range(1,2*rate+1)]
    def render_between(a,b):
        page.evaluate("ts => {for (const time of ts) renderAt(time);}",
                      [ORIGIN+t for t in offsets if a<t<b])
    def press_at(t):
        page.evaluate('(t) => window.testNow = t',ORIGIN+t)
        page.keyboard.press('Space')
    render_between(0,237)
    press_at(237)  # A press during ascent, including between display updates.
    assert 0 < page.evaluate('upwardSpeed') < 223
    render_between(237,621)
    press_at(621)  # A second press during descent must also be ignored.
    assert page.evaluate('upwardSpeed') < 0
    render_between(621,874)
    press_at(874)
    assert page.evaluate('completedTicks === 104 && elevation > 0 && upwardSpeed < 0'), page.evaluate('[state,testNow,performance.now(),clockStart,completedTicks,elevation,upwardSpeed,trace.length]')
    page.evaluate('renderAt(1875)')
    assert page.evaluate('[completedTicks, elevation, upwardSpeed]') == [105,0,0]
    # The sprite's bottom edge is one row below its lowest opaque foot pixel.
    feet = page.evaluate("""() => {
      const colours = ctx.getImageData(playerX, art.ground-40, 50, 43);
      let bottom = -1;
      for (let i=0; i<colours.data.length; i+=4) {
        const d = colours.data;
        if (d[i] === 43 && d[i+1] === 74 && d[i+2] === 70) bottom = Math.floor(i / 4 / 50);
      }
      return [art.ground-40+bottom+1,art.ground];
    }""")
    assert feet[0] == feet[1], feet
    primary_trace = page.evaluate('trace.slice()')
    for n,(h,v) in enumerate(primary_trace[:-1], 1):
        t=n/120
        assert math.isclose(h,223*t-.5*510*t*t,abs_tol=1e-10)
        assert math.isclose(v,223-510*t,abs_tol=1e-10)
    page.keyboard.press('Space') # Fresh press on the landing tick.
    assert page.evaluate('[elevation,upwardSpeed]') == [0,223]
    render_between(875,1750)
    page.evaluate('renderAt(2750)')
    assert page.evaluate('trace.slice(105)') == primary_trace
    assert page.evaluate('[state,elevation,upwardSpeed]') == ['running',0,0]
    # A real collision still freezes the distance score, then R resets the run.
    page.evaluate('renderAt(9000)')
    assert page.evaluate('state')=='over' and int(page.locator('#distance').inner_text())>0
    page.keyboard.press('r')
    assert page.evaluate('[state,elevation,upwardSpeed,completedTicks]') == ['running',0,0,0]
    assert not errors,errors
    page.close()
    return primary_trace

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    baseline=None
    for fps in [5,15,30,60,120,144,'uneven']:
        trace=run(browser,fps)
        if baseline: assert trace == baseline
        baseline=trace
        peak=max(row[0] for row in trace)
        print(f'{fps} fps: peak {peak:.4f} px, landed at tick {len(trace)}, feet at ground, second jump identical',flush=True)
    normal=browser.new_page(viewport={'width':1440,'height':900})
    normal.goto(URL)
    normal.evaluate("document.fonts.ready")
    normal.screenshot(path='/workspace/work/ready.png')
    normal.locator('#action').click()
    normal.keyboard.press('Space')
    normal.wait_for_function('elevation > 10')
    normal.wait_for_function('elevation === 0 && upwardSpeed === 0')
    normal.keyboard.press('Space')
    normal.wait_for_function('elevation > 10')
    normal.wait_for_function("state === 'over'",timeout=10000)
    normal.get_by_role('button',name='Run again').click()
    assert normal.evaluate('state')=='running'
    browser.close()
print('Actual browser clock: Space launched twice and Run again restarted after collision.')
with urlopen(URL+'my-dino.zip') as download:
    with ZipFile(BytesIO(download.read())) as files:
        assert files.testzip() is None
        for name in files.namelist():
            assert files.read(name) == (Path('/workspace')/name).read_bytes()
print('ZIP and project source match.')
