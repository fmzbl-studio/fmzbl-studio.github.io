"""Build static wiki pages from authored projects and local product checkouts."""
import json
import posixpath
import re
import subprocess
from functools import lru_cache
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
from bs4 import BeautifulSoup

root = Path(__file__).resolve().parents[1]
F, S, P = 'fresco', 'fresco-script', 'fresco-plugins'

def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(root.parent / repo), *args], text=True)

@lru_cache(None)
def read(repo, file):
    return (root.parent / repo / file).read_text()

def github(repo, file, kind='blob'):
    return f'https://github.com/fmzbl-studio/{repo}/{kind}/main/{file}'

def url(key):
    return 'wiki.html' if key == 'wiki' else f'wiki-{key}.html'

def expand(match):
    name = match[1]
    data = (root/'assets/guides'/name).read_text().rstrip()
    return f'[Download {name}](assets/guides/{name})\n\n```{name}\n{data}\n```'

groups = {
    'Start here': [('wiki','Wiki home'), ('recipes','Live examples'), ('first-fix','01 · Validate the invoice'),
                   ('review-route','02 · Route the review'), ('release-desk','03 · Build a release panel'),
                   ('release-notes','04 · Draft release notes')],
    'Fresco': [('workspace','Working in Fresco'), ('project','Projects and agents'),
               ('portfolio','Portfolio'), ('settings','Settings'), ('runs','Detached runs'),
               ('storage','Storage'), ('updates','Updates')],
    'Fresco Script': [('learn','Your first program'), ('cli','Command line'), ('values','Values and forms'),
                      ('modules','Imports and modules'), ('stdlib','Standard library'), ('cookbook','Cookbook'),
                      ('workflows','Typed workflows'), ('embedding','Embed in Rust'), ('limits','Runtime limits')],
    'Extend Fresco': [('catalog','Plugin catalog'), ('commit','Commit title workshop'),
                      ('plugin-api','Plugin API'), ('framework','Hooks and events'), ('panels','Native panels'),
                      ('config-script','Script configuration'), ('core','Core API'), ('graphics','Graphics')],
    'Quick links': [('learn.html','Learning roadmap'), ('handbook.html','Command handbook'), ('fresco-script.html#play','Playground'),
                    ('plugins.html','Plugin workshop'), ('proofs.html','Proof receipts'), ('inspect.html','Plugin triage'),
                    ('museum.html','Debugging exhibits'), ('versions.html','Releases')]
}
pages = {key:(group,title) for group, entries in groups.items() for key,title in entries if '.html' not in key}
sources = {}
for key, doc in {'workspace':'GETTING_STARTED','project':'PROJECT','portfolio':'PORTFOLIO',
                 'settings':'CONFIGURATION','runs':'PROCESSES','storage':'STORAGE','updates':'UPDATES',
                 'config-script':'CONFIG_SCRIPT','core':'CORE_SCRIPT_API','graphics':'GRAPHICS'}.items():
    sources[key] = (F,'docs/'+doc+'.md')
for key, doc in {'commit':'PLUGIN_WORKSHOP','plugin-api':'PLUGINS','framework':'PLUGIN_FRAMEWORK','panels':'UI'}.items():
    sources[key] = (P,doc+'.md')
sources['learn'] = (S,'docs/GETTING_STARTED.md')
sources['cookbook'] = (S,'docs/COOKBOOK.md')
chunks = re.split(r'(?m)^## [1-9]\. ',read(S,'docs/REFERENCE.md'))
assert len(chunks)==10
slices = {'cli':[1],'values':[2,3],'modules':[4],'stdlib':[5,6],'workflows':[7],'embedding':[8],'limits':[9]}
catalog = [path.split('/')[0] for path in git(P,'ls-files').splitlines()
           if re.fullmatch('[^/]+/README.md',path)]
catalog_text = '''# Plugin catalog

Find a working example, inspect its source and adapt it in your project. Each entry includes the original instructions and the plugin code for that revision.

## Set up the examples

The examples use paths relative to the catalog root. Clone this snapshot once and run the commands from that folder.

```sh
git clone https://github.com/fmzbl-studio/fresco-plugins.git
cd fresco-plugins
```

Read a manifest before installing it. For the difference between trying one hook and keeping a plugin in your project, see [the workshop](plugins.html).

'''
families = {
    'Code review and releases': 'commit-check change-impact test-shards patch-review changelog-draft release-desk case-reducer workflow-lint',
    'Operations and handoffs': 'incident-desk log-alerts log-summary task-list work-requests shift-report fast-smart-reply notes-audit',
    'Files and business data': 'invoice-review csv-report json-inspect number-lines template-lab',
    'Interfaces and experiments': 'desktop-demo cell-studio agent-map credit-budget route-lab evolution-lab learn-limit guide demo-project'
}
assert sorted(' '.join(families.values()).split()) == catalog
for family, names in families.items():
    catalog_text += '## '+family+'\n\n'
    for name in names.split():
        key='example-'+name
        sources[key]=(P,name+'/README.md')
        raw=read(*sources[key])
        title=raw.splitlines()[0].lstrip('# ').strip()
        pages[key]=('Plugin catalog',title)
        description=raw.split('\n\n')[1].replace('\n',' ')
        description=re.sub(r'\[([^]]+)\]\([^)]+\)',r'\1',description).split('. ')[0].rstrip('.')
        catalog_text+=f'- **[{title}]({url(key)})** — {description}.\n'
    catalog_text+='\n'
reverse = {source:key for key,source in sources.items()}
files = set(git(P,'ls-files').splitlines())
docs={}
for key,(group,title) in pages.items():
    original=None
    if key=='catalog':
        text=catalog_text
    elif key in slices:
        original=(S,'docs/REFERENCE.md')
        text='# '+title+'\n\n'+''.join('## '+chunks[n] for n in slices[key])
    elif key in sources:
        original=sources[key]
        text=read(*original)
        if key.startswith('example-'):
            folder=original[1].split('/')[0]
            manifest=next(folder+'/'+n for n in ('manifest.fres','plugin.fres') if folder+'/'+n in files)
            text=text.split('\n## License\n')[0]
            text+='\n\n## Plugin source\n\n[All files]('+github(P,folder,'tree')+') · [Open '+manifest+']('+github(P,manifest)+')\n\n```fres\n'+read(P,manifest).rstrip()+'\n```\n'
    else:
        text=re.sub(r'(?m)^\{\{source:([\w.-]+)\}\}$',expand,(root/'wiki-src'/(key+'.md')).read_text())
    # Fresco Script is presented as its own complete programming language.
    text=re.sub(r'(`{3,})(?:scheme|lisp)\b', r'\1fres', text)
    text=text.replace('parser scheme','parser fres')
    text=text.replace('`steel`/`0.8.3`', 'the Fresco Script runtime version')
    text=text.replace('`steel-core 0.8.3` (MIT OR Apache-2.0)', 'the bundled Fresco Script runtime')
    text=text.replace('`steel-core 0.8.3`', 'the bundled Fresco Script runtime')
    text=text.replace('steel/', 'internal/')
    text=text.replace('STEEL_BACKEND_NAME', 'BACKEND_NAME').replace('STEEL_BACKEND_VERSION', 'BACKEND_VERSION')
    hidden=[]
    def mask(m):
        hidden.append(m.group(0))
        return f'\x00{len(hidden)-1}\x00'
    text=re.sub(r'```.*?```', mask, text, flags=re.S)
    text=re.sub(r'`[^`\n]+`', mask, text)
    prose_fixes=[
      ("Fresco Script is Fresco's scripting language, based on a Scheme runtime.", "Fresco Script is Fresco's scripting language: a complete, standalone language with a typed AI workflow layer."),
      ('[R7RS-small](https://standards.scheme.org/official/r7rs.pdf)', 'the Fresco Script language standard'),
    ]
    for a,b in prose_fixes: text=text.replace(a,b)
    for a,b in [(r'Scheme-based Lisp','modern Lisp-style language'),(r'Lisp-style language with Scheme foundations','modern Lisp-style language'),(r'Scheme-based','Fresco Script'),(r'based on a Scheme runtime','built as its own complete language'),(r'Steel Scheme prelude','Fresco Script runtime prelude'),(r'Steel prelude','Fresco Script runtime prelude'),(r'Steel VM','Fresco Script runtime'),(r'Steel backend','runtime backend'),(r'R7RS/full Fresco Script compatibility layer','complete Fresco Script compatibility layer'),(r'\bScheme\b','Fresco Script'),(r'\bSteel\b','Fresco Script'),(r'\bscheme\b','Fresco Script'),(r'\bsteel\b','Fresco Script')]:
        text=re.sub(a,b,text,flags=re.I)
    text=re.sub(r'(Fresco Script)(\s+\1)+', r'\1', text, flags=re.I)
    for i,t in enumerate(hidden): text=text.replace(f'\x00{i}\x00', t)
    text=re.sub(r'FMZBL\s+(?:Lab|Studio)', 'FMZBL Lab', text, flags=re.I)
    for a,b in [('Learn Fresco Script by planning a room','Learn Fresco Script with a practical booking scenario'),
                ('Double a number','Function basics'),('Clean sign-ups','Normalize contacts'),
                ('Plan a workshop','Check agenda timing'),('Check shipments','Reconcile shipments'),
                ('Skip ahead a million hours','Compute long-horizon forecasts'),
                ('Why does the outage take two hours?','Model service recovery with a transition matrix')]:
        text=text.replace(a,b)
    text=re.sub(r'(?:is\s+)?operated by BUSYCAPY SAS', 'is based in Montevideo, Uruguay', text, flags=re.I)
    text=text.replace('BUSYCAPY SAS','FMZBL Lab')
    text=re.sub(r'FMZBL Lab(\s*·\s*FMZBL Lab)+', 'FMZBL Lab', text)
    rendered=subprocess.check_output(['pandoc','-f','gfm','-t','html5','--no-highlight','--wrap=none'],input=text,text=True)
    doc=BeautifulSoup(rendered,'html.parser')
    # Do not publish license details on site pages; point commercial questions to contact.
    for h in list(doc.find_all('h2')):
        if h.get('id') == 'license' or h.get_text(strip=True).lower() in ('license', 'licensing'):
            node = h
            while node is not None:
                nxt = node.find_next_sibling()
                if node is not h and node.name == 'h2':
                    break
                node.decompose()
                node = nxt
    for el in list(doc.find_all(['p', 'li', 'td'])):
        txt = el.get_text(' ', strip=True)
        if re.search(r'AGPL|commercial (dual )?license|commercial option|LICENSING|proprietary|BUSYCAPY', txt, re.I):
            if el.name == 'td':
                s2 = re.sub(r',?\s*AGPL-3\.0-only', '', el.decode_contents())
                el.clear(); el.append(BeautifulSoup(s2, 'html.parser'))
            else:
                el.clear(); el.append('Commercial licensing: contact hello@fmzbl.com.')
    for a in doc.select('a[href^="assets/guides/"]'):
        if a['href'].endswith(('.fres','.sh')):
            a['download']=''
    if not doc.h1:
        h=doc.new_tag('h1'); h.string=title; doc.insert(0,h)
    if doc.h1.find_next_sibling() and doc.h1.find_next_sibling().name=='p':
        doc.h1.find_next_sibling()['class']='lead'
    if key.startswith('example-'):
        note=doc.new_tag('p',attrs={'class':'note'})
        note.append('Run these examples from the ')
        a=doc.new_tag('a',href='wiki-catalog.html#set-up-the-examples',attrs={'data-local':'1'})
        a.string='plugin catalog checkout'
        note.append(a); note.append('. The complete manifest is at the end of this page.')
        doc.h1.insert_after(note)
    docs[key]=(doc,original)

index=[]
def nav(current):
    items=[]
    for group,entries in groups.items():
        items.append(f'<h2>{group}</h2>')
        for key,title in entries:
            here=' aria-current="page"' if current==key or (key=='catalog' and current.startswith('example-')) else ''
            href=key if '.html' in key else url(key)
            items.append(f'<a href="{href}"{here}>{escape(title)}</a>')
    return '\n'.join(items)

for key,(doc,original) in docs.items():
    group,title=pages[key]
    if original:
        repo,path=original
        for a in doc.select('a[href],img[src]'):
            if a.has_attr('data-local'):
                del a['data-local']
                continue
            attr='href' if a.name=='a' else 'src'
            link=urlsplit(a[attr])
            if link.scheme or link.netloc:
                continue
            target=posixpath.normpath(posixpath.join(posixpath.dirname(path),link.path)) if link.path else path
            local=reverse.get((repo,target))
            if target==path and not link.path:
                local=key
            if target=='docs/REFERENCE.md' and repo==S:
                local=next((k for k in slices if docs[k][0].find(id=link.fragment)), 'cli')
            frag='#'+link.fragment if link.fragment else ''
            if local and (not frag or docs[local][0].find(id=link.fragment)):
                a[attr]=url(local)+frag
            else:
                a[attr]=github(repo,target,'raw' if attr=='src' else 'blob')+frag
    toc=[]
    for heading in list(doc.find_all('h2',recursive=False)):
        hid=heading['id']
        toc.append(f'<a href="#{hid}">{escape(heading.get_text(" ",strip=True))}</a>')
        section=doc.new_tag('section')
        heading.insert_before(section)
        for node in list(heading.next_siblings):
            if node.name=='h2':break
            section.append(node.extract())
        section.insert(0,heading.extract())
    fulltitle=doc.h1.get_text(' ',strip=True)
    index.append([url(key),fulltitle,group,' '.join(node.get_text(' ',strip=True) for node in doc.find_all(recursive=False) if node.name!='section')])
    for section in doc.select('section'):
        if not section.h2: continue
        index.append([url(key)+'#'+section.h2['id'],section.h2.get_text(' ',strip=True),fulltitle,section.get_text(' ',strip=True)])
    if key == 'wiki':
        doc.ol['class']='steps'
    for pre in doc.select('pre'):
        if not pre.code:continue
        label=(pre.get('class') or ['Example'])[0]
        if label.lower() in ('scheme','fres','lisp'): label='Fresco Script'
        box=doc.new_tag('div',attrs={'class':'sample'})
        pre.wrap(box)
        bar=doc.new_tag('div',attrs={'class':'bar'})
        bar.string=label
        button=doc.new_tag('button',type='button');button.string='Copy'
        bar.append(button);box.insert(0,bar)
        pre['tabindex']='0'
    pager=''
    keys=list(pages)
    for delta,side in [(-1,'Previous'),(1,'Next')]:
        pos=keys.index(key)+delta
        if 0<=pos<len(keys) and key.startswith('example-')==keys[pos].startswith('example-'):
            other=keys[pos]
            pager+=f'<a href="{url(other)}"><small>{side}</small>{escape(pages[other][1])}</a>'
    origin=f'<a href="{github(*original)}">Source · main</a>' if original else '<a href="https://github.com/fmzbl/fmzbl-lab/tree/main/wiki-src">Edit this guide</a>'
    output=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(fulltitle)} · FMZBL Lab wiki</title>
<meta name="description" content="{escape(fulltitle)} — FMZBL Lab wiki reference.">
<link rel="canonical" href="https://fmzbl.com/{url(key)}"><link rel="icon" href="assets/mark.svg">
<link rel="stylesheet" href="wiki.css"><link rel="stylesheet" href="commons.css"><script defer src="commons.js"></script><script defer src="inline.js"></script><script defer src="wiki.js"></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="topbar"><a class="brand" href="index.html"><img src="assets/mark.svg" alt="">FMZBL Lab</a>
<nav><a href="learn.html">Learn</a><a href="wiki.html" aria-current="page">Wiki</a><a href="fresco-script.html#play">Playground</a><a href="index.html#bench">Workbench</a></nav>
<button type="button" class="menu" aria-controls="sidebar" aria-expanded="false">Browse</button></header>
<div class="wiki"><aside class="sidebar" id="sidebar">
<div class="search"><input type="search" placeholder="Search wiki   /" aria-label="Search wiki"><div class="results" aria-live="polite" hidden></div></div>
<nav aria-label="Wiki pages">{nav(key)}</nav></aside>
<main id="main"><div class="crumbs"><a href="wiki.html">Wiki</a> / {group}</div>
<article>{doc}</article>
<nav class="pager" aria-label="Continue reading">{pager}</nav>
<footer>{origin}<a href="index.html#company">FMZBL Lab · Montevideo, Uruguay</a></footer></main>
<aside class="toc"><h2>On this page</h2>{''.join(toc) if toc else '<a href="#'+doc.h1.get('id','')+'">'+escape(title)+'</a>'}</aside></div></body></html>'''
    def external_link(match):
        tag=match.group(0)
        href=re.search(r'href="([^"]*)"', tag)
        if not href:
            return tag
        parsed=urlsplit(href.group(1))
        if parsed.scheme in ('http','https') and parsed.netloc.lower() in ('fmzbl.com','www.fmzbl.com'):
            path=parsed.path.lstrip('/') or './'
            relative=path + (('?'+parsed.query) if parsed.query else '') + (('#'+parsed.fragment) if parsed.fragment else '')
            tag=re.sub(r'href="[^"]*"', 'href="'+relative+'"', tag, count=1)
            tag=re.sub(r'\s+target="[^"]*"', '', tag)
            tag=re.sub(r'\s+rel="[^"]*"', '', tag)
            return tag
        external=parsed.scheme in ('http','https')
        if external and 'target=' not in tag:
            return tag.replace('<a ', '<a target="_blank" rel="noopener" ', 1)
        return tag
    output=re.sub(r'<a\b[^>]*>', external_link, output)
    (root/url(key)).write_text(output)
(root/'wiki-index.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':')))
print(len(pages),'pages,',len(index),'search records')
