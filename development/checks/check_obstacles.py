import ast,json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
base=Path('/workspace/work')
clock=next(ast.literal_eval(n.value) for n in ast.parse((base/'check_charge.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='CLOCK')
sweep=(base/'obstacle_sweep.js').read_text()
modes=sys.argv[1:] or ['mixed','grass','sand','snow','ice']
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for m in modes:
        for eased in [False,True]:
            p=browser.new_page(viewport={'width':390,'height':844})
            p.add_init_script(clock)
            p.goto('http://127.0.0.1:3000/')
            rows=p.evaluate(sweep,dict(mode=m,eased=eased,count=100))
            (base/f'sweep-{m}-{eased}.json').write_text(json.dumps(rows))
            worst=min(rows,key=lambda r:r['windowMs'])
            quick=[(r['index'],r['pos']//8) for r in rows if r['quickWins']]
            print(m,eased,'min window',worst['windowMs'],'at',worst['index'],worst['kind'],'min stamina',round(min(r['stamina'] for r in rows),1),'min after ice pair',round(min(r['stamina'] for r in rows if r['index']>=10 and (r['index']-10)%8==0),1),'tall passed with tap',quick,flush=True)
            p.close()
    browser.close()
