for (const sample of document.querySelectorAll('.sample')) {
  if (!navigator.clipboard) break
  const button = document.createElement('button')
  button.textContent = 'Copy'
  button.setAttribute('aria-live', 'polite')
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(sample.querySelector('code').textContent)
      button.textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(sample.querySelector('code'))
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      button.textContent = 'Selected'
    }
    setTimeout(() => { button.textContent = 'Copy' }, 1800)
  }
  sample.querySelector('.bar').append(button)
}
const links = [...document.querySelectorAll('aside a')]
const picker = document.createElement('select')
picker.setAttribute('aria-label', 'Jump to chapter')
for (const link of links) picker.add(new Option(link.textContent.trim(), link.hash))
const holder = document.createElement('div')
holder.className = 'chapter-picker'
holder.append(picker)
document.querySelector('aside').before(holder)
picker.onchange = () => { window.open(location.pathname + location.search + picker.value, '_blank', 'noopener') }
function markChapter() {
  const current = links.filter(link => document.querySelector(link.hash).getBoundingClientRect().top <= 80).pop() || links[0]
  if (picker.value !== current.hash) picker.value = current.hash
  for (const link of links) {
    if (link === current) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }
}
markChapter()
addEventListener('scroll', markChapter, {passive:true})

const lab = document.querySelector('#lab')
if (lab) {
  const advance = (row, matrix) => row.map((_, column) =>
    row.reduce((sum, value, i) => sum + value * matrix[i][column], 0))
  function forecast() {
    let hours = Number(lab.elements.hours.value)
    const recovery = Number(lab.elements.recovery.value) / 100
    let matrix = [[.97, .03, 0], [.2, .7, .1], [recovery, 0, 1 - recovery]]
    let row = [1, 0, 0]
    document.querySelector('#rate').value = lab.elements.recovery.value + '%'
    document.querySelector('#matrix').textContent =
      'Final row (' + recovery.toFixed(2) + ' 0.00 ' + (1 - recovery).toFixed(2) + ')'
    while (hours > 0) {
      if (hours % 2) row = advance(row, matrix)
      hours = Math.floor(hours / 2)
      if (hours) matrix = matrix.map(r => advance(r, matrix))
    }
    const labels = ['Healthy', 'Degraded', 'Offline']
    const bars = lab.querySelectorAll('.meter i')
    document.querySelector('#distribution').replaceChildren(...row.map((value, i) => {
      bars[i].style.width = (100 * value) + '%'
      const label = document.createElement('span')
      label.textContent = labels[i] + ' ' + (100 * value).toFixed(2) + '%'
      return label
    }))
  }
  lab.hidden = false
  lab.addEventListener('input', forecast)
  lab.addEventListener('reset', () => requestAnimationFrame(forecast))
  forecast()
}

const trial = document.querySelector('#trial')
if (trial) {
  const title = trial.querySelector('input')
  const result = trial.querySelector('output')
  function checkTitle() {
    const text = title.value
    const length = [...text].length
    let message = 'OK'
    if (!length) message = 'Write a title'
    else if (text.includes('\t')) message = 'Use one line without tabs'
    else if (text.startsWith(' ') || text.endsWith(' ')) message = 'Remove spaces at the edges'
    else if (length > 20) message = 'Over limit by ' + (length - 20)
    else if (!text.startsWith('APP-')) message = 'Start with APP-'
    else if (text === 'APP-') message = 'Add a summary after the prefix'
    result.value = message + ' · ' + length + '/20'
  }
  title.oninput = checkTitle
  trial.querySelector('button').onclick = () => {
    title.value = title.defaultValue
    checkTitle()
    title.focus()
  }
  trial.hidden = false
  checkTitle()
}
