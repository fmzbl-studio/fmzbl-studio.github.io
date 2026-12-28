"""Run with python3 tools/check-trial.py http://localhost:8754"""
import sys
from playwright.sync_api import sync_playwright

url=sys.argv[1].rstrip('/')+'/pantry-trial.html'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page=browser.new_page()
    page.goto(url)
    page.click('#compare')
    files={}
    for key in ['plans','template','audit']:
        with page.expect_download() as download:
            page.click('#'+key)
        files[key]=download.value.path().read_bytes()
    assert b'A,40,24,6,7,3,12' in files['plans']
    tag=files['plans'].splitlines()[1].split(b',')[-1]
    def sheet(rows,identifier=tag):
        return b'site,requested,delivery\n'+b''.join(row+b','+identifier+b'\n' for row in rows.splitlines())
    assert files['template']==sheet(b'A,\nB,\nC,')
    assert b'(audit deliveries' in files['audit']
    page.fill('#sheet','site,daily,stock,usual\nA,3,4,5\nA,3,4,6')
    assert not page.is_visible('#plans')
    page.click('#compare')
    assert 'Repeated' in page.inner_text('#preview')
    page.close()
    page=browser.new_page(viewport={'width':320,'height':800})
    page.goto(url)
    page.context.set_offline(True)
    traffic=[]
    page.on('request',lambda r:traffic.append(r.url))
    def load(key,data):
        page.set_input_files('#'+key,{'name':key+'.csv','mimeType':'text/csv','buffer':data})
    def assess(data,message):
        load('requests',data)
        page.click('#scoring button')
        page.wait_for_function('s=>document.querySelector("#outcome").innerText.includes(s)',arg=message)
    load('saved',files['plans'])
    assess(files['template'],'whole counts')
    assess(sheet(b'A,2\nB,3'),'each saved')
    requests=sheet(b'C,96\nB,84\nA,108')
    assess(sheet(b'C,96\nB,84\nA,108',b'D0000000000000000'),'different deliveries')
    assess(requests,'Sites short')
    assert page.locator('#outcome table').first.locator('td').all_text_contents()==['Usual','24','2','Pantry','0','0']
    for width in [320,390,1280]:
        page.set_viewport_size({'width':width,'height':850})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    with page.expect_download() as download:
        page.click('#export-result')
    assert b'A,108,6,7,12,0' in download.value.path().read_bytes()
    assess(sheet(b'A,96\nB,108\nC,84'),'Sites short')
    assert page.locator('#outcome table').first.locator('td').all_text_contents()==['Usual','0','0','Pantry','24','1']
    assess(sheet(b'A,96+\nB,84+\nC,84+'),'do not establish')
    assert page.locator('#outcome table').first.locator('td').all_text_contents()==['Extra units covered','-24','24','Fewer sites short','-1','2']
    with page.expect_download() as proof:
        page.click('#bounds')
    if len(sys.argv)>2:
        proof.value.save_as(sys.argv[2])
    assess(sheet(b'A,108+\nB,84\nC,96'),'Pantry covers more')
    assess(sheet(b'A,96\nB,108+\nC,84'),'usual plan covers more')
    assess(sheet(b'A,96++\nB,108+\nC,84'),'whole counts')
    assert not page.is_visible('#bounds')
    load('saved',files['plans'].replace(b'6,7,3',b'6,6,3'))
    assess(requests,'fail the allocation')
    assert not page.is_visible('#export-result')
    assert not traffic,traffic
    browser.close()
    print('Both outcomes, downloads, invalid inputs and offline scoring passed')
