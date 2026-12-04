// Both workspace profiles use the same navigation drawer and link directory.
function setDrawer(open) {
  const app = document.querySelector('.app')
  if (!app) return
  const trigger = app.querySelector('[data-navigation]')
  const work = app.querySelector('.work')
  app.dataset.navigation = open ? 'open' : ''
  work.inert = open
  trigger.setAttribute('aria-expanded', String(open))
  if (open) app.querySelector('[data-close-navigation]').focus()
  else trigger.focus()
}
function openDrawer() {
  return document.querySelector('.app[data-navigation="open"]')
}
document.addEventListener(
  'click',
  (event) => {
    const target = event.target.closest('button,a')
    if (!target) return
    if (target.hasAttribute('data-navigation')) setDrawer(true)
    else if (
      openDrawer() &&
      target.matches('[data-close-navigation], .rail a, .rail [data-open]')
    )
      setDrawer(false)
  },
  true,
)
document.addEventListener('keydown', (event) => {
  const app = openDrawer()
  if (!app) return
  if (event.key === 'Escape') {
    event.preventDefault()
    setDrawer(false)
  } else if (event.key === 'Tab') {
    const items = [
      ...app.querySelectorAll('.rail a[href], .rail button:enabled'),
    ].filter((node) => node.getClientRects().length)
    const first = items[0],
      last = items.at(-1)
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
})

function filterLinks(directory) {
  const purpose = directory.querySelector(
    '[data-link-purpose][aria-pressed="true"]',
  ).dataset.linkPurpose
  const query = directory
    .querySelector('[data-link-search]')
    .value.trim()
    .toLowerCase()
  const status = directory.querySelector('[data-link-filter]').value
  let found = 0
  for (const row of directory.querySelectorAll('[data-link-state]')) {
    row.hidden =
      (purpose !== 'all' && row.dataset.purpose !== purpose) ||
      (status !== 'all' && row.dataset.linkState !== status) ||
      !row.textContent.toLowerCase().includes(query)
    if (!row.hidden) found++
    const checkbox = row.querySelector('[data-share-select]:checked')
    if (row.hidden && checkbox) {
      checkbox.checked = false
      checkbox.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }
  directory.querySelector('[data-no-link-match]').hidden = found > 0
}
document.addEventListener('input', (event) => {
  if (event.target.matches('[data-link-search], [data-link-filter]'))
    filterLinks(event.target.closest('[data-link-directory]'))
})
document.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-link-purpose]')
  if (!choice) return
  const directory = choice.closest('[data-link-directory]')
  for (const item of directory.querySelectorAll('[data-link-purpose]'))
    item.setAttribute('aria-pressed', String(item === choice))
  filterLinks(directory)
})

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-copy-path]')
  if (!button) return
  const output = button.closest('li').querySelector('[data-copy-feedback]')
  const link = new URL(button.dataset.copyPath, location.origin).href
  if (!navigator.clipboard?.writeText) {
    output.textContent = 'Use the recipient link above to copy its address.'
    return
  }
  navigator.clipboard
    .writeText(link)
    .then(() => {
      output.textContent = 'Link copied.'
    })
    .catch(() => {
      output.textContent = 'Use the recipient link above to copy its address.'
    })
})
