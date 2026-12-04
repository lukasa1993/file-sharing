// Upload bytes in bounded chunks. A stored digest for each attempted chunk lets a
// reselected file prove that every byte already accepted belongs to that file.
const DEFAULT_CHUNK_BYTES = 8 * 1024 * 1024
const PARALLEL = 3
const jobs = new Map()
const finishedStates = new Set(['Completed', 'Skipped', 'Cancelled'])
let loadedScope = ''
let stateStore
let uploadNotice = () => {}
let shareUploadedFile

function database() {
  return (stateStore ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('fileserver-uploads', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('jobs', { keyPath: 'id' })
      const digests = request.result.createObjectStore('digests', {
        keyPath: ['id', 'offset'],
      })
      digests.createIndex('job', 'id')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }))
}
async function write(store, fn) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    fn(tx.objectStore(store))
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
    tx.onabort = () =>
      reject(tx.error || new Error('Transfer storage is unavailable'))
  })
}
async function read(store, key) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store)
    const r =
      key === undefined
        ? tx.objectStore(store).getAll()
        : tx.objectStore(store).get(key)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
function meta(job) {
  const {
    id,
    scope,
    createUrl,
    location,
    filename,
    relative,
    size,
    lastModified,
    mount,
    parent,
    offset,
    conflict,
    chunkBytes,
  } = job
  return {
    id,
    scope,
    createUrl,
    location,
    filename,
    relative,
    size,
    lastModified,
    mount,
    parent,
    offset,
    conflict,
    chunkBytes,
    needsNameChoice: job.state === 'Name conflict',
  }
}
async function save(job) {
  await write('jobs', (store) => store.put(meta(job)))
}
async function forget(id) {
  await write('jobs', (store) => store.delete(id))
  await write('digests', (store) =>
    store.delete(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])),
  )
}
function toBase64(value) {
  const bytes = new TextEncoder().encode(value)
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
}
function headers(extra = {}) {
  return {
    'Tus-Resumable': '1.0.0',
    'X-CSRF-Token':
      document.querySelector('meta[name=csrf-token]')?.content || '',
    ...extra,
  }
}
function fileSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MB'
  return (bytes / 1073741824).toFixed(2) + ' GB'
}
async function error(response) {
  const fallback = 'Transfer failed (HTTP ' + response.status + ').'
  const type = response.headers.get('Content-Type')?.split(';')[0]
  if (type === 'text/plain')
    return new Error((await response.text()).trim() || fallback)
  if (type === 'application/json') {
    try {
      const body = await response.json()
      return new Error(body.error?.message || body.message || fallback)
    } catch {
      return new Error(fallback)
    }
  }
  return new Error(fallback)
}
function chunkLimit(response, previous) {
  const header = response.headers.get('Fileserver-Max-Chunk-Bytes')
  const advertised = header && /^\d+$/.test(header) ? Number(header) : 0
  const fallback =
    Number.isSafeInteger(previous) && previous > 0
      ? previous
      : DEFAULT_CHUNK_BYTES
  return Math.min(
    DEFAULT_CHUNK_BYTES,
    Number.isSafeInteger(advertised) && advertised > 0 ? advertised : fallback,
  )
}
async function offsetAtServer(job, signal) {
  const r = await fetch(job.location, {
    method: 'HEAD',
    headers: headers(),
    signal,
    cache: 'no-store',
  })
  if (!r.ok) throw await error(r)
  const value = r.headers.get('Upload-Offset'),
    offset = Number(value)
  if (
    value === null ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > job.size
  )
    throw new Error('The server returned an invalid upload offset.')
  job.chunkBytes = chunkLimit(r, job.chunkBytes)
  return { offset, skipped: r.headers.get('Upload-State') === 'skipped' }
}
async function digest(bytes) {
  const data = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(data, (v) => v.toString(16).padStart(2, '0')).join('')
}
async function verifyPrefix(job, offset, signal) {
  for (let at = 0; at < offset;) {
    signal.throwIfAborted()
    const record = await read('digests', [job.id, at])
    if (!record || record.end > offset || record.end <= at)
      throw new Error(
        'The accepted bytes cannot be verified. Cancel this upload and start again.',
      )
    const bytes = await job.file.slice(at, record.end).arrayBuffer()
    if ((await digest(bytes)) !== record.hash)
      throw new Error(
        'This file differs from the original. Choose the original file or start a new upload.',
      )
    at = record.end
  }
}
function checkedSameOrigin(location) {
  const url = new URL(location, window.location.href)
  if (url.origin !== window.location.origin)
    throw new Error('The server returned an invalid upload location.')
  return url.pathname + url.search
}
async function upload(job) {
  const controller = new AbortController()
  job.controller = controller
  job.state = 'Uploading'
  job.error = ''
  job.rate = 0
  const signal = controller.signal
  let completed = false
  let skipped = false
  try {
    if (!job.location) {
      const parts = job.relative.split('/')
      parts.pop()
      const fields = {
        filename: job.filename,
        path: [...job.parent, ...parts].join('/'),
      }
      if (job.mount) {
        fields.mount = job.mount
        fields.conflict = job.conflict || 'reject'
      }
      const r = await fetch(job.createUrl, {
        method: 'POST',
        // Recover the server's Location even if a user pauses during creation.
        // Cancellation can then terminate the reservation before dismissing it.
        signal: AbortSignal.timeout(30000),
        headers: headers({
          'Upload-Length': String(job.size),
          'Upload-Metadata': Object.entries(fields)
            .filter(([, v]) => v !== '')
            .map(([k, v]) => k + ' ' + toBase64(v))
            .join(','),
        }),
      })
      if (!r.ok) throw await error(r)
      const loc = r.headers.get('Location')
      if (!loc) throw new Error('The server did not return an upload location.')
      skipped = r.headers.get('Upload-State') === 'skipped'
      job.location = checkedSameOrigin(loc)
      job.chunkBytes = chunkLimit(r)
      await save(job)
      job.offset = 0
    } else {
      const status = await offsetAtServer(job, signal)
      job.offset = status.offset
      skipped = status.skipped
      if (job.verify) {
        job.state = 'Verifying'
        renderTransfers()
        await verifyPrefix(job, job.offset, signal)
        job.verify = false
        job.state = 'Uploading'
      }
    }
    let started = performance.now(),
      startOffset = job.offset
    while (job.offset < job.size) {
      signal.throwIfAborted()
      const at = job.offset,
        end = Math.min(job.size, at + job.chunkBytes)
      const bytes = await job.file.slice(at, end).arrayBuffer()
      const hash = await digest(bytes)
      await write('digests', (s) =>
        s.put({ id: job.id, offset: at, end, hash }),
      )
      const r = await fetch(job.location, {
        method: 'PATCH',
        signal,
        headers: headers({
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': String(at),
        }),
        body: bytes,
      })
      if (!r.ok) throw await error(r)
      if (r.headers.get('Upload-Offset') !== String(end))
        throw new Error(
          'The server did not confirm this chunk. Retry to check its offset.',
        )
      skipped = r.headers.get('Upload-State') === 'skipped'
      job.offset = end
      job.rate =
        (end - startOffset) /
        Math.max((performance.now() - started) / 1000, 0.001)
      await save(job)
      renderTransfers()
    }
    completed = true
    job.state = skipped ? 'Skipped' : 'Completed'
    job.file = null
    job.error = ''
    await forget(job.id)
    if (!skipped)
      window.dispatchEvent(
        new CustomEvent('transfer-complete', { detail: meta(job) }),
      )
  } catch (e) {
    if (!completed && !signal.aborted) {
      job.state = 'Failed'
      job.error = e.message || 'Transfer interrupted'
    }
  } finally {
    job.controller = null
    renderTransfers()
    pump()
  }
}
function pump() {
  let available =
    PARALLEL - [...jobs.values()].filter((j) => j.controller).length
  for (const job of jobs.values()) {
    if (available <= 0) break
    if (
      job.state !== 'Queued' ||
      job.scope !== loadedScope ||
      !job.file ||
      job.controller
    )
      continue
    available--
    job.running = upload(job)
    safely(job.running)
  }
  renderTransfers()
}
function ownerScope() {
  const id = document.querySelector('[data-account]')?.dataset.account
  const share = document.querySelector('[data-share-id]')?.dataset.shareId
  return id ? 'owner:' + id : share ? 'share:' + share : ''
}
export async function initUploads(notice, shareFile) {
  shareUploadedFile = shareFile
  document.querySelectorAll('[data-upload-directory]').forEach((input) => {
    input.webkitdirectory = true
  })
  uploadNotice = notice
  const scope = ownerScope()
  if (scope !== loadedScope) {
    loadedScope = scope
    if (scope) {
      try {
        const stored = await read('jobs')
        for (const job of stored)
          if (job.scope === scope && !jobs.has(job.id))
            jobs.set(job.id, {
              ...job,
              file: null,
              controller: null,
              state: job.needsNameChoice
                ? 'Name conflict'
                : 'Choose file to resume',
              verify: true,
            })
      } catch {
        uploadNotice(
          'This browser could not open persistent upload storage.',
          true,
        )
      }
    }
  }
  const choice = document.querySelector('[data-upload-conflict]')
  if (choice)
    try {
      choice.value =
        sessionStorage.getItem('fileserver:upload-conflict:' + loadedScope) ||
        'reject'
    } catch {
      choice.value = 'reject'
    }
  renderTransfers()
}
function el(tag, content, cls) {
  const node = document.createElement(tag)
  if (content) node.textContent = content
  if (cls) node.className = cls
  return node
}
export function renderTransfers() {
  const visible = [...jobs.values()].filter((j) => j.scope === loadedScope)
  const activeCount = visible.filter((j) => !finishedStates.has(j.state)).length
  document.querySelectorAll('[data-queue-count]').forEach((count) => {
    count.hidden = activeCount === 0
    count.textContent = String(activeCount)
  })
  document.querySelectorAll('[data-transfer-list]').forEach((list) => {
    const panel = list.closest('[data-folder-uploads]')
    const dialog = list.closest('dialog')
    const focused = list.contains(document.activeElement)
      ? document.activeElement.dataset
      : null
    const content = document.createDocumentFragment()
    if (dialog && !dialog.open) {
      list.replaceChildren()
      return
    }
    const ref = panel && JSON.parse(panel.closest('[data-ref]').dataset.ref)
    const items = ref
      ? visible.filter(
          (job) =>
            job.mount === ref.mountId &&
            job.parent.length === ref.segments.length &&
            job.parent.every((part, index) => part === ref.segments[index]),
        )
      : visible
    if (panel)
      panel.hidden =
        !items.length || !!document.querySelector('#transfers[open]')
    if (panel?.hidden) {
      list.replaceChildren()
      return
    }
    const active = items.filter((j) => !finishedStates.has(j.state))
    if (!items.length && dialog)
      content.append(el('p', 'No transfers in this session.', 'quiet'))
    if (active.length > 1) {
      const total = active.reduce((sum, j) => sum + j.size, 0),
        done = active.reduce((sum, j) => sum + j.offset, 0)
      content.append(
        el(
          'p',
          fileSize(done) +
            ' of ' +
            fileSize(total) +
            ' across ' +
            active.length +
            ' transfers',
          'quiet',
        ),
      )
    }
    for (const job of items.slice().reverse()) {
      const row = el('div', '', 'transfer-item'),
        progress = el('progress')
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', job.relative)
      progress.max = job.size || 1
      progress.value = job.state === 'Completed' ? progress.max : job.offset
      progress.setAttribute('aria-label', job.filename + ' progress')
      let status =
        job.state + ' · ' + fileSize(job.offset) + ' of ' + fileSize(job.size)
      if (job.state === 'Uploading' && job.rate > 0)
        status +=
          ' · ' +
          fileSize(job.rate) +
          '/s · ' +
          Math.ceil((job.size - job.offset) / job.rate) +
          's remaining'
      if (job.state === 'Completed')
        status =
          (job.scope.startsWith('share:') ? 'Sent' : 'Uploaded') +
          ' · ' +
          fileSize(job.size)
      row.append(el('strong', job.relative), el('small', status))
      if (!finishedStates.has(job.state)) row.append(progress)
      if (job.state === 'Name conflict')
        row.append(el('p', 'A file or folder with this name is already here.'))
      if (job.error) {
        const err = el('p', job.error)
        err.setAttribute('role', 'alert')
        row.append(err)
      }
      const controls = el('div')
      function button(action, label) {
        const b = el('button', label)
        b.type = 'button'
        b.dataset.uploadTask = job.id
        b.dataset.uploadAction = action
        controls.append(b)
      }
      if (
        job.state === 'Uploading' ||
        job.state === 'Queued' ||
        job.state === 'Verifying'
      )
        button('pause', 'Pause')
      if (['Paused', 'Failed', 'Choose file to resume'].includes(job.state))
        button(
          'resume',
          job.file && !job.verify ? 'Retry / resume' : 'Choose file to resume',
        )
      if (
        job.state === 'Completed' &&
        panel?.closest('[data-can-share="true"]') &&
        job.location
      )
        button('share', 'Share this file')
      if (job.state === 'Name conflict') {
        button('keep-both', 'Keep both')
        button('skip', 'Skip')
      } else if (finishedStates.has(job.state)) button('remove', 'Dismiss')
      else if (job.state !== 'Cancelling') button('cancel', 'Cancel')
      row.append(controls)
      content.append(row)
    }
    list.replaceChildren(content)
    if (panel) {
      const summary = panel.querySelector('[data-upload-status]')
      summary.toggleAttribute('data-single', items.length === 1)
      const complete = items.filter((job) => job.state === 'Completed').length
      const message =
        items.length > 1
          ? complete + ' of ' + items.length + ' uploaded'
          : items[0].filename + ' · ' + items[0].state
      if (summary.textContent !== message) summary.textContent = message
    }
    if (focused?.uploadTask) {
      const controls = list.querySelectorAll(
        '[data-upload-task="' + CSS.escape(focused.uploadTask) + '"]',
      )
      const next =
        [...controls].find(
          (button) => button.dataset.uploadAction === focused.uploadAction,
        ) ?? controls[0]
      next?.focus({ preventScroll: true })
    }
  })
}
async function start(files, target) {
  if (!target?.dataset.uploadUrl || !loadedScope) return
  const ref = target.dataset.ref
    ? JSON.parse(target.dataset.ref)
    : { mountId: '', segments: [] }
  const scope = loadedScope
  const conflict =
    document.querySelector('[data-upload-conflict]')?.value || 'reject'
  const existing = new Set()
  if (ref.mountId && conflict === 'reject') {
    for (const row of target.querySelectorAll('[data-entry]')) {
      const entry = JSON.parse(row.dataset.entry)
      if (
        entry.ref.mountId === ref.mountId &&
        entry.ref.segments.length === ref.segments.length + 1 &&
        ref.segments.every((part, i) => part === entry.ref.segments[i])
      )
        existing.add(entry.name)
    }
  }
  try {
    for (const item of files) {
      const file = item.file,
        relative = item.path || file.webkitRelativePath || file.name
      const job = {
        id: crypto.randomUUID(),
        scope,
        mount: ref.mountId,
        parent: ref.segments,
        relative,
        filename: file.name,
        file,
        size: file.size,
        lastModified: file.lastModified,
        offset: 0,
        location: '',
        createUrl: target.dataset.uploadUrl,
        conflict,
        state:
          ref.mountId && conflict === 'reject' && existing.has(relative)
            ? 'Name conflict'
            : 'Queued',
        controller: null,
        verify: false,
      }
      existing.add(relative)
      await save(job)
      jobs.set(job.id, job)
    }
  } finally {
    pump()
  }
}
function safely(work) {
  Promise.resolve(work).catch((e) =>
    uploadNotice(e.message || 'Upload failed', true),
  )
}
async function drop(items, target) {
  const files = []
  async function walk(entry, prefix) {
    if (entry.isFile) {
      const file = await new Promise((res, rej) => entry.file(res, rej))
      files.push({ file, path: prefix + file.name })
      return
    }
    if (!entry.isDirectory) return
    const reader = entry.createReader()
    for (;;) {
      const chunk = await new Promise((res, rej) =>
        reader.readEntries(res, rej),
      )
      if (!chunk.length) break
      for (const child of chunk) await walk(child, prefix + entry.name + '/')
    }
  }
  for (const item of items) {
    if (item.entry) await walk(item.entry, '')
    else if (item.file) files.push({ file: item.file })
  }
  await start(files, target)
}
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-upload-conflict]')) {
    if (
      e.target.value === 'overwrite' &&
      !window.confirm(
        'Replace existing files when a new upload has the same name?',
      )
    )
      e.target.value = 'reject'
    try {
      sessionStorage.setItem(
        'fileserver:upload-conflict:' + loadedScope,
        e.target.value,
      )
    } catch {
      uploadNotice('This upload setting applies to the current page only.')
    }
  }
  if (e.target.matches('[data-upload-files],[data-upload-directory]')) {
    const files = [...e.target.files].map((file) => ({ file }))
    e.target.value = ''
    safely(start(files, e.target.closest('[data-upload-url]')))
  }
})
document.addEventListener('click', (e) => {
  const target = e.target.closest('button')
  if (!target) return
  if (target.hasAttribute('data-upload-button'))
    document.querySelector('[data-upload-files]')?.click()
  if (target.hasAttribute('data-folder-upload-button'))
    document.querySelector('[data-upload-directory]')?.click()
  if (!target.dataset.uploadTask) return
  const job = jobs.get(target.dataset.uploadTask)
  if (!job || job.scope !== loadedScope) return
  const action = target.dataset.uploadAction
  if (action === 'share' && shareUploadedFile && job.state === 'Completed') {
    target.disabled = true
    safely(
      shareUploadedFile(job).finally(() => {
        target.disabled = false
      }),
    )
    return
  }
  if (job.state === 'Name conflict' && ['keep-both', 'skip'].includes(action)) {
    if (action === 'skip') {
      job.state = 'Skipped'
      job.file = null
      safely(forget(job.id))
    } else {
      job.conflict = 'rename'
      job.state = job.file ? 'Queued' : 'Choose file to resume'
      safely(save(job).then(pump))
    }
    renderTransfers()
    return
  }
  if (action === 'pause') {
    job.state = 'Paused'
    job.controller?.abort()
    renderTransfers()
  }
  if (action === 'remove') {
    jobs.delete(job.id)
    renderTransfers()
  }
  if (action === 'resume') {
    if (job.file && !job.verify) {
      job.state = 'Queued'
      pump()
      return
    }
    const picker = el('input')
    picker.type = 'file'
    picker.addEventListener('change', () => {
      const file = picker.files?.[0]
      if (!file) return
      if (
        file.name !== job.filename ||
        file.size !== job.size ||
        (job.lastModified !== undefined &&
          file.lastModified !== job.lastModified)
      ) {
        uploadNotice('Choose the original file to resume.', true)
        return
      }
      job.file = file
      job.verify = true
      job.state = 'Queued'
      pump()
    })
    picker.click()
  }
  if (action === 'cancel')
    safely(
      (async () => {
        job.state = 'Cancelling'
        job.controller?.abort()
        renderTransfers()
        try {
          await job.running
          if (finishedStates.has(job.state)) return
          if (job.location) {
            const r = await fetch(job.location, {
              method: 'DELETE',
              headers: headers(),
            })
            if (r.status === 409) {
              const status = await offsetAtServer(job)
              if (status.offset !== job.size) throw await error(r)
              job.offset = status.offset
              job.state = status.skipped ? 'Skipped' : 'Completed'
              if (!status.skipped)
                window.dispatchEvent(
                  new CustomEvent('transfer-complete', { detail: meta(job) }),
                )
            } else if (!r.ok && r.status !== 404 && r.status !== 410)
              throw await error(r)
          }
          await forget(job.id)
          if (!finishedStates.has(job.state)) job.state = 'Cancelled'
          job.file = null
        } catch (e) {
          job.state = 'Failed'
          job.error = e.message || 'Could not cancel this upload.'
        } finally {
          renderTransfers()
        }
      })(),
    )
})
document.addEventListener('dragover', (e) => {
  const target = e.target.closest('[data-upload-url]')
  if (target && [...e.dataTransfer.types].includes('Files')) {
    e.preventDefault()
    target.dataset.dropActive = 'true'
  }
})
document.addEventListener('dragleave', (e) => {
  const target = e.target.closest('[data-upload-url]')
  if (target && !target.contains(e.relatedTarget))
    delete target.dataset.dropActive
})
document.addEventListener('drop', (e) => {
  const target = e.target.closest('[data-upload-url]')
  if (!target || ![...e.dataTransfer.types].includes('Files')) return
  e.preventDefault()
  delete target.dataset.dropActive
  const items = e.dataTransfer.items.length
    ? [...e.dataTransfer.items]
        .filter((i) => i.kind === 'file')
        .map((i) => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() }))
    : [...e.dataTransfer.files].map((file) => ({ file }))
  safely(drop(items, target))
})
