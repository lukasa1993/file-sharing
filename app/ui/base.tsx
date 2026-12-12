/** @jsxImportSource remix/component */
import {
  workspaceAssetDirectory,
  workspaceAssetPath,
} from './workspace-assets.ts'
import type { RemixNode } from 'remix/component'
import { renderToString } from 'remix/component/server'
import { defaultBrand, type ResourceRef, type User } from '../contracts'
import { workspaceStylesheetHref } from './stylesheet'

export type MountView = {
  id: string
  label: string
  readOnly?: boolean
  available?: boolean
}
export type Shell = {
  user: User
  csrf: string
  mounts: MountView[]
  home?: ResourceRef | null
  entryPoints?: ResourceRef[]
  brand?: string
  theme?: string
  sort?: string
  view?: string
  profile?: 'cloudflare'
}
export type Nav = 'files' | 'shares' | 'trash' | 'admin' | 'account'
const paths = {
  folder:
    'M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  file: 'M6 3h8l4 4v14H6z M14 3v5h4 M9 13h6 M9 16h4',
  image: 'M3 4h18v16H3z M4 17l5-5 4 4 3-3 4 4 M15 8h.01',
  music:
    'M8 18V6l11-2v12 M8 17c-4-2-7 3-3 4 2 .5 3-1 3-3 M19 15c-4-2-7 3-3 4 2 .5 3-1 3-3',
  film: 'M3 5h18v14H3z M3 9h18 M7 5l3 4 M14 5l3 4 M10 12l4 2-4 2z',
  sheet: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8v5H8z M8 14.5h8 M11 12v5',
  archive: 'M3 4h18v5H3z M5 9v11h14V9 M9 13h6',
  code: 'm8 7-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16',
  storage: 'M4 6h16l2 12H2z M4 14h16 M16 16h2',
  share:
    'M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2 M14 11a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2',
  trash: 'M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
  settings: 'M3 6h5m4 0h9 M3 12h10m4 0h4 M3 18h2m4 0h12 M8 3v6 M14 9v6 M6 15v6',
  search: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0 M15 15l6 6',
  upload: 'M12 16V3 M7 8l5-5 5 5 M4 16v4h16v-4',
  download: 'M12 3v13 M7 11l5 5 5-5 M4 16v4h16v-4',
  plus: 'M12 5v14 M5 12h14',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  dots: 'M4 12h1 M11 12h1 M18 12h1',
  arrow: 'M4 12h15 M13 6l6 6-6 6',
  chevron: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  close: 'm6 6 12 12 M18 6 6 18',
  list: 'M4 6h2m3 0h11 M4 12h2m3 0h11 M4 18h2m3 0h11',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  refresh:
    'M20 10a8 8 0 0 0-14-5L3 8 M3 3v5h5 M4 14a8 8 0 0 0 14 5l3-3 M21 21v-5h-5',
  transfer: 'M6 3v16m-4-4 4 4 4-4 M18 21V5m-4 4 4-4 4 4',
  copy: 'M8 8h12v13H8z M4 16H3V3h12v1',
  star: 'm12 3 3 6 6 1-4.5 4.7 1 6.3-5.5-3-5.5 3 1-6.3L3 10l6-1z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v5 M12 7h.01',
  exit: 'M10 4H4v16h6 M9 12h12m-5-5 5 5-5 5',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
} as const
export type Glyph = keyof typeof paths
export function icon(name: Glyph, size = 18) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.65"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function brandmark() {
  return (
    <img
      class="brandmark"
      src="/assets/workspace-icon"
      width="31"
      height="31"
      alt=""
    />
  )
}
export function sizeLabel(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—'
  if (value < 1024) return value + ' B'
  const units = ['KB', 'MB', 'GB', 'TB', 'PB']
  let i = 0,
    size = value / 1024
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024
    i++
  }
  return (
    size.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' ' + units[i]
  )
}
export function dateLabel(value: string | number) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}
export function refUrl(path: string, ref: ResourceRef) {
  const search = new URLSearchParams({
    mount: ref.mountId,
    path: ref.segments.join('/'),
  })
  return path + '?' + search
}
export function fileGlyph(name: string, directory = false): Glyph {
  if (directory) return 'folder'
  const ext = name.split('.').at(-1)?.toLowerCase()
  if (
    ext &&
    [
      'jpg',
      'jpeg',
      'png',
      'gif',
      'webp',
      'bmp',
      'avif',
      'heic',
      'svg',
    ].includes(ext)
  )
    return 'image'
  if (ext && ['mp4', 'webm', 'mov', 'mkv'].includes(ext)) return 'film'
  if (ext && ['mp3', 'wav', 'm4a', 'ogg', 'flac'].includes(ext)) return 'music'
  if (ext && ['zip', 'gz', 'tar', '7z'].includes(ext)) return 'archive'
  if (ext && ['ts', 'js', 'json', 'html', 'css', 'sh', 'py'].includes(ext))
    return 'code'
  if (ext && ['csv', 'xlsx', 'xls', 'ods'].includes(ext)) return 'sheet'
  return 'file'
}
export function csrfField(value: string) {
  return <input type="hidden" name="csrf" value={value} />
}
export async function documentPage(
  title: string,
  body: RemixNode,
  csrf = '',
  status = 200,
  brand = defaultBrand,
  theme = 'system',
  assets: { script?: string | null; stylesheet?: string } = {},
) {
  const html = await renderToString(
    <html lang="en" data-theme={theme}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <meta name="csrf-token" content={csrf} />
        <title>{title + ' · ' + brand}</title>
        <link rel="icon" href="/assets/workspace-icon" />
        <link
          rel="stylesheet"
          href={
            workspaceStylesheetHref + '?workspace=' + workspaceAssetDirectory
          }
        />
        {assets.stylesheet ? (
          <link rel="stylesheet" href={assets.stylesheet} />
        ) : null}
        {assets.script !== null ? (
          <script
            type="module"
            src={assets.script ?? workspaceAssetPath + 'files.js'}
          ></script>
        ) : null}
      </head>
      <body>
        {body}
        <div id="live-message" role="status" aria-live="polite"></div>
      </body>
    </html>,
  )
  return new Response(html.startsWith('<!') ? html : '<!doctype html>' + html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
const sections = [
  ['files', 'folder', 'All files', '/_/files'],
  ['shares', 'share', 'Shared links', '/_/shares'],
  ['trash', 'trash', 'Trash', '/_/trash'],
] as const
function folderBranch(
  ref: ResourceRef,
  label: string,
  glyph: 'storage' | 'lock' | 'folder',
  id: string,
  available = true,
) {
  return (
    <div class="folder-branch">
      <div class="folder-node">
        <a href={refUrl('/_/files', ref)} class="nav-item">
          {icon(glyph)}
          <span>{label}</span>
          {!available ? (
            <span class="warning-dot" title="Unavailable"></span>
          ) : null}
        </a>
        {available ? (
          <button
            type="button"
            class="folder-toggle"
            data-folders={JSON.stringify(ref)}
            aria-label={'Folders in ' + label}
            aria-expanded="false"
            aria-controls={id}
          >
            <span aria-hidden="true">›</span>
          </button>
        ) : null}
      </div>
      <ul class="folder-children" id={id} hidden></ul>
    </div>
  )
}
export function appShell(
  shell: Shell,
  current: Nav,
  heading: string,
  content: RemixNode,
  tools?: RemixNode,
  crumb?: RemixNode,
) {
  const root = shell.brand || defaultBrand
  const cloud = shell.profile === 'cloudflare'
  return (
    <div class="app" data-section={current} data-account={shell.user.id}>
      <a class="skip" href="#workspace">
        Skip to workspace
      </a>
      <aside class="rail" id="navigation" aria-label="Sidebar">
        <a href="/_/files" class="brand">
          {brandmark()}
          <span>{root}</span>
        </a>
        <button
          class="drawer-close icon-btn"
          type="button"
          data-close-navigation
          aria-label="Close menu"
        >
          {icon('close')}
        </button>
        <nav aria-label="More options">
          <span class="section-title">Workspace</span>
          {sections
            .filter(([id]) => !cloud || id !== 'trash')
            .map(([id, glyph, label, href]) => (
              <a
                href={href}
                class={'nav-item' + (current === id ? ' current' : '')}
                aria-current={current === id ? 'page' : undefined}
              >
                {icon(glyph)}
                {label}
              </a>
            ))}
          <button class="nav-item" type="button" data-open="transfers">
            {icon('transfer')}Transfers
            <span class="count" data-queue-count hidden></span>
          </button>
          {!cloud ? (
            <>
              <button class="nav-item" type="button" data-open="favorites">
                {icon('star')}Favorites
              </button>
              <button class="nav-item" type="button" data-open="recent">
                {icon('clock')}Recent
              </button>
            </>
          ) : null}
        </nav>
        {!cloud ? (
          <nav aria-label="Storage">
            <span class="section-title">Storage</span>
            {shell.home
              ? folderBranch(shell.home, 'Private home', 'lock', 'home-folders')
              : null}
            {shell.entryPoints?.map((ref, index) =>
              folderBranch(
                ref,
                ref.segments.at(-1) || ref.mountId,
                'folder',
                'granted-folders-' + index,
              ),
            )}
            {shell.mounts.map((m) =>
              folderBranch(
                { mountId: m.id, segments: [] },
                m.label,
                'storage',
                'folders-' + m.id,
                m.available !== false,
              ),
            )}
          </nav>
        ) : null}
        <div class="rail-foot">
          {!cloud ? (
            <button type="button" class="nav-item" data-open="preferences">
              {icon('settings', 17)}Display preferences
            </button>
          ) : null}
          {shell.user.admin ? (
            <a
              class={'nav-item' + (current === 'admin' ? ' current' : '')}
              aria-current={current === 'admin' ? 'page' : undefined}
              href="/_/admin"
            >
              {icon('settings')}Administration
            </a>
          ) : null}
          <a
            href="/_/account"
            class="account"
            aria-current={current === 'account' ? 'page' : undefined}
          >
            <span class="avatar">
              {shell.user.username.slice(0, 2).toUpperCase()}
            </span>
            <span>
              <strong>{shell.user.username}</strong>
              <small>
                {shell.user.admin ? 'Administrator' : 'Account settings'}
              </small>
            </span>
            {icon('chevron', 14)}
          </a>
        </div>
      </aside>
      <button
        class="drawer-shade"
        type="button"
        tabindex={-1}
        aria-label="Dismiss menu"
        data-close-navigation
      ></button>
      <div class="work">
        <header class="topbar masthead">
          <div class="masthead-inner">
            <a class="brand masthead-brand" href="/_/files" aria-label={root}>
              {brandmark()}
              <span>{root}</span>
            </a>
            <nav class="primary-pages" aria-label="Workspace">
              <a
                href="/_/files"
                aria-current={current === 'files' ? 'page' : undefined}
              >
                Files
              </a>
              <a
                href="/_/shares"
                aria-current={current === 'shares' ? 'page' : undefined}
              >
                Shared links
              </a>
            </nav>
            <button
              type="button"
              class="nav-toggle"
              data-navigation
              aria-controls="navigation"
              aria-label="Menu"
              aria-expanded="false"
            >
              {icon('menu', 19)}
              <span>Menu</span>
            </button>
            <a
              class="masthead-account"
              href="/_/account"
              aria-label={'Account for ' + shell.user.username}
              aria-current={current === 'account' ? 'page' : undefined}
              title={shell.user.username}
            >
              {shell.user.username.slice(0, 2).toUpperCase()}
            </a>
          </div>
        </header>
        <main id="workspace" tabindex={-1}>
          {crumb ? <div class="page-path">{crumb}</div> : null}
          <div class="page-heading">
            <h1>{heading}</h1>
            {tools ? <div class="actions">{tools}</div> : null}
          </div>
          {content}
        </main>
      </div>
      {dialog(
        'transfers',
        'Transfers',
        <div data-transfer-list>
          <p class="quiet">No transfers in this session.</p>
        </div>,
      )}
      {dialog(
        'favorites',
        'Favorites',
        <div data-saved-list="favorites"></div>,
      )}
      {dialog(
        'recent',
        'Recently opened',
        <div data-saved-list="recent"></div>,
      )}
      {dialog(
        'preferences',
        'Display preferences',
        <div class="preferences-form">
          <label>
            Appearance
            <select data-theme-picker>
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Sort files by
            <select data-sort-picker>
              <option value="name">Name</option>
              <option value="name-desc">Name (descending)</option>
              <option value="type">Type</option>
              <option value="size">Size</option>
              <option value="size-desc">Size (largest first)</option>
              <option value="mtime-desc">Recently modified</option>
            </select>
          </label>
          <label>
            When uploads have the same name
            <select data-upload-conflict>
              <option value="reject">Stop and report</option>
              <option value="rename">Keep both</option>
              <option value="skip">Skip</option>
              <option value="overwrite">Replace existing file</option>
            </select>
          </label>
        </div>,
      )}
    </div>
  )
}
export function sharingDesk(
  upload: RemixNode,
  request: 'folder' | 'cloud' | null,
  canShare: boolean,
  requestHelp: string,
) {
  return (
    <section class="sharing-desk" aria-label="Send and receive files">
      <div class="send-file">
        <div class="task-text">
          <h2>{canShare ? 'Send a file' : 'Add files'}</h2>
          <p>
            {canShare
              ? 'Add your file, then choose who can open its link.'
              : 'Choose files from your device to add to this folder.'}
          </p>
        </div>
        {upload}
      </div>
      {request ? (
        <button
          type="button"
          class="request-file"
          id={request === 'cloud' ? 'new-request' : undefined}
          data-request-folder={request === 'folder' ? true : undefined}
          aria-label="Request files"
        >
          <span class="task-icon">{icon('download', 23)}</span>
          <span class="task-text">
            <strong>Request files</strong>
            <span>{requestHelp}</span>
          </span>
          {icon('arrow', 18)}
        </button>
      ) : null}
    </section>
  )
}
export type FileLink = {
  id: string
  path: string
  audience: string
  status: string
  purpose?: string
  expires?: string
  cloud?: boolean
}
export function fileLinkList(
  name: string,
  links: FileLink[],
  folder = false,
  manage = false,
) {
  const first = links[0]
  if (!first)
    return folder ? null : <span class="no-file-links">No shared links</span>
  const active = links.filter(
    (link) => link.status === 'Active' || link.status === 'Expires soon',
  )
  const audiences = [...new Set(active.map((link) => link.audience))]
  const summary =
    active.length === 0
      ? 'None active'
      : active.length < links.length
        ? active.length + ' active'
        : audiences.length === 1
          ? audiences[0]
          : 'Different audiences'
  return (
    <div class="file-sharing-cell">
      <button
        type="button"
        class="file-link-trigger"
        data-file-links={name}
        aria-haspopup="dialog"
        aria-label={
          manage
            ? 'Manage ' + first.path
            : 'Shared links for ' + name + ' (' + links.length + ')'
        }
      >
        {icon(manage ? 'settings' : 'share', 15)}
        <span>
          {manage
            ? 'Manage'
            : folder
              ? 'Links to this folder (' + links.length + ')'
              : links.length === 1 && first.purpose === 'File request'
                ? '1 file request'
                : links.length +
                  (links.length === 1 ? ' shared link' : ' shared links')}
        </span>
      </button>
      {manage ? null : <small class="sharing-audience">{summary}</small>}
      <template data-link-list>
        <ul class="file-link-list">
          {links.map((link) => {
            const usable = active.includes(link)
            return (
              <li data-link={link.id} data-path={link.path}>
                <div class="file-link-line">
                  <strong>{link.audience}</strong>
                  <span class="share-status" data-status={link.status}>
                    {link.status}
                  </span>
                </div>
                {link.purpose || link.expires ? (
                  <small>
                    {[link.purpose, link.expires].filter(Boolean).join(' · ')}
                  </small>
                ) : null}
                {usable ? (
                  <a
                    class="recipient-address"
                    href={link.path}
                    target="_blank"
                    rel="noopener"
                  >
                    {link.path}
                  </a>
                ) : (
                  <span class="recipient-address">{link.path}</span>
                )}
                <div class="file-link-commands">
                  {usable ? (
                    <button
                      type="button"
                      data-copy-path={link.path}
                      aria-label={'Copy ' + link.path}
                    >
                      {icon('copy', 15)}Copy link
                    </button>
                  ) : null}
                  {link.cloud ? (
                    link.status !== 'Withdrawn' ? (
                      <button type="button" data-link-withdraw>
                        Stop sharing
                      </button>
                    ) : null
                  ) : (
                    <button
                      type="button"
                      data-manage-id={link.id}
                      aria-label={'Manage ' + link.path}
                    >
                      {icon('settings', 15)}Manage
                    </button>
                  )}
                </div>
                <small data-copy-feedback role="status"></small>
              </li>
            )
          })}
        </ul>
      </template>
    </div>
  )
}
export function rowShare(name: string, id: string) {
  const target = 'send-file-' + id
  return (
    <>
      <a
        class="row-share"
        href={'#' + target}
        role="button"
        aria-haspopup="dialog"
        aria-label={'Share ' + name}
        data-share-entry
      >
        {icon('share', 15)}
        <span>Share</span>
      </a>
      <small class="share-opening" data-share-opening id={target} role="status">
        Opening sharing…
      </small>
    </>
  )
}
export function fileLinksDialog() {
  return dialog(
    'item-links',
    'Shared links',
    <div>
      <p class="link-file-name" data-link-file></p>
      <div data-item-links></div>
    </div>,
  )
}
export function fileTypeLabel(name: string, folder = false) {
  if (folder) return 'Folder'
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase()
  if (!ext) return 'File'
  if (['txt', 'md', 'rtf'].includes(ext)) return 'Text document'
  if (ext === 'pdf') return 'PDF document'
  if (['doc', 'docx', 'odt'].includes(ext)) return 'Document'
  const kind = fileGlyph(name)
  const names: Partial<Record<Glyph, string>> = {
    image: 'Image',
    sheet: 'Spreadsheet',
    film: 'Video',
    music: 'Audio',
    archive: 'Archive',
    code: 'Code',
  }
  return names[kind] ?? ext.toUpperCase() + ' file'
}

export function noMatchingLinks() {
  return (
    <div class="no-link-match" data-no-link-match hidden>
      <span role="status">No matching links</span>
      <button type="button" data-reset-links>
        Clear filters
      </button>
    </div>
  )
}
export function linkSearch() {
  return (
    <>
      <div class="link-purpose" role="group" aria-label="Show links by purpose">
        {(
          [
            ['all', 'All links'],
            ['download', 'Downloads'],
            ['request', 'File requests'],
          ] as const
        ).map(([value, label]) => (
          <button
            type="button"
            data-link-purpose={value}
            aria-pressed={value === 'all'}
          >
            {label}
          </button>
        ))}
      </div>
      <div class="link-search">
        <label>
          {icon('search', 18)}
          <input
            type="search"
            data-link-search
            aria-label="Search shared links"
            placeholder="Find a file or link…"
          />
        </label>
        <select data-link-filter aria-label="Link status">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>
    </>
  )
}
export function dialog(id: string, label: string, content: RemixNode) {
  return (
    <dialog id={id} aria-labelledby={id + '-title'}>
      <header class="dialog-head">
        <h2 id={id + '-title'}>{label}</h2>
        <button
          class="icon-btn"
          type="button"
          data-close
          aria-label={'Close ' + label}
        >
          {icon('close')}
        </button>
      </header>
      {content}
    </dialog>
  )
}
export function empty(
  title: string,
  message: string,
  glyph: Glyph = 'folder',
  action?: RemixNode,
) {
  return (
    <div class="empty">
      <span class="empty-icon">{icon(glyph, 20)}</span>
      <div>
        <h2>{title}</h2>
        <p>{message}</p>
        {action}
      </div>
    </div>
  )
}
export function entryBadge(name: string, directory = false, large = false) {
  const glyph = fileGlyph(name, directory)
  return (
    <span
      aria-hidden="true"
      class={'entry-icon ' + glyph + (large ? ' large' : '')}
      data-extension={
        !directory
          ? /\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1]?.toUpperCase()
          : undefined
      }
    >
      {icon(glyph, large ? 30 : 20)}
    </span>
  )
}
export function entryLabel(name: string, directory = false) {
  return (
    <>
      {entryBadge(name, directory)}
      <span>{name}</span>
    </>
  )
}
export function signedOut(brand: string, body: RemixNode, auth = false) {
  return (
    <div class={auth ? 'public-shell public-auth' : 'public-shell'}>
      <header class="public-bar">
        <a class="brand" href="/">
          {brandmark()}
          <span>{brand}</span>
        </a>
      </header>
      <main id="workspace" class="public-main">
        {body}
      </main>
    </div>
  )
}

export function authLayout(body: RemixNode) {
  return (
    <div class="auth-layout">
      <section class="auth-card">
        <div class="auth-mark">{icon('lock', 24)}</div>
        {body}
      </section>
      <aside class="auth-art" aria-hidden="true" />
    </div>
  )
}

export async function renderError({
  status,
  message,
  brand = defaultBrand,
}: {
  status: number
  message: string
  brand?: string
}) {
  return documentPage(
    'Request unavailable',
    signedOut(
      brand,
      <section class="share-card">
        <span class="share-marker">
          {icon('info')}
          {status}
        </span>
        <h1>{status === 404 ? 'Link unavailable' : 'Request unavailable'}</h1>
        <p>
          {status === 404 && message.toLowerCase().includes('share')
            ? 'Ask the person who sent you this link for a new one.'
            : message}
        </p>
        <a href="/" class="button">
          Return to start
        </a>
      </section>,
    ),
    '',
    status,
    brand,
    'system',
    { script: null },
  )
}
