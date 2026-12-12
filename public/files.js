import { resumeRowShare } from './library-ui.js'
import {
  $,
  all,
  ask,
  json,
  size,
  clearChoice,
  closeDialogs,
  currentRef,
  initSelection,
  manager,
  navigate,
  notice,
  onWorkspaceReady,
  refKey,
  refUrl,
  refresh,
  rowEntry,
  select,
  selection,
  show,
  syncSelection,
} from './workspace.js'
import {
  activate,
  applyPrefs,
  changePrefs,
  clipboardAction,
  dropMove,
  initActions,
  loadPrefs,
  menu,
  openPreview,
  openSaved,
  prefs,
} from './actions.js'
import { initUploads, renderTransfers } from './uploads.js'

let anchorIndex = -1
let anchorSelection = new Set()
let prefOwner = ''
let stream
let activeTypeTimer
let typed = ''
function guard(work) {
  Promise.resolve(work).catch((e) =>
    notice(e.message || 'This action could not be completed.', true),
  )
}
async function shareFinishedUpload(job) {
  const uploadId = job.location.split('/').at(-1)
  const file = await json(
    '/api/transfers/uploads/' + encodeURIComponent(uploadId) + '/complete',
    'POST',
    { parts: [] },
  )
  const segments = [
    ...job.parent,
    ...job.relative.split('/').slice(0, -1),
    file.name,
  ]
  await activate('share', [
    { name: file.name, kind: 'file', ref: { mountId: job.mount, segments } },
  ])
}
function init() {
  anchorIndex = -1
  anchorSelection.clear()
  initSelection()
  guard(initUploads(notice, shareFinishedUpload))
  const owner = $('[data-account]')?.dataset.account || ''
  if (owner && owner !== prefOwner) {
    prefOwner = owner
    guard(loadPrefs())
  } else applyPrefs()
  // Account changes and public links use native navigation and a fresh module.
  stream?.close()
  if ($('#admin-transfers')) {
    stream = new EventSource('/_/events')
    stream.addEventListener('transfers', (e) => {
      const list = $('#admin-transfers')
      if (!list) return
      try {
        const rows = JSON.parse(e.data)
        $('[data-transfer-rate]', list).textContent =
          size(rows.reduce((total, t) => total + t.bytesPerSecond, 0)) + '/s'
        const body = $('tbody', list)
        const existing = new Map(
          [...body.rows].map((row) => [row.dataset.transferId, row]),
        )
        for (const t of rows) {
          let row = existing.get(t.id)
          if (!row) {
            row = body.insertRow()
            row.dataset.transferId = t.id
            for (let i = 0; i < 4; i++) row.insertCell()
            const cancel = document.createElement('button')
            cancel.type = 'button'
            cancel.textContent = 'Cancel transfer'
            cancel.dataset.cancelTransfer = t.id
            row.cells[3].append(cancel)
          }
          existing.delete(t.id)
          row.cells[0].textContent = t.kind
          row.cells[1].textContent =
            size(t.bytes) + (t.total == null ? '' : ' / ' + size(t.total))
          row.cells[2].textContent = size(t.bytesPerSecond) + '/s'
        }
        for (const row of existing.values()) row.remove()
        $('[data-transfer-empty]', list).hidden = rows.length > 0
        $('[data-transfer-table]', list).hidden = !rows.length
      } catch {
        notice('Transfer updates are unavailable.', true)
      }
    })
  }
}
function setSelectionAnchor(index) {
  anchorIndex = index
  anchorSelection = new Set(selection().map((entry) => refKey(entry.ref)))
}
function rangeCheck(row, checked, shift) {
  const rows = all('.file-row')
  const end = rows.indexOf(row)
  if (shift && anchorIndex >= 0) {
    const first = Math.min(anchorIndex, end)
    const last = Math.max(anchorIndex, end)
    rows.forEach((element, index) => {
      const entry = rowEntry(element)
      const inRange = first <= index && index <= last
      select(entry, inRange ? checked : anchorSelection.has(refKey(entry.ref)))
    })
  } else {
    select(rowEntry(row), checked)
    setSelectionAnchor(end)
  }
  syncSelection()
}
function internal(a) {
  if (
    !a ||
    a.origin !== location.origin ||
    a.target ||
    a.hasAttribute('download') ||
    a.hasAttribute('data-rmx-document') ||
    !$('.app')
  )
    return false
  return (
    /^\/_\/(files|shares|trash|admin|account)\/?$/.test(a.pathname) &&
    (!a.hash || /^#(entry|share)-/.test(a.hash))
  )
}
// Only expanded directories request an authorized listing. Add at most one
// page of buttons at a time, even if the host folder contains thousands.
async function toggleFolders(button) {
  const list = button.parentElement.nextElementSibling
  const expanded = button.getAttribute('aria-expanded') !== 'true'
  button.setAttribute('aria-expanded', String(expanded))
  list.hidden = !expanded
  if (!expanded || list.dataset.loaded) return
  list.dataset.loaded = 'loading'
  list.setAttribute('aria-busy', 'true')
  try {
    const ref = JSON.parse(button.dataset.folders)
    const entries = (await json(refUrl('/_/api/v1/entries', ref)))
      .filter((entry) => entry.kind === 'directory')
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      )
    if (!list.isConnected) return
    const message = (text) => {
      const li = document.createElement('li')
      li.className = 'folder-note'
      li.textContent = text
      list.append(li)
      return li
    }
    let offset = 0
    function appendPage() {
      for (const entry of entries.slice(offset, offset + 50)) {
        const li = document.createElement('li')
        const row = document.createElement('div')
        row.className = 'folder-node'
        const a = document.createElement('a')
        a.href = refUrl('/_/files', entry.ref)
        a.textContent = entry.name
        a.title = entry.name
        const more = button.cloneNode(true)
        more.dataset.folders = JSON.stringify(entry.ref)
        more.setAttribute('aria-label', 'Folders in ' + entry.name)
        more.setAttribute('aria-expanded', 'false')
        const children = document.createElement('ul')
        children.className = 'folder-children'
        children.hidden = true
        children.id = 'folders-' + crypto.randomUUID()
        more.setAttribute('aria-controls', children.id)
        row.append(a, more)
        li.append(row, children)
        list.append(li)
      }
      offset += 50
      if (offset < entries.length) {
        const li = message('')
        const more = document.createElement('button')
        more.type = 'button'
        more.textContent = 'More folders'
        more.onclick = () => {
          li.remove()
          appendPage()
        }
        li.append(more)
      }
    }
    if (entries.length) appendPage()
    else message('No subfolders')
    list.dataset.loaded = 'ready'
  } catch (error) {
    delete list.dataset.loaded
    button.setAttribute('aria-expanded', 'false')
    list.hidden = true
    throw error
  } finally {
    list.removeAttribute('aria-busy')
  }
}

onWorkspaceReady(init)
initActions()
init()
document.addEventListener('click', (e) => {
  const target = e.target
  if (!(target instanceof Element)) return
  const b = target.closest('button')
  if (b?.hasAttribute('data-folders')) {
    guard(toggleFolders(b))
    return
  }
  if (b?.dataset.cancelTransfer) {
    guard(
      ask('Cancel this active transfer?').then(async (confirmed) => {
        if (!confirmed) return
        await json('/_/api/v1/admin', 'POST', {
          action: 'cancelTransfer',
          id: b.dataset.cancelTransfer,
        })
        notice('Transfer canceled.')
      }),
    )
    return
  }
  if (b?.hasAttribute('data-close')) {
    b.closest('dialog')?.close()
    return
  }
  if (b?.dataset.open) {
    const name = b.dataset.open
    if (['favorites', 'recent'].includes(name)) guard(openSaved(name))
    else {
      show(name)
      if (name === 'transfers') renderTransfers()
    }
    return
  }
  if (b?.dataset.view) {
    guard(changePrefs({ view: b.dataset.view }))
    return
  }
  if (b?.dataset.sort) {
    const key = b.dataset.sort
    guard(changeSort(prefs().sort === key ? key + '-desc' : key))
    return
  }
  if (b?.hasAttribute('data-refresh')) {
    guard(refresh())
    return
  }
  if (b?.hasAttribute('data-clear-selection')) {
    clearChoice()
    setSelectionAnchor(-1)
    return
  }
  const row = target.closest('.file-row')
  if (
    target.closest('[data-share-entry]') &&
    row &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    !e.altKey
  ) {
    e.preventDefault()
    guard(activate('share', [rowEntry(row)]))
    return
  }
  if (b?.hasAttribute('data-request-folder')) {
    guard(activate('request', []))
    return
  }
  if (b?.hasAttribute('data-row-menu') && row) {
    menu(rowEntry(row))
    return
  }
  if (target.id === 'select-all') {
    for (const el of all('.file-row')) select(rowEntry(el), target.checked)
    setSelectionAnchor(-1)
    syncSelection()
    return
  }
  if (target.matches('[data-select]') && row) {
    rangeCheck(row, target.checked, e.shiftKey)
    return
  }
  if (
    !e.defaultPrevented &&
    e.button === 0 &&
    row &&
    !b &&
    !target.closest('label, .entry-links') &&
    (e.ctrlKey || e.metaKey || e.shiftKey)
  ) {
    e.preventDefault()
    rangeCheck(row, row.dataset.selected !== 'true', e.shiftKey)
    return
  }
  const a = target.closest('a')
  if (
    a &&
    e.button === 0 &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    !e.altKey
  ) {
    if (a.hasAttribute('data-preview') && row) {
      e.preventDefault()
      guard(openPreview(rowEntry(row)))
      return
    }
    if (internal(a)) {
      e.preventDefault()
      guard(navigate(a.href))
      return
    }
  }
})
document.addEventListener('contextmenu', (e) => {
  const row = e.target.closest('.file-row')
  if (row) {
    e.preventDefault()
    menu(rowEntry(row))
  }
})
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-sort-picker]')) guard(changeSort(e.target.value))
  if (e.target.matches('[data-theme-picker]'))
    guard(changePrefs({ theme: e.target.value }))
})
document.addEventListener('submit', (e) => {
  const form = e.target
  if (form.matches('.search-form')) {
    e.preventDefault()
    const url = new URL(form.action)
    url.search = new URLSearchParams(new FormData(form))
    guard(navigate(url))
    return
  }
  if (form.getAttribute('action') === '/logout') clearChoice()
})
window.addEventListener('popstate', () => {
  if ($('.app')) guard(navigate(location.href, { pop: true }))
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.target.closest('.rail')) return
  if (
    e.target.closest('input,textarea,select,dialog,[contenteditable=true]') ||
    !manager() ||
    $('#workspace').inert
  )
    return
  const modifier = e.ctrlKey || e.metaKey,
    key = e.key.toLowerCase()
  if (modifier && ['a', 'c', 'x', 'v'].includes(key)) {
    e.preventDefault()
    if (key === 'a') {
      for (const row of all('.file-row')) select(rowEntry(row), true)
      setSelectionAnchor(-1)
      syncSelection()
    } else clipboardAction({ c: 'copy', x: 'move', v: 'paste' }[key])
    return
  }
  if (e.key === '/') {
    e.preventDefault()
    $('.search-input input')?.focus()
    return
  }
  const row = e.target.closest('.file-row')
  if (row && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault()
    const next =
      e.key === 'ArrowDown'
        ? row.nextElementSibling
        : row.previousElementSibling
    if (next?.matches('.file-row')) {
      const rows = all('.file-row')
      if (e.shiftKey) {
        if (anchorIndex < 0) setSelectionAnchor(rows.indexOf(row))
        rangeCheck(next, true, true)
      } else {
        setSelectionAnchor(rows.indexOf(next))
      }
      $('.entry-name', next).focus()
    }
    return
  }
  if (row && (e.key === 'F2' || e.key === 'Delete')) {
    e.preventDefault()
    guard(activate(e.key === 'F2' ? 'rename' : 'trash', [rowEntry(row)]))
    return
  }
  if (!modifier && !e.altKey && e.key.length === 1 && /\S/.test(e.key)) {
    typed += key
    clearTimeout(activeTypeTimer)
    activeTypeTimer = setTimeout(() => {
      typed = ''
    }, 800)
    const match = all('.file-row').find((r) =>
      rowEntry(r).name.toLocaleLowerCase().startsWith(typed),
    )
    if (match) $('.entry-name', match)?.focus()
  }
})
document.addEventListener('dragstart', (e) => {
  const row = e.target.closest('.file-row')
  if (!row) return
  const item = rowEntry(row),
    chosen = selection()
  const group = chosen.some((it) => refKey(it.ref) === refKey(item.ref))
    ? chosen
    : [item]
  e.dataTransfer.setData(
    'application/x-fileserver-entries',
    JSON.stringify(group),
  )
  e.dataTransfer.effectAllowed = 'move'
})
document.addEventListener('dragover', (e) => {
  const row = e.target.closest('.file-row')
  if (
    row &&
    rowEntry(row).kind === 'directory' &&
    [...e.dataTransfer.types].includes('application/x-fileserver-entries')
  ) {
    e.preventDefault()
    row.dataset.moveTarget = 'true'
    e.dataTransfer.dropEffect = 'move'
  }
})
document.addEventListener('dragleave', (event) => {
  const row = event.target.closest('[data-move-target]')
  if (row && !row.contains(event.relatedTarget)) delete row.dataset.moveTarget
})
document.addEventListener('dragend', () => {
  for (const row of all('[data-move-target]')) delete row.dataset.moveTarget
})
document.addEventListener('drop', (e) => {
  const row = e.target.closest('.file-row'),
    data = e.dataTransfer.getData('application/x-fileserver-entries')
  if (row && data && rowEntry(row).kind === 'directory') {
    e.preventDefault()
    delete row.dataset.moveTarget
    try {
      dropMove(data, rowEntry(row).ref)
    } catch {
      notice('Could not read the dragged selection.', true)
    }
  }
})
async function changeSort(sort) {
  const current = manager()
  await changePrefs({ sort })
  if (current && current === manager() && prefs().sort === sort)
    await refreshListing(
      current,
      'Sort order saved. Refresh the folder to update the list.',
    )
}

// Replace only the listing so the surrounding controls and open dialogs stay in place.
let listingRevision = 0
async function refreshListing(current, errorMessage) {
  const revision = ++listingRevision
  const response = await fetch(location.href, {
    cache: 'no-store',
    headers: { Accept: 'text/html' },
  })
  if (!response.ok) throw new Error(errorMessage)
  const doc = new DOMParser().parseFromString(
    await response.text(),
    'text/html',
  )
  if (revision !== listingRevision || current !== manager()) return
  const next = doc.querySelector('#file-manager')
  const table = current.querySelector('.file-table')
  const replacement = next?.querySelector('.file-table')
  if (
    !table ||
    !replacement ||
    next.closest('[data-account]').dataset.account !==
      current.closest('[data-account]').dataset.account
  )
    return
  // Keep open link disclosures and an in-progress inline rename on existing rows.
  const oldRows = new Map(all('.file-row', table).map((row) => [row.id, row]))
  const focus = document.activeElement
  const sortField = focus.dataset.sort
  for (const row of all('.file-row', replacement)) {
    const old = oldRows.get(row.id)
    if (old && old.dataset.entry === row.dataset.entry) row.replaceWith(old)
  }
  const paging = current.querySelector('.paging')
  paging?.remove()
  table.replaceWith(replacement)
  const nextPaging = next.querySelector('.paging')
  if (nextPaging) replacement.after(nextPaging)
  current
    .querySelector('.library-title')
    .replaceWith(next.querySelector('.library-title'))
  applyPrefs()
  syncSelection()
  if (sortField)
    replacement
      .querySelector('[data-sort="' + CSS.escape(sortField) + '"]')
      ?.focus({ preventScroll: true })
  else if (
    focus !== document.body &&
    focus.isConnected &&
    document.activeElement !== focus
  )
    focus.focus({ preventScroll: true })
}
document.addEventListener(
  'close',
  (event) => {
    if (event.target.id === 'transfers') renderTransfers()
  },
  true,
)
window.addEventListener('transfer-complete', (event) => {
  const ref = currentRef()
  const folder = event.detail
  if (
    ref &&
    ref.mountId === folder.mount &&
    JSON.stringify(ref.segments) === JSON.stringify(folder.parent)
  )
    guard(
      refreshListing(
        manager(),
        'Upload completed. Refresh the folder to see its contents.',
      ),
    )
})

resumeRowShare()
