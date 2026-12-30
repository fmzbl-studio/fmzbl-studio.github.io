(() => {
  const one = selector => document.querySelector(selector)
  const menu = one('.menu')
  const sidebar = one('.sidebar')
  const input = one('.search input')
  const results = one('.results')
  const nav = one('.sidebar nav')
  const mobile = matchMedia('(max-width:850px)')
  function browse(open) {
    document.body.classList.toggle('nav-open', open)
    menu.setAttribute('aria-expanded', String(open))
    menu.textContent = open ? 'Close' : 'Browse'
    if (open) input.focus()
  }
  menu.onclick = () => browse(!document.body.classList.contains('nav-open'))
  mobile.addEventListener('change', () => browse(false))
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.target.matches("input,textarea,select") && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      if (mobile.matches) browse(true)
      input.focus()
      input.select()
    }
    if (event.key === 'Escape') {
      input.value = ''
      search()
      if (mobile.matches) {
        browse(false)
        menu.focus()
      } else input.blur()
    }
  })

  let data, request
  async function search() {
    const text = input.value.toLowerCase().trim()
    results.replaceChildren()
    nav.hidden = !!text
    results.hidden = !text
    if (!text) return
    sidebar.scrollTop = 0
    if (!data) {
      results.textContent = 'Searching…'
      try {
        request ||= fetch('wiki-index.json').then(r => r.json())
        data = await request
      } catch {
        request = null
        results.textContent = 'Search unavailable. Clear the field to browse.'
        return
      }
    }
    if (input.value.toLowerCase().trim() !== text) return
    const words = text.split(/\s+/)
    const matches = []
    for (const [url,title,group,body] of data) {
      const heading = title.toLowerCase()
      const content = [heading,group,body].join(' ').toLowerCase()
      if (!words.every(word => content.includes(word))) continue
      const score = (heading === text ? 100 : heading.includes(text) ? 30 : 0) +
        words.filter(w => heading.includes(w)).length * 8 + (content.includes(text) ? 3 : 0)
      matches.push({url,title,group,score,body})
    }
    results.replaceChildren()
    if (!matches.length) results.textContent = 'No matching pages. Try a shorter term.'
    for (const match of matches.sort((a,b) => b.score-a.score).slice(0,18)) {
      const a = document.createElement('a')
      a.href = match.url
      a.className = 'search-result'
      a.setAttribute('aria-label', `${match.title}, ${match.group}`)
      a.textContent = match.title
      const group = document.createElement('small')
      group.textContent = match.group
      const excerpt = document.createElement('span')
      excerpt.className = 'search-excerpt'
      const body = match.body.replace(/\s+/g, ' ').trim()
      const terms = text.split(/\s+/)
      const at = Math.max(0, Math.min(...terms.map(word => {
        const pos = body.toLowerCase().indexOf(word)
        return pos < 0 ? body.length : pos
      })) - 34)
      excerpt.textContent = `${at ? '…' : ''}${body.slice(at, at + 128)}${body.length > at + 128 ? '…' : ''}`
      a.append(group, excerpt)
      results.append(a)
    }
  }
  input.addEventListener('input', search)
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') results.querySelector('a')?.click()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      results.querySelector('a')?.focus()
    }
  })
  results.addEventListener('keydown', e => {
    if (!['ArrowUp','ArrowDown'].includes(e.key)) return
    e.preventDefault()
    if (e.key === 'ArrowUp') (e.target.previousElementSibling || input).focus()
    else e.target.nextElementSibling?.focus()
  })

  for (const button of document.querySelectorAll('.bar button:not(.edit-live)')) {
    button.onclick = async () => {
      const sample = button.closest('.sample')
      const code = sample.querySelector('code')
      const editor = sample.querySelector('.repl:not([hidden]) textarea')
      try {
        await navigator.clipboard.writeText(editor ? editor.value : code.textContent)
        button.textContent = 'Copied'
      } catch {
        if (editor) { editor.select(); return }
        const range = document.createRange()
        range.selectNodeContents(code)
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        button.textContent = 'Selected'
      }
      setTimeout(() => button.textContent = 'Copy', 1600)
    }
  }
  const links = [...document.querySelectorAll('.toc a')]
  const headings = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1))))
  function highlight() {
    let current = 0
    headings.forEach((h,i) => { if (h && h.getBoundingClientRect().top < 150) current = i })
    links.forEach((link,i) => i === current ? link.setAttribute('aria-current','location') : link.removeAttribute('aria-current'))
  }
  highlight()
  addEventListener('scroll',highlight,{passive:true})
  const current = nav.querySelector('[aria-current]')
  if (current) sidebar.scrollTop = Math.max(0,current.offsetTop - 235)
})()
