"""Run with python3 tools/check-history.py http://localhost:8754"""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page=browser.new_page(viewport={'width':320,'height':840})
    page.goto(sys.argv[1].rstrip('/')+'/pantry.html')
    page.click('#history-link a')
    page.wait_for_selector('#comparison h2')
    page.click('#history summary')
    assert page.locator('#observations tr').count()==28
    assert page.locator('#sites input:read-only').count()==84
    for width in [320,390,1280]:
        page.set_viewport_size({'width':width,'height':840})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.input_value('#boxes')=='1928'
    for supply,expected in [('1928','6,062'),('0','28,216'),('2363','6,062'),('900',None)]:
        page.fill('#boxes',supply)
        page.wait_for_selector('#comparison h2')
        rows=page.locator('#observations tr').evaluate_all('rows=>rows.map(r=>Array.from(r.cells,c=>Number(c.textContent)))')
        sent=min(int(supply),1928)
        assert sum(row[4] for row in rows)==sent
        for i,(_,total,days,july,boxes,gap,equal_gap,share_gap) in enumerate(rows):
            assert gap==max(0,july-12*boxes)
            assert equal_gap==max(0,july-12*(sent//28+(i<sent%28)))
            if sent==1928:
                assert boxes==(((total+days-1)//days)*22+11)//12
        report=page.inner_text('#comparison')
        if expected:
            assert 'leaves '+expected+' uncovered' in report
        if sent==1928:
            assert '21 of 28' in report and '6,050' in report and '8,541' in report and '2,363' in report
        print(supply,report.splitlines()[0])
    page.fill('#boxes','2363')
    page.select_option('#buffer','25')
    page.wait_for_selector('#comparison h2')
    assert page.input_value('#boxes')=='2363'
    rows=page.locator('#observations tr').evaluate_all('rows=>rows.map(r=>Array.from(r.cells,c=>Number(c.textContent)))')
    assert sum(r[4] for r in rows)==2363
    print(page.inner_text('#comparison'))
    browser.close()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page=browser.new_page()
    page.goto(sys.argv[1].rstrip('/')+'/pantry-study.html')
    page.wait_for_selector('#results table')
    page.click('#replay summary')
    page.click('#run-replay')
    page.wait_for_selector('#run-replay:enabled',timeout=35000)
    assert '32 totals match' in page.inner_text('#replay-status'),page.inner_text('#replay-status')
    for width in [320,390,1280]:
        page.set_viewport_size({'width':width,'height':840})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    for supply,values in [('75',['222,142','999','289,720','713','222,465','1,015']),
                          ('100',['73,399','471','180,758','464','74,166','492'])]:
        page.select_option('#supply',supply)
        cells=page.locator('#results tbody td:not(:first-child)').all_text_contents()
        assert cells==values,cells
        text=page.inner_text('#results')
        expected='943 fewer units to 1,266 more' if supply=='75' else '2,157 fewer units to 2,924 more'
        assert expected in text and 'NaN' not in text
    browser.close()
    print('Study comparisons passed')
