/** @jsxImportSource remix/component */
import type { Action, Entry, ResourceRef } from '../contracts'
import type { EntryShare, ShareStore } from '../shares/store'
import { fileId } from '../transfers/file-id'
import { archiveFormats } from '../archive-formats'
import {
  appShell,
  csrfField,
  dateLabel,
  dialog,
  documentPage,
  empty,
  entryBadge,
  entryLabel,
  fileLinkList,
  fileLinksDialog,
  fileTypeLabel,
  rowShare,
  icon,
  sharingDesk,
  linkSearch,
  noMatchingLinks,
  refUrl,
  sizeLabel,
  type Shell,
  type MountView,
} from './base'

type ShareView = ReturnType<ShareStore['list']>[number]
const accessLabel = {
  public: 'Anyone with the link',
  authenticated: 'Signed-in users',
  password: 'Password protected',
}
function entryLinks(
  name: string,
  links: EntryShare[] | undefined,
  folder = false,
) {
  return fileLinkList(
    name,
    (links ?? []).map((link) => ({
      path: '/' + link.alias,
      id: link.id,
      audience: accessLabel[link.access],
      purpose:
        link.targetType === 'request'
          ? 'File request'
          : link.targetType === 'folder'
            ? 'Shared folder'
            : link.targetType === 'selection'
              ? 'Shared selection'
              : link.mode === 'direct'
                ? 'Direct download'
                : 'Download page',
      expires: link.expiresAt
        ? 'Expires ' + dateLabel(link.expiresAt)
        : 'No expiry',
      status: link.status,
    })),
    folder,
  )
}
type ShareOwner = { id: string; username: string }
export function shareEditor(
  csrf: string,
  mounts: MountView[],
  owners?: ShareOwner[],
) {
  return dialog(
    'share-editor',
    'Share files',
    <form id="share-form" method="post" action="/_/api/v1/shares">
      {csrfField(csrf)}
      <p class="selection-summary" data-share-summary></p>
      <div>
        <label>
          Who can use this link?
          <select name="access">
            <option value="authenticated">Signed-in users</option>
            <option value="public">Anyone with the link</option>
            <option value="password">Password protected</option>
          </select>
        </label>
      </div>
      <label data-password-field hidden>
        Share password
        <input
          name="password"
          type="password"
          autocomplete="new-password"
          minlength={8}
        />
      </label>
      <p
        class="audience-note"
        id="public-link-notice"
        data-public-warning
        hidden
      ></p>
      <details class="options">
        <summary>Link settings{icon('down', 15)}</summary>
        <label>
          Custom link address
          <span class="input-prefix">
            <span>/</span>
            <input
              name="alias"
              maxlength={64}
              pattern="[a-z0-9][a-z0-9_\-]{0,63}"
              placeholder="Leave blank to use an automatic address"
              autocapitalize="none"
              spellcheck={false}
            />
          </span>
        </label>
        <label data-mode-field>
          Open link as
          <select name="mode">
            <option value="direct">Direct download</option>
            <option value="landing">Download page</option>
          </select>
        </label>
        {owners ? (
          <label>
            Link owner
            <select name="ownerId">
              <option value="">Keep current owner</option>
              {owners.map((owner) => (
                <option value={owner.id}>{owner.username}</option>
              ))}
            </select>
          </label>
        ) : null}
        <div data-target-editor hidden>
          <label class="check-note">
            <input type="checkbox" name="retarget" />
            Change or reconfirm shared items
          </label>
          <fieldset data-target-fields hidden disabled>
            <legend>Shared items</legend>
            <div data-target-list></div>
            <template data-target-template>
              <div data-target-row>
                <label>
                  Storage root
                  <select data-target-mount required>
                    {mounts.map((mount) => (
                      <option value={mount.id}>{mount.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Path in storage
                  <input
                    data-target-path
                    required
                    placeholder="/folder/file.txt"
                  />
                </label>
                <button type="button" data-target-remove>
                  Remove item
                </button>
              </div>
            </template>
            <button type="button" data-target-add>
              Add item
            </button>
          </fieldset>
        </div>

        <div class="two-fields">
          <label>
            Expires at
            <input type="datetime-local" name="expiresAt" />
          </label>
          <label data-limit-field>
            Download limit
            <input
              type="number"
              min="1"
              name="maxDownloads"
              placeholder="Unlimited"
            />
          </label>
          <label data-rate-field>
            Download bandwidth (KiB/s)
            <input
              type="number"
              min={1 / 1024}
              step="any"
              name="bandwidthKiB"
              placeholder="Unlimited"
            />
          </label>
          <label data-cap-field hidden>
            Total upload limit (MiB)
            <input
              type="number"
              min={1 / 1048576}
              step="any"
              name="maxMiB"
              placeholder="Unlimited"
            />
          </label>
        </div>
        <p class="form-hint" data-lease-help>
          Resuming the same download within an hour counts once.
        </p>
        <label class="check-note" data-latest-field>
          <input type="checkbox" name="latestAtPath" />
          Share the latest version at this path, including replacement files.
        </label>
      </details>
      <div class="manage-link-tools" data-existing-link hidden>
        <button type="button" data-share-history>
          History
        </button>
        <button type="button" data-toggle-share>
          Turn link off
        </button>
        <button type="button" class="danger-text" data-revoke-share>
          Delete link
        </button>
      </div>
      <p role="alert" data-form-error hidden></p>
      <div class="dialog-actions">
        <button type="button" data-close>
          Cancel
        </button>
        <button type="submit" class="primary" data-share-submit>
          Create link
        </button>
      </div>
    </form>,
  )
}
export function shareResult() {
  return dialog(
    'share-result',
    'Your link is ready',
    <div>
      <label>
        Share URL
        <input type="url" readonly data-share-url />
      </label>
      <p data-result-audience class="result-audience"></p>
      <p data-copy-result aria-live="polite"></p>
      <div class="dialog-actions">
        <button type="button" data-close>
          Done
        </button>
        <button type="button" class="primary" data-copy-result-url>
          {icon('copy')}Copy link
        </button>
      </div>
    </div>,
  )
}
function operationsDialog() {
  return dialog(
    'operation',
    'File action',
    <form id="operation-form">
      <p data-operation-summary></p>
      <label data-name-field>
        Name
        <input name="name" maxlength={255} autocomplete="off" />
      </label>
      <div data-destination-field>
        <label>
          Destination storage<select name="mountId"></select>
        </label>
        <label>
          Destination folder
          <input name="path" placeholder="/" />
        </label>
      </div>
      <label data-conflict-field>
        If a file already exists
        <select name="conflict">
          <option value="reject">Stop and report</option>
          <option value="rename">Keep both</option>
          <option value="skip">Skip this item</option>
          <option value="overwrite">Replace existing file</option>
        </select>
      </label>
      <div data-operation-progress hidden>
        <p role="status" data-operation-status></p>
        <progress aria-label="File operation progress"></progress>
      </div>
      <p role="alert" data-form-error hidden></p>
      <div class="dialog-actions">
        <button type="button" data-close>
          Cancel
        </button>
        <button type="button" data-cancel-operation hidden>
          Cancel operation
        </button>
        <button class="primary" data-operation-submit type="submit">
          Apply
        </button>
      </div>
    </form>,
  )
}
export type FilesPage = Shell & {
  currentMount?: MountView
  ref: ResourceRef
  entries: (Entry & { links?: EntryShare[] })[]
  owners?: ShareOwner[]
  folderLinks?: EntryShare[]
  permissions?: Action[]
  error?: string
  query?: string
  scope?: string
  pagination?: { page: number; pages: number }
  space?: { free: number; total: number }
}
function action(
  name: string,
  title: string,
  iconName: Parameters<typeof icon>[0],
  display = '',
) {
  return (
    <button type="button" class={'file-action ' + display} data-action={name}>
      {icon(iconName, 16)}
      {title}
    </button>
  )
}
function archiveActions() {
  return archiveFormats.map((format) => (
    <button
      type="button"
      class="file-action"
      data-action="archive"
      data-archive-format={format.extension}
    >
      {icon('archive', 16)}
      {format.label}
    </button>
  ))
}
function breadcrumbs(page: FilesPage, mountLabel: string) {
  const ref = page.ref
  const anchors = [
    ...(page.entryPoints || []),
    ...(page.home ? [page.home] : []),
  ]
  const anchor = anchors
    .filter(
      (point) =>
        point.mountId === ref.mountId &&
        point.segments.every((part, index) => ref.segments[index] === part),
    )
    .sort((a, b) => b.segments.length - a.segments.length)[0]
  const anchorParts = anchor?.segments || []
  if (!ref.segments.length && !page.query) return null
  return (
    <nav aria-label="Breadcrumb" class="crumbs">
      <a href="/_/files">{icon('folder', 16)}All files</a>
      {icon('chevron', 12)}
      <a
        href={refUrl('/_/files', {
          mountId: ref.mountId,
          segments: anchorParts,
        })}
      >
        {anchorParts.at(-1) || mountLabel}
      </a>
      {ref.segments.slice(anchorParts.length).map((part, i) => (
        <span>
          {icon('chevron', 12)}
          <a
            href={refUrl('/_/files', {
              mountId: ref.mountId,
              segments: ref.segments.slice(0, anchorParts.length + i + 1),
            })}
          >
            {part}
          </a>
        </span>
      ))}
    </nav>
  )
}
export function uploadInputs() {
  return (
    <>
      <input
        data-upload-files
        aria-label="Choose files to upload"
        type="file"
        multiple
        hidden
      />
      <input data-upload-directory type="file" multiple hidden />
    </>
  )
}
export async function renderFiles(page: FilesPage) {
  const { pagination } = page
  const sort = page.sort === 'modifiedAt' ? 'mtime' : (page.sort ?? 'name')
  const sortField = sort.replace(/-desc$/, '')
  const descending = sort.endsWith('-desc')
  const mount =
    page.currentMount ?? page.mounts.find((m) => m.id === page.ref.mountId)
  const label = mount?.label || 'Storage'
  const title = page.query
    ? 'Search results'
    : page.ref.segments.at(-1) || label
  const can = (action: Action) =>
    !page.error &&
    !!mount &&
    mount.available !== false &&
    (page.permissions?.includes(action) ?? true)
  const canUpload = can('upload') && !mount?.readOnly
  const uploadButton = (
    <button type="button" class="primary" data-upload-button>
      {icon('plus', 17)}Upload files
    </button>
  )
  const home =
    !page.query &&
    (!page.ref.segments.length ||
      [page.home, ...(page.entryPoints ?? [])].some(
        (ref) =>
          ref?.mountId === page.ref.mountId &&
          ref.segments.length === page.ref.segments.length &&
          ref.segments.every((part, i) => part === page.ref.segments[i]),
      ))
  const desk =
    canUpload && home
      ? sharingDesk(
          uploadButton,
          can('share') ? 'folder' : null,
          can('share'),
          'Let someone add files here. Your other files stay hidden.',
        )
      : null
  const tools =
    canUpload && !home ? (
      <>
        {uploadButton}
        {can('share') ? (
          <button type="button" data-request-folder>
            Request files
          </button>
        ) : null}
      </>
    ) : undefined
  const fileContents = (
    <section
      id="file-manager"
      data-ref={JSON.stringify(page.ref)}
      data-mounts={JSON.stringify(
        (mount && !page.mounts.some((m) => m.id === mount.id)
          ? [...page.mounts, mount]
          : page.mounts
        ).map(({ id, label, readOnly }) => ({ id, label, readOnly })),
      )}
      data-can-share={can('share') ? 'true' : undefined}
      data-upload-url={canUpload ? '/_/uploads' : undefined}
    >
      {desk}
      <section
        class="folder-uploads"
        aria-label="Uploads to this folder"
        data-folder-uploads
        hidden
      >
        <h2>Uploads</h2>
        <p class="upload-summary" role="status" data-upload-status></p>
        <div data-transfer-list></div>
      </section>
      {entryLinks(page.ref.segments.at(-1) || label, page.folderLinks, true)}
      {page.error ? (
        <div role="alert">
          {empty('Storage unavailable', page.error, 'storage')}
        </div>
      ) : (
        <>
          <div class="library-layout">
            <div class="library-results">
              <div class="library-title">
                <h2>{page.query ? 'Matching files' : 'In this folder'}</h2>
                <span>
                  {page.entries.length}{' '}
                  {page.entries.length === 1 ? 'item' : 'items'}
                  {pagination && pagination.pages > 1 ? ' on this page' : ''}
                </span>
              </div>
              <div class="file-controls">
                <form method="get" action="/_/files" class="search-form">
                  <input type="hidden" name="mount" value={page.ref.mountId} />
                  <input
                    type="hidden"
                    name="path"
                    value={page.ref.segments.join('/')}
                  />
                  <label class="search-input">
                    {icon('search', 17)}
                    <input
                      type="search"
                      name="q"
                      value={page.query || ''}
                      placeholder="Search files"
                      aria-label="Search files"
                    />
                  </label>
                  {page.query ? (
                    <a
                      class="clear-search"
                      href={refUrl('/_/files', page.ref)}
                      aria-label="Clear search"
                      title="Clear search"
                    >
                      {icon('close', 16)}
                    </a>
                  ) : null}
                  <select name="scope" aria-label="Search scope">
                    <option value="folder" selected={page.scope !== 'tree'}>
                      This folder
                    </option>
                    <option value="tree" selected={page.scope === 'tree'}>
                      Subfolders
                    </option>
                  </select>
                  <button class="icon-btn" aria-label="Run search">
                    {icon('arrow', 16)}
                  </button>
                </form>
                <div class="view-tools">
                  {' '}
                  {can('create') && !mount?.readOnly ? (
                    <button data-action="createDir">
                      {icon('plus')}New folder
                    </button>
                  ) : null}
                  <button
                    type="button"
                    class="icon-btn"
                    data-refresh
                    title="Refresh files"
                    aria-label="Refresh files"
                  >
                    {icon('refresh', 16)}
                  </button>
                  <div class="switcher">
                    <button
                      type="button"
                      data-view="list"
                      class="icon-btn"
                      aria-pressed={page.view !== 'grid'}
                      aria-label="List view"
                    >
                      {icon('list', 17)}
                    </button>
                    <button
                      type="button"
                      data-view="grid"
                      class="icon-btn"
                      aria-pressed={page.view === 'grid'}
                      aria-label="Grid view"
                    >
                      {icon('grid', 16)}
                    </button>
                  </div>
                </div>
              </div>
              <div class="selection-tools" data-selection-tools hidden>
                <strong data-selection-count></strong>
                {action('share', 'Share', 'share')}
                {action('bulkRename', 'Rename items', 'file')}
                {archiveActions()}
                {action('copy', 'Copy to', 'copy')}
                {action('move', 'Move to', 'folder')}
                {action('trash', 'Trash', 'trash')}
                <button type="button" data-clear-selection>
                  Clear
                </button>
              </div>
              <div class="file-table" data-list data-display={page.view}>
                {page.entries.length ? (
                  <div class="file-head">
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Select all visible files"
                        id="select-all"
                      />
                    </label>
                    {(
                      [
                        ['name', 'Name'],
                        ['size', 'Size'],
                        ['mtime', 'Modified'],
                      ] as const
                    ).map(([field, text]) => (
                      <button
                        type="button"
                        data-sort={field}
                        aria-pressed={sortField === field}
                        aria-label={
                          sortField === field
                            ? text +
                              (descending
                                ? ', sorted descending'
                                : ', sorted ascending')
                            : text
                        }
                      >
                        {text}
                        {sortField === field ? (
                          <span class={descending ? 'sort-desc' : 'sort-asc'}>
                            {icon('down', 12)}
                          </span>
                        ) : null}
                      </button>
                    ))}
                    <span class="sharing-column-title">Sharing</span>
                    <span class="row-actions-title">Actions</span>
                  </div>
                ) : null}
                <div class="file-rows" data-file-rows>
                  {page.entries.map((entry) => {
                    const href = refUrl(
                      entry.kind === 'directory' ? '/_/files' : '/_/preview',
                      entry.ref,
                    )
                    return (
                      <div
                        class="file-row"
                        id={'entry-' + fileId(entry.ref)}
                        tabindex={-1}
                        data-entry={JSON.stringify({
                          ref: entry.ref,
                          name: entry.name,
                          kind: entry.kind,
                          size: entry.size,
                          modifiedAt: entry.modifiedAt,
                          permissions: entry.permissions,
                        })}
                        draggable="true"
                      >
                        <label class="row-select">
                          <input
                            type="checkbox"
                            aria-label={'Select ' + entry.name}
                            data-select
                          />
                        </label>
                        <div class="entry-identity">
                          <a
                            class="entry-name"
                            href={href}
                            data-directory={
                              entry.kind === 'directory' ? 'true' : undefined
                            }
                            data-preview={
                              entry.kind === 'file' ? 'true' : undefined
                            }
                          >
                            {entryLabel(entry.name, entry.kind === 'directory')}
                          </a>
                          <small class="file-subtitle">
                            {fileTypeLabel(
                              entry.name,
                              entry.kind === 'directory',
                            )}
                            <span class="compact-file-meta">
                              {entry.kind === 'file'
                                ? ' · ' + sizeLabel(entry.size)
                                : ''}{' '}
                              · {dateLabel(entry.modifiedAt)}
                            </span>
                          </small>
                        </div>
                        <span class="entry-size">
                          {entry.kind === 'directory'
                            ? '—'
                            : sizeLabel(entry.size)}
                        </span>
                        <time datetime={entry.modifiedAt}>
                          {dateLabel(entry.modifiedAt)}
                        </time>
                        <div class="row-sharing">
                          {entryLinks(entry.name, entry.links)}
                        </div>
                        <div class="entry-actions">
                          {(entry.permissions?.includes('share') ??
                          can('share'))
                            ? rowShare(entry.name, fileId(entry.ref))
                            : null}
                          {entry.kind === 'file' &&
                          (entry.permissions?.includes('read') ??
                            can('read')) ? (
                            <a
                              class="row-download"
                              href={refUrl('/_/download', entry.ref)}
                              download={entry.name}
                              title={'Download ' + entry.name}
                              aria-label={'Download ' + entry.name}
                            >
                              {icon('download', 17)}
                            </a>
                          ) : null}
                          <button
                            type="button"
                            class="icon-btn"
                            data-row-menu
                            aria-label={'Actions for ' + entry.name}
                            aria-haspopup="dialog"
                          >
                            {icon('dots')}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {page.entries.length === 0
                  ? empty(
                      page.query ? 'No matching files' : 'This folder is empty',
                      page.query
                        ? 'Try another filename or search the subfolders.'
                        : can('upload') && !mount?.readOnly
                          ? 'Upload files or create a folder to get started.'
                          : 'Files added to this folder will appear here.',
                      page.query ? 'search' : 'folder',
                    )
                  : null}
              </div>
              {pagination && pagination.pages > 1 ? (
                <nav class="paging" aria-label="File pages">
                  {[-1, 1].map((step) => {
                    const p = pagination.page + step
                    const url = new URL(
                      refUrl('/_/files', page.ref),
                      'http://local',
                    )
                    url.searchParams.set('page', String(p))
                    if (page.query) url.searchParams.set('q', page.query)
                    if (page.scope) url.searchParams.set('scope', page.scope)
                    return p >= 1 && p <= pagination.pages ? (
                      <a href={url.pathname + url.search}>
                        {step === -1 ? 'Previous' : 'Next'}
                      </a>
                    ) : null
                  })}
                  <span>
                    Page {pagination.page} of {pagination.pages}
                  </span>
                </nav>
              ) : null}
            </div>
            <details class="folder-info">
              <summary>
                {icon('info', 16)}Folder details and tools{icon('down', 14)}
              </summary>
              <div class="context-body">
                <dl class="context-facts">
                  <dt>Location</dt>
                  <dd>
                    {label}
                    {page.ref.segments.length
                      ? ' / ' + page.ref.segments.join(' / ')
                      : ''}
                  </dd>
                  {page.space && page.space.total > 0 ? (
                    <>
                      <dt>Storage</dt>
                      <dd>
                        {sizeLabel(page.space.free)} free of{' '}
                        {sizeLabel(page.space.total)}
                      </dd>
                    </>
                  ) : null}
                </dl>
                {page.space && page.space.total > 0 ? (
                  <progress
                    class="storage-meter"
                    value={Math.max(0, page.space.total - page.space.free)}
                    max={page.space.total}
                    aria-label="Storage used"
                  />
                ) : null}
                <div class="folder-actions">
                  {can('manage') ? (
                    <a
                      class="text-button"
                      href={refUrl('/_/folder-permissions', page.ref)}
                    >
                      {icon('lock', 15)}Manage folder permissions
                    </a>
                  ) : null}
                  {canUpload ? (
                    <button
                      class="text-button"
                      type="button"
                      data-folder-upload-button
                    >
                      {icon('upload', 15)}Upload folder
                    </button>
                  ) : null}
                </div>
              </div>
            </details>
          </div>
        </>
      )}
      {canUpload ? uploadInputs() : null}
      {dialog(
        'file-actions',
        'File actions',
        <div class="action-menu">
          <p data-file-context></p>
          {action('open', 'Open', 'folder')}
          {action('download', 'Download', 'download')}
          {action('share', 'Create share link', 'share')}
          {action('request', 'Request uploads', 'upload')}
          {action('favorite', 'Toggle favorite', 'star')}
          {action('rename', 'Rename', 'file')}
          {archiveActions()}
          {action('copy', 'Copy to', 'copy')}
          {action('move', 'Move to', 'folder')}
          {action('trash', 'Move to trash', 'trash')}
          {action('details', 'Details', 'info')}
        </div>,
      )}
      {dialog(
        'preview',
        'Preview',
        <div class="gallery-surface" data-gallery-surface>
          <h3 data-preview-title aria-live="polite"></h3>
          <div data-preview-body></div>
          <nav class="gallery-nav" aria-label="Image navigation" hidden>
            <button type="button" data-adjacent="-1">
              Previous
            </button>
            <button type="button" data-adjacent="1">
              Next
            </button>
            <button type="button" data-gallery-fullscreen aria-pressed="false">
              Fullscreen
            </button>
          </nav>
          <a
            class="button"
            data-formatted-preview
            hidden
            target="_blank"
            rel="noopener"
            data-rmx-document
          >
            Open formatted preview
          </a>
          <div class="dialog-actions">
            <a
              class="button primary"
              data-preview-download
              download
              data-rmx-document
            >
              Download
            </a>
          </div>
        </div>,
      )}
      {dialog(
        'details',
        'File details',
        <div>
          <dl class="details-list" data-details></dl>
          <h3>Shared links</h3>
          <div class="entry-links" data-details-links></div>
        </div>,
      )}
      {dialog(
        'bulk-rename',
        'Rename selected items',
        <form id="bulk-rename-form">
          <div data-bulk-names></div>
          <p role="alert" data-form-error hidden></p>
          <div class="dialog-actions">
            <button data-close type="button">
              Cancel
            </button>
            <button class="primary" type="submit">
              Rename items
            </button>
          </div>
        </form>,
      )}
      {operationsDialog()}
      {fileLinksDialog()}
      {confirmDialog()}
      {dialog('share-history', 'Link history', <div data-history-list></div>)}
      {shareEditor(page.csrf, page.mounts, page.owners)}
      {shareResult()}
    </section>
  )
  return documentPage(
    title,
    appShell(
      page,
      'files',
      title,
      fileContents,
      tools,
      breadcrumbs(page, label),
    ),
    page.csrf,
    200,
    page.brand,
    page.theme,
  )
}
function targetLocation(ref: ResourceRef, kind: Entry['kind']) {
  if (kind === 'directory') return refUrl('/_/files', ref)
  const folder = { mountId: ref.mountId, segments: ref.segments.slice(0, -1) }
  return (
    refUrl('/_/files', folder) +
    '&focus=' +
    encodeURIComponent(ref.segments.at(-1) || '') +
    '#entry-' +
    fileId(ref)
  )
}
function sharedItems(s: ShareView, mounts: MountView[]) {
  const itemLink = ({ ref, kind }: ShareView['items'][number]) => {
    const mount = mounts.find((m) => m.id === ref.mountId)?.label ?? ref.mountId
    const name = ref.segments.at(-1) || mount
    const path = [mount, ...ref.segments.slice(0, -1)].join(' / ')
    return (
      <a class="share-target" href={targetLocation(ref, kind)}>
        {entryBadge(name, kind === 'directory')}
        <span>
          <strong>{name}</strong>
          <small>{ref.segments.length ? path : 'Storage root'}</small>
        </span>
      </a>
    )
  }
  const [first, ...rest] = s.items
  if (!first) return <span class="quiet">Item unavailable</span>
  return (
    <div class="share-items">
      {itemLink(first)}
      {rest.length ? (
        <details>
          <summary>
            {rest.length} more {rest.length === 1 ? 'item' : 'items'}
          </summary>
          {rest.map(itemLink)}
        </details>
      ) : null}
    </div>
  )
}
export async function renderShares(
  page: Shell & { shares: ShareView[]; owners?: ShareOwner[] },
) {
  const ownerNames = new Map(
    page.owners?.map((owner) => [owner.id, owner.username]),
  )
  const body = (
    <section>
      {page.shares.length ? (
        <p class="folder-summary">
          {page.shares.length} {page.shares.length === 1 ? 'link' : 'links'}
        </p>
      ) : null}
      {page.shares.length ? (
        <div class="share-list" data-link-directory>
          {linkSearch()}
          {noMatchingLinks()}
          <div class="batch-share-tools" hidden>
            <span data-share-total></span>
            <button data-share-batch="disable">Disable selected</button>
            <button data-share-batch="revoke">Revoke selected</button>
          </div>
          <div class="share-columns" aria-hidden="true">
            <span>Shared items</span>
            <span>Who can use it</span>
          </div>
          {page.shares.map((s) => (
            <article
              class="share-record"
              data-purpose={s.targetType === 'request' ? 'request' : 'download'}
              data-link-state={
                s.status === 'Active' || s.status === 'Expires soon'
                  ? 'active'
                  : 'inactive'
              }
              id={'share-' + s.id}
              tabindex={-1}
              data-share-record={JSON.stringify({
                id: s.id,
                alias: s.alias,
                enabled: s.enabled,
                ownerId: s.ownerId,
                targets: s.targets,
                access: s.access,
                mode: s.mode,
                kind: s.kind,
                expiresAt: s.expiresAt,
                maxBytes: s.maxBytes,
                maxDownloads: s.maxDownloads,
                bytesPerSecond: s.bytesPerSecond,
                latestAtPath: s.latestAtPath,
              })}
            >
              <input
                type="checkbox"
                data-share-select
                value={s.id}
                aria-label={'Select /' + s.alias}
              />
              {sharedItems(s, page.mounts)}
              <div class="share-info">
                <div class="share-alias">
                  <strong>
                    {s.targetType === 'request'
                      ? 'File request'
                      : s.targetType === 'folder'
                        ? 'Shared folder'
                        : 'Download link'}
                  </strong>
                  <span class="share-status" data-status={s.status}>
                    {s.status}
                  </span>
                </div>
                <p>{accessLabel[s.access]}</p>
                <small>
                  {s.expiresAt
                    ? 'Expires ' + dateLabel(s.expiresAt)
                    : 'No expiry'}
                  {s.targetType === 'file'
                    ? s.mode === 'direct'
                      ? ' · Downloads immediately'
                      : ' · Opens a download page'
                    : ''}
                  {s.maxDownloads
                    ? ' · ' +
                      s.maxDownloads +
                      (s.maxDownloads === 1
                        ? ' download allowed'
                        : ' downloads allowed')
                    : ''}
                  {s.maxBytes
                    ? ' · ' + sizeLabel(s.maxBytes) + ' upload limit'
                    : ''}
                  {page.owners && s.ownerId !== page.user.id
                    ? ' · ' +
                      (ownerNames.has(s.ownerId)
                        ? 'Owned by ' + ownerNames.get(s.ownerId)
                        : 'Owner unavailable')
                    : ''}
                </small>
                <small class="link-address">/{s.alias}</small>
              </div>
              <div class="share-commands">
                {s.enabled ? (
                  <button
                    class="share-copy"
                    type="button"
                    disabled={
                      s.status !== 'Active' && s.status !== 'Expires soon'
                    }
                    data-copy-share
                  >
                    {icon('copy', 15)}Copy link
                  </button>
                ) : (
                  <button type="button" data-toggle-share>
                    {icon('share', 15)}Turn link on
                  </button>
                )}
                <button
                  type="button"
                  class="manage-link"
                  data-manage-id={s.id}
                  aria-haspopup="dialog"
                  aria-label={'Manage /' + s.alias}
                >
                  {icon('settings', 15)}Manage
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        empty(
          'No shared links yet',
          'Choose a file and select Share. Its link will appear here.',
          'share',
          <a class="button primary" href="/_/files">
            Choose a file {icon('arrow', 16)}
          </a>,
        )
      )}
      {shareEditor(page.csrf, page.mounts, page.owners)}
      {shareResult()}
      {dialog('share-history', 'Link history', <div data-history-list></div>)}
      {confirmDialog()}
    </section>
  )
  return documentPage(
    'Shared links',
    appShell(page, 'shares', 'Shared links', body),
    page.csrf,
    200,
    page.brand,
    page.theme,
  )
}
export function confirmDialog() {
  return dialog(
    'confirmation',
    'Confirm action',
    <form method="dialog">
      <p data-confirm-text></p>
      <div class="dialog-actions">
        <button value="cancel">Cancel</button>
        <button value="confirm" class="danger-button">
          Confirm
        </button>
      </div>
    </form>,
  )
}
type TrashView = {
  id: string
  ref?: ResourceRef
  original?: ResourceRef
  name?: string
  deletedAt?: string | number
  originalPath?: string
}
export async function renderTrash(page: Shell & { items: TrashView[] }) {
  const body = page.items.length ? (
    <div class="records">
      {page.items.map((item) => {
        const ref = item.ref || item.original
        const name = item.name || ref?.segments.at(-1) || 'Deleted item'
        return (
          <article>
            {entryBadge(name)}
            <div class="record-name">
              <strong>{name}</strong>
              <small>
                {ref ? '/' + ref.segments.join('/') : item.originalPath || ''}
                {item.deletedAt ? ' · ' + dateLabel(item.deletedAt) : ''}
              </small>
            </div>
            <div class="record-actions">
              <button data-trash-id={item.id} data-trash-op="restore">
                Restore
              </button>
              <button
                data-trash-id={item.id}
                data-trash-op="purge"
                class="danger-text"
              >
                Delete permanently
              </button>
            </div>
          </article>
        )
      })}
    </div>
  ) : (
    empty(
      'Trash is empty',
      'Items moved to trash can be restored here.',
      'trash',
    )
  )
  return documentPage(
    'Trash',
    appShell(
      page,
      'trash',
      'Trash',
      <>
        {body}
        {confirmDialog()}
      </>,
    ),
    page.csrf,
    200,
    page.brand,
    page.theme,
  )
}
