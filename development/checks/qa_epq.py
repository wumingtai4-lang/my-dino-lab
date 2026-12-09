"""EPQ study acceptance check. Run with python from the shared workspace.
Actions go through the game UI. Only the animation clock is controlled.
"""
import ast, csv, json, math, re, sys
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright

WORK=Path('/workspace/work')
SRC=Path('/workspace/my-dino')
CLOCK=next(ast.literal_eval(n.value) for n in ast.parse((WORK/'check_charge.py').read_text()).body
           if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
F=['participant_id','assigned_order','round','version','active_play_seconds','restarts','best_score_m',
   'enjoyment_1_to_5','difficulty_1_to_5','play_again_1_to_5']
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

class Game:
    def __init__(self,page):
        self.p=page; self.g=page.evaluate
        self.time=0; self.best=0; self.restarts=0
    def metrics_reset(self):
        self.time=0; self.best=0; self.restarts=0
    def el(self,selector): return self.p.locator(selector)
    def click(self,selector):
        e=self.el(selector)
        assert e.is_visible() and e.is_enabled(),(selector,e.count(),e.is_visible(),e.is_enabled())
        e.click()
    def advance(self,ms,*,running=False):
        delta=self.g("""ms=>{const ticks=completedTicks;renderAt(testNow-1000+ms+.000001);return completedTicks-ticks;}""",ms)
        if running:
            self.time+=delta/120
            self.best=max(self.best,int(self.el('#distance').inner_text()))
        else:assert delta==0,(ms,delta,self.g('state'))
        return delta
    def run(self,restart=False):
        self.click('#action')
        if restart:self.restarts+=1
        assert self.g("state==='running' && grounded && !charge && stamina===100")
    def manual_restart(self):
        self.p.keyboard.press('r'); self.restarts+=1
        assert self.g("state==='running' && travelled===0 && stamina===100")
    def collision(self):
        old=self.g('completedTicks')
        self.advance(6500,running=True)
        assert self.g("state==='over' && !overlay.hidden")
        t=self.g('completedTicks')-old
        assert 0<t<6.5*120
    def clear_first(self):
        assert self.g("state==='running' && grounded")
        # Compare the first obstacle's position with the live speed; never move it.
        for _ in range(150):
            if self.g('obstacles[0].position-travelled <= runSpeed*.32'): break
            self.advance(1000/60,running=True)
        assert self.g('obstacles[0].position-travelled>10 && state==="running"')
        self.p.keyboard.down('Space')
        self.advance(1000/30,running=True)
        self.p.keyboard.up('Space')
        assert self.g('!grounded && stamina<100')
        for _ in range(100):
            if self.g('travelled>298'): break
            self.advance(1000/60,running=True)
        assert self.g('state==="running" && travelled>298 && grounded')
    def form(self,answers,reload=False):
        rank=self.g('StudyData.current().round')
        self.click('#study-rate')
        assert self.el('#study-survey').is_visible()
        assert self.g('StudyData.current().stage')=='survey'
        self.advance(5000)
        self.p.keyboard.press('r')
        self.advance(4500)
        for name in ['enjoyment','difficulty','playAgain']:
            assert self.el(f'input[name="{name}"]:checked').count()==0
            assert self.el(f'input[name="{name}"]').count()==5
        save=self.el('#study-save')
        if save.is_enabled(): save.click()
        assert self.g('StudyData.current().round')==rank and self.el('#study-survey').is_visible()
        if reload:
            self.p.reload()
            self.p.wait_for_selector('#study-survey',state='visible',timeout=4000)
            assert self.g('StudyData.current().stage')=='survey'
            self.advance(12000)
        for name,value in zip(['enjoyment','difficulty','playAgain'],answers):
            e=self.el(f'input[name="{name}"][value="{value}"]')
            # Styled radio buttons may visually hide the real input. Its label is interactive.
            if e.get_attribute('id'):
                label=self.el('label[for="'+e.get_attribute('id')+'"]')
                if label.count():label.click();continue
            label=e.locator('..')
            if label.evaluate("e=>e.tagName==='LABEL'"): label.click()
            else:e.check()
        self.click('#study-save')
        assert not self.el('#study-survey').is_visible()
    def download(self,path):
        with self.p.expect_download() as d:self.click('#study-export')
        dl=d.value
        assert dl.suggested_filename.lower().endswith('.csv')
        dl.save_as(path)
        with path.open(encoding='utf-8-sig',newline='') as f:
            r=csv.DictReader(f)
            assert r.fieldnames==F+['status'],r.fieldnames
            return list(r)
    def layout(self):
        assert self.g('document.documentElement.scrollWidth <= innerWidth+1')
        if self.el('#study-survey').is_visible():
            assert self.el('#study-survey').evaluate('e=>e.scrollWidth<=e.clientWidth+2')

def check(browser,url):
    ctx=browser.new_context(viewport=dict(width=1280,height=860),accept_downloads=True)
    ctx.add_init_script(CLOCK)
    p=ctx.new_page();p.set_default_timeout(3500)
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url); game=Game(p);g=game.g
    assert not g('StudyData.current()') and g('StudyData.rowCount()')==0
    # A stored personal best and a nonstandard course must stay out of the experiment.
    p.select_option('#trail-mode','sand')
    game.run();game.collision()
    personal_best=int(game.el('#best').inner_text())
    assert personal_best>0 and not g('StudyData.current()')
    assert game.el('#study-enter').is_visible()
    expected=[];orders=[]
    for player in [0,1]:
        game.click('#study-enter')
        record=g('StudyData.current()');order=record['order'];uid=record['id']
        assert order in ['AB','BA'];orders.append(order)
        if player:assert order==orders[0][::-1] and uid!=expected[0]['participant_id']
        print('Started participant',player+1,order,flush=True)
        for rank in (1,2):
            game.metrics_reset();record=g('StudyData.current()')
            version=order[rank-1]
            assert (record['version'],record['round'],record['id'],record['stage'])==(version,rank,uid,'ready'),record
            assert f'Version {version}' in game.el('#study-title').inner_text()
            assert game.el('#trail-mode').is_disabled() and game.el('#ease-pace').is_disabled()
            assert g("trailMode==='mixed' && !easedPace && state==='ready' && stamina===100 && travelled===0 && jumpVersion==="+json.dumps(version))
            assert int(game.el('#best').inner_text())==0
            course=g('Array.from({length:20},(_,i)=>courseObstacle(i))')
            if expected:assert course==course0
            else:course0=course
            game.advance(8000)
            game.run()
            if player==0 and rank==1:
                game.advance(750,running=True)
                # Losing focus before a jump commits clears the pending charge and freezes time.
                p.keyboard.down('Space');game.advance(25,running=True)
                g("dispatchEvent(new Event('blur'))")
                assert g('pausedAt!==null && !charge && stamina===100')
                game.advance(7000)
                g("dispatchEvent(new Event('focus'))")
                p.keyboard.up('Space')
                assert g('pausedAt===null && !charge')
                game.advance(225,running=True)
                game.manual_restart();game.collision()
                game.advance(16000) # post-collision time is excluded
                game.run(restart=True)
                game.clear_first() # a new high score, still alive
                assert game.best>30
            elif player==0 and rank==2:
                game.advance(1250,running=True)
                p.reload();p.wait_for_selector('#action',state='visible')
                game.advance(3700)
                assert g('StudyData.current().stage')=='playing'
                game.run(restart=True)
                game.advance(525,running=True)
            else:
                game.advance(1000*(.5+player*.2+rank*.1),running=True)
            answers=[1+player+rank,5-rank,4-player]
            expected.append(dict(zip(F,(uid,order,rank,version,game.time,game.restarts,game.best,*answers))))
            game.form(answers,reload=(player==0 and rank==1))
            result=game.download(WORK/'qa-epq-results.csv')
            assert len(expected)==len(result),(expected,result)
            for observed,want in zip(result,expected):
                assert observed['status']=='complete'
                for col,val in want.items():
                    if col=='active_play_seconds':
                        assert abs(float(observed[col])-val)<.010,(col,val,observed[col],observed)
                    else: assert observed[col]==str(val),(col,val,observed[col],observed)
            print('Round data matched',version,game.restarts,'restarts,',game.best,'m,', round(game.time,3),'seconds.',flush=True)
        assert not g('StudyData.current()')
        assert not game.el('#trail-mode').is_disabled() and int(game.el('#best').inner_text())==personal_best
        game.layout()
        p.reload();game.layout()
        assert not g('StudyData.current()') and g('StudyData.rowCount()')==len(expected)
        if player==0:p.set_viewport_size(dict(width=320,height=680))
    game.run();game.collision()
    assert g('StudyData.rowCount()')==4
    final=game.download(WORK/'qa-epq-all.csv')
    assert final==result
    print('Two players got opposite orders. Final 4 CSV rows persisted through reload and free play.',flush=True)
    assert not errors,errors
    ctx.close()
if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(SRC))) as srv, sync_playwright() as pw:
        Thread(target=srv.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path='/usr/bin/chromium')
        try:check(b,'http://127.0.0.1:'+str(srv.server_port)+'/')
        finally:b.close();srv.shutdown()
