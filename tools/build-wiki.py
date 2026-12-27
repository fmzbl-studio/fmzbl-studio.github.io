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
    'Start here': [('wiki','Wiki home'), ('library','Full documentation index'), ('recipes','Code examples'), ('first-fix','01 · Validate the invoice'),
                   ('review-route','02 · Route the review'), ('release-desk','03 · Build a release panel'),
                   ('release-notes','04 · Draft release notes')],
    'Fresco': [('workspace','Working in Fresco'), ('project','Projects and agents'),
               ('portfolio','Portfolio'), ('settings','Settings'), ('runs','Detached runs'),
               ('storage','Storage'), ('updates','Updates')],
    'Fresco Script': [('learn','Your first program'), ('wiki-script-spec.html','Language specification'), ('wiki-script-reference-complete.html','Full reference'), ('orbit','Orbit expressions'), ('cli','Command line'), ('values','Values and forms'),
                      ('modules','Imports and modules'), ('stdlib','Standard library'), ('cookbook','Cookbook'),
                      ('workflows','Typed workflows'), ('embedding','Embed in Rust'), ('limits','Runtime limits')],
    'Extend Fresco': [('catalog','Plugin catalog'), ('commit','Commit title workshop'),
                      ('plugin-api','Plugin API'), ('framework','Hooks and events'), ('panels','Native panels'),
                      ('config-script','Script configuration'), ('core','Core API'), ('graphics','Graphics')],
    'Quick links': [('agent.html','Fresco Lite'), ('handbook.html','Command handbook'), ('fresco-script.html#play','Playground'),
                    ('plugins.html','Plugin workshop'), ('wiki-recipes.html','Examples'), ('inspect.html','Plugin triage'),
                    ('museum.html','Debugging exhibits'), ('versions.html','Releases')],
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
sources['orbit'] = (S,'docs/ORBIT.md')
sources['cookbook'] = (S,'docs/COOKBOOK.md')
extra_docs = {
    'plugin-design': (F,'spec/PLUGIN_DESIGN.md','Plugin reference','Plugin architecture specification'),
    'script-compatibility': (S,'docs/AUDIT.md','Fresco Script','Compatibility and testing'),
    'script-changelog': (S,'CHANGELOG.md','Fresco Script','Language changelog'),
    'script-licensing': (S,'LICENSING.md','Fresco Script','Licensing'),
    'fresco-licensing': (F,'docs/LICENSING.md','Fresco','Fresco licensing'),
    'fresco-agent-guide': (F,'docs/FRESCO_SCRIPT_AI_AGENT_GUIDE.md','Fresco Script integration','Authoring scripts for agents'),
    'fresco-agent-efficiency': (F,'docs/AGENT_EFFICIENCY.md','Fresco','Context and input size'),
    'fresco-intents': (F,'docs/INTENT_SKETCHES.md','Fresco','Intent sketches'),
    'fresco-identity': (F,'docs/FRESCO_VISUAL_IDENTITY.md','Fresco','Visual identity'),
    'fresco-workshop': (F,'docs/PLUGIN_WORKSHOP.md','Fresco','Fresco plugin workshop'),
    'fresco-plugin-framework': (F,'docs/PLUGIN_FRAMEWORK.md','Fresco','Plugin framework in Fresco'),
    'plugin-history': (P,'CHANGELOG.md','Plugin reference','Plugin changelog'),
    'script-reference-complete': (S,'docs/REFERENCE.md','Fresco Script','Complete language reference'),
    'script-spec': (S,'docs/SPEC.md','Fresco Script','Language specification'),
    'script-versioning': (S,'docs/VERSIONING.md','Fresco Script','Versioning and compatibility'),
    'script-architecture': (S,'docs/ARCHITECTURE.md','Fresco Script','Runtime architecture'),
    'script-category-finite': (S,'docs/category/finite.md','Fresco Script · Categories','Finite category'),
    'script-category-markov': (S,'docs/category/markov.md','Fresco Script · Categories','Markov category'),
    'script-category-routes': (S,'docs/category/routes.md','Fresco Script · Categories','Route category'),
    'script-browser': (S,'browser/README.md','Fresco Script · Runtime','Browser runtime'),
    'script-engine': (S,'engine/README.md','Fresco Script · Runtime','Engine runtime'),
    'fresco-agent': (F,'docs/AGENT.md','Fresco','Agents'),
    'fresco-script-turns': (F,'docs/AGENT_FRESCO_SCRIPT_AI.md','Fresco Script integration','Run Fresco Script in a turn'),
    'fresco-architecture': (F,'docs/ARCHITECTURE.md','Fresco','Architecture'),
    'fresco-binary': (F,'docs/BINARY.md','Fresco','Binary distribution'),
    'fresco-bootstrap': (F,'docs/BOOTSTRAP.md','Fresco','Bootstrap'),
    'fresco-browser': (F,'docs/BROWSER.md','Fresco','Browser platform'),
    'fresco-bundle': (F,'docs/BUNDLE.md','Fresco','Bundles'),
    'fresco-capabilities': (F,'docs/CAPABILITIES.md','Fresco','Capabilities'),
    'fresco-computer': (F,'docs/COMPUTER.md','Fresco','Computer integration'),
    'fresco-cost': (F,'docs/COST_TRANSPARENCY.md','Fresco','Cost transparency'),
    'fresco-features': (F,'docs/FEATURES.md','Fresco','Features'),
    'fresco-director': (F,'docs/DIRECTOR_HIERARCHY.md','Fresco','Director hierarchy'),
    'fresco-script-guide': (F,'docs/FRESCO_SCRIPT.md','Fresco Script integration','Fresco Script integration'),
    'fresco-script-ai': (F,'docs/FRESCO_SCRIPT_AI.md','Fresco Script integration','AI workflows'),
    'fresco-getting-started': (F,'docs/GETTING_STARTED.md','Fresco','Getting started'),
    'fresco-knowledge': (F,'docs/KNOWLEDGE.md','Fresco','Knowledge'),
    'fresco-plugins-reference': (F,'docs/PLUGINS.md','Fresco','Plugin reference'),
    'fresco-programming-plugins': (F,'docs/PROGRAMMING_PLUGINS.md','Fresco','Programming plugins'),
    'fresco-ui-reference': (F,'docs/UI.md','Fresco','UI reference'),
    'fresco-testing': (F,'docs/TESTING.md','Fresco','Testing'),
    'fresco-telegram': (F,'docs/TELEGRAM.md','Fresco','Telegram integration'),
    'fresco-tensor': (F,'docs/TENSOR.md','Fresco','Tensor'),
    'fresco-formula': (F,'docs/formula.md','Fresco','Formula'),
    'fresco-docs-index': (F,'docs/README.md','Fresco','Documentation overview'),
    'fresco-memdex': (F,'docs/MEMDEX.md','Fresco','Memdex'),
    'fresco-narration': (F,'docs/NARRATION.md','Fresco','Narration'),
    'fresco-portfolio': (F,'docs/PORTFOLIO.md','Fresco','Portfolio reference'),
    'fresco-project': (F,'docs/PROJECT.md','Fresco','Project reference'),
    'fresco-storage': (F,'docs/STORAGE.md','Fresco','Storage reference'),
    'fresco-workflows': (F,'docs/WORKFLOW_RUNTIME.md','Fresco','Workflow runtime'),
    'fresco-windows': (F,'docs/WINDOWS.md','Fresco','Windows support'),
    'fresco-window-management': (F,'docs/WINDOW_MANAGEMENT.md','Fresco','Window management'),
    'fresco-handbook-start': (F,'docs/handbook/start.md','Fresco handbook','Handbook start'),
    'fresco-handbook-architecture': (F,'docs/handbook/architecture.md','Fresco handbook','Handbook architecture'),
    'fresco-handbook-evolution': (F,'docs/handbook/evolution.md','Fresco handbook','Handbook evolution'),
    'fresco-handbook-script-core': (F,'docs/handbook/script-core.md','Fresco handbook','Script core'),
    'fresco-handbook-workspace': (F,'docs/handbook/scripts-workspace.md','Fresco handbook','Scripts and workspace'),
    'fresco-studio': (F,'docs/studio/fresco.md','Fresco Studio','Studio overview'),
    'fresco-studio-script': (F,'docs/studio/fresco-script.md','Fresco Studio','Fresco Script in Studio'),
    'plugin-framework-reference': (P,'PLUGIN_FRAMEWORK.md','Plugin reference','Plugin framework'),
    'plugin-programming': (P,'PROGRAMMING_PLUGINS.md','Plugin reference','Programming plugins'),
    'plugin-ui-reference': (P,'UI.md','Plugin reference','Plugin UI'),
}
for key,(repo,path,group,title) in extra_docs.items():
    if (root.parent/repo/path).is_file():
        sources[key]=(repo,path)
        pages[key]=(group,title)
    else:
        raise FileNotFoundError(root.parent/repo/path)
library_sections = {
    'Fresco Script · Core reference': 'learn orbit cli values modules stdlib cookbook workflows embedding limits script-reference-complete script-spec script-versioning script-architecture script-compatibility script-changelog script-licensing',
    'Fresco Script · Categories and runtimes': 'script-category-finite script-category-markov script-category-routes script-browser script-engine',
    'Fresco · Product guides': 'fresco-getting-started workspace project portfolio settings runs storage updates fresco-agent fresco-architecture fresco-binary fresco-bootstrap fresco-browser fresco-bundle fresco-capabilities fresco-computer fresco-cost fresco-features fresco-director fresco-knowledge fresco-memdex fresco-narration fresco-plugins-reference fresco-programming-plugins fresco-ui-reference fresco-testing fresco-telegram fresco-tensor fresco-formula fresco-docs-index fresco-portfolio fresco-project fresco-storage fresco-workflows fresco-windows fresco-window-management config-script core graphics fresco-agent-efficiency fresco-intents fresco-identity fresco-workshop fresco-plugin-framework fresco-licensing',
    'Fresco Script · Product integration': 'fresco-script-guide fresco-script-ai fresco-script-turns fresco-agent-guide',
    'Fresco · Handbook and Studio': 'fresco-handbook-start fresco-handbook-architecture fresco-handbook-evolution fresco-handbook-script-core fresco-handbook-workspace fresco-studio fresco-studio-script',
    'Plugin reference': 'catalog plugin-design plugin-history plugin-api plugin-framework-reference plugin-programming plugin-ui-reference commit framework panels',
}
library_text = '# Documentation library\n\nThe wiki brings together the public product guides, complete language reference and specification, runtime notes, and plugin documentation. Search these pages from the rail, or choose a section below.\n\n'
for group,keys in library_sections.items():
    library_text += '## '+group+'\n\n'
    for key in keys.split():
        if key in pages:
            library_text += f'- [{pages[key][1]}]({url(key)})\n'
    library_text += '\n'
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
    elif key=='library':
        text=library_text
    elif key in slices:
        original=(S,'docs/REFERENCE.md')
        text='# '+title+'\n\n'+''.join('## '+chunks[n] for n in slices[key])
    elif key in sources:
        original=sources[key]
        text=read(*original)
        if key.startswith('example-'):
            folder=original[1].split('/')[0]
            manifest=next(folder+'/'+n for n in ('manifest.fres','plugin.fres') if folder+'/'+n in files)
            text+='\n\n## Plugin source\n\n[All files]('+github(P,folder,'tree')+') · [Open '+manifest+']('+github(P,manifest)+')\n\n```fres\n'+read(P,manifest).rstrip()+'\n```\n'
    else:
        text=re.sub(r'(?m)^\{\{source:([\w.-]+)\}\}$',expand,(root/'wiki-src'/(key+'.md')).read_text())
    # Render the actual published contracts, including backend identifiers.
    rendered=subprocess.check_output(['pandoc','-f','gfm','-t','html5','--no-highlight','--wrap=none'],input=text,text=True)
    doc=BeautifulSoup(rendered,'html.parser')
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
            here=' aria-current="page"' if current==key or url(current)==key or (key=='catalog' and current.startswith('example-')) else ''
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
                local=next((k for k in slices if docs[k][0].find(id=link.fragment)), 'script-reference-complete')
            if repo==F and target.startswith('fresco-script/'):
                local=reverse.get((S,target[len('fresco-script/'):]))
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
    origin=f'<a href="{github(*original)}">Source · main</a>' if original else '<a href="https://github.com/fmzbl-studio/fmzbl-studio.github.io/tree/main/wiki-src">Edit this guide</a>'
    output=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(fulltitle)} · FMZBL Lab wiki</title>
<meta name="description" content="{escape(fulltitle)} — FMZBL Lab wiki reference.">
<link rel="canonical" href="https://fmzbl.com/{url(key)}"><link rel="icon" href="assets/mark.svg">
<link rel="stylesheet" href="wiki.css"><link rel="stylesheet" href="commons.css"><script defer src="commons.js"></script><script defer src="inline.js"></script><script defer src="wiki.js"></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="topbar"><a class="brand" href="index.html"><img src="assets/mark.svg" alt="">FMZBL Lab</a>
<nav><a href="agent.html">Fresco Lite</a><a href="wiki.html" aria-current="page">Wiki</a><a href="wiki-recipes.html">Examples</a><a href="index.html#bench">Workbench</a></nav>
<button type="button" class="menu" aria-controls="sidebar" aria-expanded="false">Browse</button></header>
<div class="wiki"><aside class="sidebar" id="sidebar">
<div class="search"><label for="wiki-search">Search the wiki</label><div class="searchbox"><input id="wiki-search" type="search" placeholder="Search pages" aria-label="Search the wiki"><kbd>/</kbd></div><div class="results" aria-live="polite" aria-label="Search results" hidden></div></div>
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
