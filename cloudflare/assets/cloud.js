import { resumeRowShare } from './library-ui.js'
import { uploadFile } from './transfer-client.js'

const id = (name) => document.getElementById(name)
const { cloudPage: page, alias = '' } =
  document.querySelector('[data-cloud-page]').dataset
const linkEndpoint = '/api/links/' + encodeURIComponent(alias)
const activeUploads = new Set()
let editing = null
let editorGeneration = 0
let confirmation = null
let filePages = 1
let libraryVersion = 0

function message(error) {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.'
}

function feedback(error) {
  id('feedback').textContent = message(error)
  id('feedback').hidden = false
}

function clearFeedback() {
  id('feedback').hidden = true
  id('feedback').textContent = ''
}

async function api(path, method = 'GET', values, signal) {
  const options = {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  }
  if (values !== undefined) {
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(values)
  }
  const result = await fetch(path, options)
  if (result.status === 204) return null
  let data
  try {
    data = await result.json()
  } catch {
    throw new Error(
      'Could not read the server response (HTTP ' +
        result.status +
        '). Please try again.',
    )
  }
  if (!result.ok)
    throw Object.assign(
      new Error(data.error || 'The request failed. Please try again.'),
      { status: result.status },
    )
  return data
}

function button(label, action) {
  const node = document.createElement('button')
  node.type = 'button'
  node.className = 'button'
  node.textContent = label
  node.addEventListener('click', action)
  return node
}

function size(bytes) {
  if (bytes < 1000) return bytes + (bytes === 1 ? ' byte' : ' bytes')
  const scale = Math.min(4, Math.floor(Math.log10(bytes) / 3))
  const value = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 1,
  }).format(bytes / 1000 ** scale)
  return value + ' ' + ['bytes', 'KB', 'MB', 'GB', 'TB'][scale]
}

function expiry(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const expired = date.getTime() <= Date.now()
  return (
    (expired ? 'Expired ' : 'Expires ') +
    date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  )
}

function linkPath(link) {
  if (link.href) return link.href
  return (
    (link.kind === 'request' ? '/r/' : '/s/') + encodeURIComponent(link.alias)
  )
}

function withButton(node, action, fail = feedback) {
  if (node.disabled) return
  node.disabled = true
  node.setAttribute('aria-busy', 'true')
  void Promise.resolve()
    .then(action)
    .finally(() => {
      node.disabled = false
      node.removeAttribute('aria-busy')
    })
    .catch((error) => fail(error))
}

function wireWorkspace() {
  document
    .querySelector('[data-open="transfers"]')
    ?.addEventListener('click', () => {
      const dialog = id('transfers')
      const list = dialog.querySelector('[data-transfer-list]')
      const uploads = id('uploads')
      if (uploads?.childElementCount) {
        const position = document.createComment('inline uploads')
        uploads.replaceWith(position)
        list.replaceChildren(uploads)
        dialog.addEventListener(
          'close',
          () => {
            position.replaceWith(uploads)
          },
          { once: true },
        )
      } else {
        const empty = document.createElement('p')
        empty.className = 'quiet'
        empty.textContent = 'No transfers in this session.'
        list.replaceChildren(empty)
      }
      dialog.showModal()
    })
  document
    .querySelector('#transfers [data-close]')
    ?.addEventListener('click', () => id('transfers').close())
  const logout = id('logout')
  logout?.addEventListener('click', () =>
    withButton(logout, async () => {
      await api('/api/auth/logout', 'POST', {})
      location.assign('/login')
    }),
  )
}

function showEditor(file) {
  editorGeneration++
  editing = file
  id('link-form').reset()
  id('link-form').querySelector('details').open = false
  id('editor-title').textContent = file ? 'Share file' : 'Request files'
  id('editor-context').textContent = file
    ? file.name
    : 'Anyone you send this link to can verify their email and upload files to you.'
  id('access-field').hidden = !file
  id('password-field').hidden = true
  id('share-password').required = false
  id('create-link').textContent = file
    ? 'Create share link'
    : 'Create upload request'
  id('link-form').hidden = false
  id('link-result').hidden = true
  id('editor-error').hidden = true
  id('editor').setAttribute('aria-labelledby', 'editor-title')
  const opener = document.activeElement
  const editor = id('editor')
  editor.addEventListener(
    'close',
    () => {
      if (
        file &&
        !opener.isConnected &&
        document.activeElement === document.body
      )
        id('file-' + file.id)
          ?.querySelector('[data-share-entry]')
          ?.focus({ preventScroll: true })
    },
    { once: true },
  )
  editor.showModal()
}

function showConfirm(title, details, label, handler) {
  confirmation = handler
  id('confirm-title').textContent = title
  id('confirm-help').textContent = details
  id('confirm-action').textContent = label
  id('confirm-error').hidden = true
  id('confirm').showModal()
  id('confirm').querySelector('[value=cancel]').focus()
}

async function readLibrary(cursor) {
  const query = new URLSearchParams({ view: page })
  if (cursor) query.set('cursor', cursor)
  else {
    const focus = new URL(location.href).searchParams.get('focus')
    if (focus) query.set('focus', focus)
  }
  const response = await fetch('/_/library?' + query, { cache: 'no-store' })
  if (!response.ok) {
    const { error } = await response.json()
    throw new Error(error || 'Unable to open your library. Try again.')
  }
  const html = await response.text()
  return new DOMParser().parseFromString(html, 'text/html')
}

async function refreshLibrary() {
  const version = ++libraryVersion
  const snapshot = await readLibrary()
  const files = snapshot.getElementById('files')
  if (files) {
    for (
      let number = 1;
      files.dataset.nextCursor && number < filePages;
      number++
    ) {
      if (version !== libraryVersion) return
      const more = await readLibrary(files.dataset.nextCursor)
      appendFiles(files, more.getElementById('files'))
    }
  }
  if (version !== libraryVersion) return
  if (files) {
    id('file-contents').replaceWith(snapshot.getElementById('file-contents'))
    id('more-files').hidden = !files.dataset.nextCursor
  }
  if (page === 'shares') {
    const links = snapshot.getElementById('links')
    if (links && id('links')) {
      id('links').replaceWith(links)
      id('shared-links')
        .querySelector('[data-link-search]')
        .dispatchEvent(new Event('input', { bubbles: true }))
    } else
      id('shared-links').replaceWith(snapshot.getElementById('shared-links'))
  }
}

function appendFiles(files, more) {
  files.append(...more.children)
  files.dataset.nextCursor = more.dataset.nextCursor ?? ''
}

async function loadMoreFiles() {
  const files = id('files')
  const cursor = files.dataset.nextCursor
  if (!cursor) return
  const version = libraryVersion
  const more = await readLibrary(cursor)
  if (version !== libraryVersion) return
  const additions = more.getElementById('files')
  const firstAdded = additions.firstElementChild
  appendFiles(files, additions)
  filePages++
  id('more-files').hidden = !files.dataset.nextCursor
  if (
    document.activeElement === id('more-files') ||
    document.activeElement === document.body
  )
    firstAdded?.querySelector('.entry-name')?.focus()
}

function handleLibraryClick(event) {
  const control = event.target.closest('button, [data-share-entry]')
  if (!control) return
  const file = control.closest('[data-file]')?.dataset
  const link = control.closest('[data-link]')?.dataset
  if (file && control.hasAttribute('data-share-entry')) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    showEditor({ id: file.file, name: file.name })
  } else if (file && control.hasAttribute('data-file-actions')) {
    const panel = id('cloud-file-actions')
    panel.dataset.file = file.file
    panel.dataset.name = file.name
    panel.querySelector('[data-cloud-action-name]').textContent = file.name
    panel.querySelector('[data-action-download]').href =
      '/api/transfers/files/' + encodeURIComponent(file.file) + '/download'
    panel.showModal()
  } else if (control.hasAttribute('data-close-file-actions')) {
    id('cloud-file-actions').close()
  } else if (file && control.hasAttribute('data-file-delete')) {
    const { file: fileId, name } = file
    showConfirm(
      'Delete file?',
      'Deleting ' + name + ' also stops new downloads through its links.',
      'Delete file',
      async () => {
        await api(
          '/api/transfers/files/' + encodeURIComponent(fileId),
          'DELETE',
        )
        if (id('cloud-file-actions').dataset.file === fileId)
          id('cloud-file-actions').close()
        id('notice').textContent = name + ' was deleted.'
      },
    )
  } else if (link && control.hasAttribute('data-link-copy')) {
    copyLink(new URL(link.path, location.origin).href, id('notice')).catch(
      (e) => (id('notice').textContent = e.message),
    )
  } else if (link && control.hasAttribute('data-link-withdraw')) {
    showConfirm(
      'Stop sharing this link?',
      'People who open ' +
        link.path +
        ' will no longer be able to start a transfer.',
      'Stop sharing',
      async () => {
        await api('/api/shares/' + encodeURIComponent(link.link), 'DELETE')
        if (control.closest('#item-links')?.open) id('item-links').close()
        id('notice').textContent = 'Sharing stopped.'
      },
    )
  }
}

async function copyLink(url, status) {
  try {
    await navigator.clipboard.writeText(url)
    status.textContent = 'Link copied.'
  } catch {
    if (id('editor')?.open) {
      id('created-url').select()
      status.textContent = 'Copy the selected link.'
    } else {
      id('notice').textContent = 'Copy this link: ' + url
    }
  }
}

function wireEditor() {
  id('cloud-library').addEventListener('click', handleLibraryClick)
  id('item-links')
    .querySelector('[data-close]')
    .addEventListener('click', () => id('item-links').close())
  id('more-files')?.addEventListener('click', () => {
    withButton(id('more-files'), loadMoreFiles)
  })
  id('new-request').addEventListener('click', () => showEditor(null))
  id('access').addEventListener('change', () => {
    const protectedLink = id('access').value === 'password'
    id('password-field').hidden = !protectedLink
    id('share-password').required = protectedLink
  })
  for (const close of document.querySelectorAll('[data-cloud-close]'))
    close.addEventListener('click', () => id('editor').close())
  id('copy-created').addEventListener('click', () =>
    copyLink(id('created-url').value, id('copy-status')),
  )
  id('link-form').addEventListener('submit', (event) => {
    event.preventDefault()
    const generation = editorGeneration
    const isCurrent = () => generation === editorGeneration && id('editor').open
    id('editor-error').hidden = true
    withButton(
      id('create-link'),
      async () => {
        const access = editing ? id('access').value : 'verified'
        const values = { kind: editing ? 'file' : 'request', access }
        if (editing) values.fileId = editing.id
        if (access === 'password') values.password = id('share-password').value
        if (id('alias').value.trim()) values.alias = id('alias').value.trim()
        if (id('expiration').value)
          values.expiresAt =
            Date.now() + Number(id('expiration').value) * 3600000
        const link = await api('/api/shares', 'POST', values)
        if (!isCurrent()) {
          id('notice').textContent =
            'Link created. You can find it in Shared links.'
          await refreshLibrary().catch(feedback)
          return
        }
        const url = new URL(linkPath(link), location.origin).href
        id('created-url').value = url
        id('open-created').href = url
        id('ready-access').textContent = !editing
          ? 'People who verify their email can send files using this link.'
          : access === 'public'
            ? 'Anyone with this link can download the file.'
            : access === 'password'
              ? 'People with the link and password can download the file.'
              : 'People who verify their email can download the file.'
        id('copy-status').textContent = ''
        id('share-password').value = ''
        id('link-form').hidden = true
        id('link-result').hidden = false
        id('editor').setAttribute('aria-labelledby', 'ready-title')
        id('copy-created').focus()
        await refreshLibrary().catch(feedback)
      },
      (error) => {
        if (!isCurrent()) {
          feedback(error)
          return
        }
        id('editor-error').textContent = message(error)
        id('editor-error').hidden = false
      },
    )
  })
  id('confirm-action').addEventListener('click', () => {
    const action = confirmation
    if (!action) return
    withButton(
      id('confirm-action'),
      async () => {
        await action()
        if (action === confirmation) id('confirm').close()
        await refreshLibrary().catch(feedback)
      },
      (error) => {
        if (!id('confirm').open || confirmation !== action) {
          feedback(error)
          return
        }
        id('confirm-error').textContent = message(error)
        id('confirm-error').hidden = false
      },
    )
  })
}

function wirePicker() {
  const drop = id('drop')
  const picker = id('picker')
  const pending = []
  let busy = false
  function schedule(file) {
    const item = document.createElement('li')
    item.className = 'transfer-item'
    const copy = document.createElement('div')
    const title = document.createElement('strong')
    title.textContent = file.name
    const state = document.createElement('p')
    state.className = 'meta'
    state.setAttribute('role', 'status')
    state.textContent = 'Waiting to upload · ' + size(file.size)
    const progress = document.createElement('progress')
    progress.max = file.size || 1
    progress.value = 0
    progress.setAttribute('aria-label', 'Upload progress for ' + file.name)
    const controller = new AbortController()
    const control = button('Cancel', () => {
      controller.abort()
      state.textContent = 'Cancelled.'
      control.remove()
      progress.remove()
    })
    copy.append(title, progress, state)
    item.append(copy, control)
    id('uploads').append(item)
    pending.push(async () => {
      if (controller.signal.aborted) return
      activeUploads.add(controller)
      try {
        state.textContent = 'Uploading · ' + size(file.size)
        const saved = await uploadFile(file, {
          ...(page === 'request' && { requestId: alias }),
          signal: controller.signal,
          onProgress(sent) {
            progress.value = sent
          },
        })
        progress.value = progress.max
        state.textContent = 'Uploaded · ' + size(file.size)
        control.remove()
        if (page === 'home') {
          item.append(button('Share this file', () => showEditor(saved)))
          await refreshLibrary().catch(feedback)
        } else {
          state.textContent = 'Sent · ' + size(file.size)
        }
      } catch (error) {
        if (controller.signal.aborted) return
        state.textContent = message(error)
        progress.remove()
        control.replaceWith(
          button('Retry upload', () => {
            item.remove()
            enqueue([file])
          }),
        )
      } finally {
        activeUploads.delete(controller)
      }
    })
  }
  async function drain() {
    if (busy) return
    busy = true
    try {
      while (pending.length) await pending.shift()()
    } finally {
      busy = false
    }
  }
  function enqueue(files) {
    for (const file of files) schedule(file)
    void drain().catch(feedback)
  }
  picker.addEventListener('change', () => {
    enqueue(picker.files)
    picker.value = ''
  })
  drop.addEventListener('dragover', (event) => {
    if (![...event.dataTransfer.types].includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    drop.dataset.over = ''
  })
  drop.addEventListener('dragleave', (event) => {
    if (!drop.contains(event.relatedTarget)) delete drop.dataset.over
  })
  drop.addEventListener('drop', (event) => {
    if (![...event.dataTransfer.types].includes('Files')) return
    event.preventDefault()
    delete drop.dataset.over
    if (event.dataTransfer) enqueue(event.dataTransfer.files)
  })
  window.addEventListener('beforeunload', (event) => {
    if (!activeUploads.size) return
    event.preventDefault()
    event.returnValue = ''
  })
}

function prepareRecipient(link) {
  if (link.kind !== 'file') throw new Error('This link is unavailable.')
  if (!link.authorized && link.access === 'verified') {
    location.replace(
      '/login?' + new URLSearchParams({ next: location.pathname }),
    )
    return
  }
  id('recipient').hidden = false
  if (!link.authorized && link.access === 'password') {
    id('recipient-description').textContent =
      'Enter the password from the sender to download the file.'
    id('unlock').hidden = false
    id('unlock').action = linkEndpoint + '/download'
    const issue = new URLSearchParams(location.search).get('error')
    if (issue === 'password')
      feedback(
        new Error(
          'Incorrect password. Check the password from the sender and try again.',
        ),
      )
    if (issue === 'try-later')
      feedback(new Error('Too many attempts. Wait a minute and try again.'))
    return
  }
  if (!link.authorized) throw new Error('This file is unavailable.')
  id('recipient-title').textContent = link.name || 'Shared file'
  id('recipient-description').textContent = [
    Number.isFinite(link.size) ? size(link.size) : '',
    expiry(link.expiresAt),
  ]
    .filter(Boolean)
    .join(' · ')
  id('download-area').hidden = false
  id('download').href = linkEndpoint + '/download'
}

async function initialize() {
  wireWorkspace()
  id('retry-open').addEventListener('click', () => location.reload())
  if (page === 'home' && location.hash.startsWith('#share-')) {
    location.replace('/_/shares' + location.hash)
    return
  }
  if (page === 'request') wirePicker()
  else if (page === 'share') {
    prepareRecipient(await api(linkEndpoint))
  } else if (page === 'home' || page === 'shares') {
    wireEditor()
    if (page === 'home') {
      wirePicker()
      resumeRowShare()
    }
  }
}

void initialize()
  .finally(() => {
    const loading = id('loading')
    if (loading) loading.hidden = true
  })
  .catch((error) => {
    document.title = 'Unable to open · lshare'
    if (page === 'share' && [404, 410].includes(error.status)) {
      id('recipient').hidden = false
      id('recipient-title').textContent = 'Link unavailable'
      id('recipient-description').textContent =
        'Ask the person who sent you this link for a new one.'
      id('recipient-description').setAttribute('role', 'alert')
    } else {
      feedback(error)
      id('retry-open').hidden = false
    }
  })
