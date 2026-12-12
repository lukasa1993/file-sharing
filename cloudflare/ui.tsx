/** @jsxImportSource remix/component */
import { workspaceAssetPath } from '../app/ui/workspace-assets.ts'
import { renderToString } from 'remix/component/server'
import {
  appShell,
  authLayout,
  dateLabel,
  documentPage,
  empty,
  entryLabel,
  fileLinkList,
  fileLinksDialog,
  fileTypeLabel,
  rowShare,
  icon,
  sharingDesk,
  linkSearch,
  noMatchingLinks,
  signedOut,
  sizeLabel,
} from '../app/ui/base'
import { defaultBrand } from '../app/contracts'
import type { OwnerShare } from '../shared/shares'
import type { FileInfo } from '../shared/transfers'
import type { CloudUser } from './identity.ts'
import { cloudLimits } from './catalog.ts'

export function nextPage(value: string | null) {
  if (
    value &&
    (/^\/_(?:\/(?:files|shares|account|admin))$/.test(value) ||
      /^\/(?:s|r)\/[a-z0-9][a-z0-9_-]{0,63}$/.test(value))
  )
    return value
  return '/_/files'
}

export async function renderActivation(
  next: string,
  email = '',
  error = '',
  status = 200,
) {
  const title = email ? 'Verify your email' : 'Activate account'
  return documentPage(
    title,
    signedOut(
      defaultBrand,
      authLayout(
        <>
          <h1>{title}</h1>
          <p>
            {email
              ? 'Enter the code sent to ' +
                email +
                ' and choose a password to use when you sign in.'
              : 'Verify your email once to set up password sign-in.'}
          </p>
          <form
            method="post"
            action={email ? '/activate/verify' : '/activate'}
            data-rmx-document
          >
            <input type="hidden" name="next" value={next} />
            {email ? (
              <>
                <input type="hidden" name="email" value={email} />
                <label>
                  Verification code
                  <input
                    type="text"
                    name="code"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    pattern="[0-9]{8}"
                    maxlength={8}
                    aria-describedby="code-hint"
                    required
                  />
                </label>
                <small id="code-hint">
                  Enter the 8-digit code from your email.
                </small>
                <label>
                  Choose a password
                  <input
                    type="password"
                    name="password"
                    autocomplete="new-password"
                    minlength={12}
                    aria-describedby="password-hint"
                    required
                  />
                </label>
                <small id="password-hint">Use at least 12 characters.</small>
              </>
            ) : (
              <label>
                Email address
                <input
                  type="email"
                  name="email"
                  autocomplete="email"
                  maxlength={254}
                  required
                />
              </label>
            )}
            {error ? (
              <p class="error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" class="primary">
              {email ? 'Verify email' : 'Send verification code'}{' '}
              {icon('arrow', 17)}
            </button>
          </form>
          {email ? (
            <form method="post" action="/activate" data-rmx-document>
              <input type="hidden" name="next" value={next} />
              <input type="hidden" name="email" value={email} />
              <button type="submit">Resend code</button>
            </form>
          ) : null}
          <p>
            <a
              href={'/login?' + new URLSearchParams({ next })}
              data-rmx-document
            >
              Back to sign in
            </a>
          </p>
        </>,
      ),
      true,
    ),
    '',
    status,
    defaultBrand,
    'system',
    { script: null },
  )
}

function filePicker(label: string) {
  return (
    <label class="button primary cloud-picker">
      {label === 'Upload files' ? icon('upload') : null}
      {label}
      <input type="file" multiple aria-label="Choose files" id="picker" />
    </label>
  )
}

function transferList() {
  return (
    <ul
      id="uploads"
      class="cloud-rows inline-transfers"
      aria-label="Upload progress"
    ></ul>
  )
}

function picker() {
  return (
    <>
      <div class="upload-drop" id="drop">
        {filePicker('Choose files')}
        <p class="meta">Or drop files here</p>
      </div>
      {transferList()}
    </>
  )
}

function linkDialogs() {
  return (
    <>
      {fileLinksDialog()}
      <dialog
        id="cloud-file-actions"
        aria-labelledby="cloud-file-actions-title"
      >
        <header class="dialog-head">
          <h2 id="cloud-file-actions-title">File actions</h2>
          <button
            type="button"
            aria-label="Close file actions"
            data-close-file-actions
          >
            {icon('close', 16)}
          </button>
        </header>
        <p class="link-file-name" data-cloud-action-name></p>
        <div class="dialog-actions">
          <a class="button" data-action-download download>
            Download
          </a>
          <button class="danger-text" type="button" data-file-delete>
            Delete
          </button>
        </div>
      </dialog>
      <dialog id="editor" aria-labelledby="editor-title">
        <form id="link-form" class="cloud-form">
          <header class="dialog-head">
            <h2 id="editor-title">Share file</h2>
            <button type="button" data-cloud-close>
              Close
            </button>
          </header>
          <p id="editor-context"></p>
          <div id="access-field">
            <label>
              Who can download
              <select id="access">
                <option value="public">Anyone with the link</option>
                <option value="verified">People with a verified email</option>
                <option value="password">People with the password</option>
              </select>
            </label>
          </div>
          <div id="password-field" hidden>
            <label>
              Link password
              <input
                id="share-password"
                type="password"
                autocomplete="new-password"
                maxlength={128}
              />
            </label>
          </div>
          <details>
            <summary>Link options</summary>
            <label>
              Custom link name (optional)
              <input
                id="alias"
                autocomplete="off"
                spellcheck={false}
                placeholder="design-review"
              />
            </label>
            <label>
              Link expires
              <select id="expiration">
                <option value="">Use default expiry</option>
                <option value="1">In 1 hour</option>
                <option value="24">In 1 day</option>
                <option value="168">In 7 days</option>
              </select>
            </label>
          </details>
          <p id="editor-error" class="error" role="alert" hidden></p>
          <button type="submit" class="primary" id="create-link">
            Create link
          </button>
        </form>
        <div id="link-result" class="cloud-form" hidden>
          <header class="dialog-head">
            <h2 id="ready-title">Link ready</h2>
            <button type="button" data-cloud-close>
              Close
            </button>
          </header>
          <label>
            Share this link
            <input id="created-url" type="url" readOnly />
          </label>
          <div class="actions">
            <button class="primary" id="copy-created" type="button">
              Copy link
            </button>
            <a class="button" id="open-created">
              Open link
            </a>
          </div>
          <p class="result-audience" id="ready-access"></p>
          <p role="status" id="copy-status"></p>
        </div>
      </dialog>
      <dialog id="confirm" aria-labelledby="confirm-title">
        <form method="dialog" class="cloud-form">
          <h2 id="confirm-title">Stop sharing this link?</h2>
          <p id="confirm-help"></p>
          <p id="confirm-error" class="error" role="alert" hidden></p>
          <div class="actions">
            <button type="button" id="confirm-action" class="danger">
              Stop sharing
            </button>
            <button value="cancel">Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

function feedback(loading = false) {
  return (
    <>
      <p id="feedback" class="error" role="alert" hidden></p>
      <button type="button" id="retry-open" hidden>
        Try again
      </button>
      <p id="notice" role="status"></p>
      {loading ? (
        <p id="loading" role="status">
          Opening…
        </p>
      ) : null}
    </>
  )
}

export async function renderUploadRequest(
  alias: string,
  error?: { status: number; message: string },
) {
  return documentPage(
    'Upload request',
    signedOut(
      defaultBrand,
      <div data-cloud-page="request" data-alias={alias}>
        <section class="share-card">
          <h1>Upload request</h1>
          {error ? (
            <p role="alert" class="error">
              {error.message}
            </p>
          ) : (
            <>
              <p>
                Choose the files you want to send. Other people using this link
                can’t see them.
              </p>
              {picker()}
              {feedback()}
            </>
          )}
        </section>
      </div>,
    ),
    '',
    error?.status ?? 200,
    defaultBrand,
    'system',
    error
      ? { script: null }
      : {
          script: workspaceAssetPath + 'cloud.js',
          stylesheet: workspaceAssetPath + 'cloud.css',
        },
  )
}

export type CloudPage = 'home' | 'shares' | 'admin' | 'account' | 'share'

export type CloudFilePage = { files: FileInfo[]; nextCursor: string | null }
export type CloudLibrary = CloudFilePage & { shares: OwnerShare[] }

const shareAccess = {
  public: 'Anyone with the link',
  verified: 'Verified email required',
  password: 'Password required',
}

function linkStatus(link: OwnerShare, now: number) {
  if (link.revoked) return 'Withdrawn'
  if (link.expiresAt && link.expiresAt <= now) return 'Expired'
  if (link.unavailable) return 'File unavailable'
  return 'Active'
}

function fileLinks(
  name: string,
  links: OwnerShare[] | undefined,
  now: number,
  manage = false,
) {
  return fileLinkList(
    name,
    (links ?? []).map((link) => ({
      path: link.href,
      id: link.id,
      cloud: true,
      purpose: link.kind === 'request' ? 'File request' : 'Download link',
      expires: link.expiresAt
        ? 'Expires ' + dateLabel(link.expiresAt)
        : 'No expiry',
      audience: shareAccess[link.access],
      status: linkStatus(link, now),
    })),
    false,
    manage,
  )
}

function fileRows({ files, nextCursor, shares }: CloudLibrary) {
  const linksByFile = new Map<string, OwnerShare[]>()
  for (const link of shares) {
    if (!link.fileId) continue
    const links = linksByFile.get(link.fileId) ?? []
    links.push(link)
    linksByFile.set(link.fileId, links)
  }
  const now = Date.now()
  return (
    <ul
      class="cloud-rows file-table"
      id="files"
      data-next-cursor={nextCursor}
      hidden={!files.length}
    >
      {files.map((file) => (
        <li
          class="file-row cloud-row cloud-file-row"
          id={'file-' + file.id}
          tabindex={-1}
          data-file={file.id}
          data-name={file.name}
        >
          <div class="entry-identity">
            <a
              class="entry-name"
              href={
                '/api/transfers/files/' +
                encodeURIComponent(file.id) +
                '/download'
              }
              download={file.name}
              title={'Download ' + file.name}
            >
              {entryLabel(file.name)}
            </a>
            <small class="file-subtitle">
              {fileTypeLabel(file.name)}
              <span class="compact-file-meta">
                {' '}
                · {sizeLabel(file.size)}
                {file.expiresAt
                  ? ' · Expires ' + dateLabel(file.expiresAt)
                  : ''}
              </span>
            </small>
          </div>
          <span class="entry-size">
            {sizeLabel(file.size)}
            {file.expiresAt ? (
              <small class="file-expiry">
                Expires {dateLabel(file.expiresAt)}
              </small>
            ) : null}
          </span>
          <div class="row-sharing">
            {fileLinks(file.name, linksByFile.get(file.id), now)}
          </div>
          <div class="actions entry-actions">
            {rowShare(file.name, file.id)}
            <a
              class="row-download"
              href={
                '/api/transfers/files/' +
                encodeURIComponent(file.id) +
                '/download'
              }
              download={file.name}
              title={'Download ' + file.name}
              aria-label={'Download ' + file.name}
            >
              {icon('download', 17)}
            </a>
            <button
              type="button"
              class="icon-btn file-options"
              aria-haspopup="dialog"
              aria-label={'More actions for ' + file.name}
              data-file-actions
            >
              {icon('dots', 18)}
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}

function shareRows(library: CloudLibrary) {
  const names = new Map(library.files.map((file) => [file.id, file.name]))
  const now = Date.now()
  return (
    <section
      id="shared-links"
      class="cloud-links"
      aria-label="Shared links"
      data-link-directory
    >
      {library.shares.length ? linkSearch() : null}
      {noMatchingLinks()}
      {library.shares.length ? (
        <ul class="cloud-rows file-table" id="links">
          {library.shares.map((link) => {
            const status = linkStatus(link, now)
            const fileLocation =
              link.fileId && !link.unavailable
                ? (names.has(link.fileId)
                    ? '/_/files'
                    : '/_/files?' +
                      new URLSearchParams({ focus: link.fileId })) +
                  '#file-' +
                  link.fileId
                : null
            const title =
              link.kind === 'request'
                ? 'Upload request'
                : (link.fileName ??
                  names.get(link.fileId ?? '') ??
                  'File unavailable')
            return (
              <li
                class="file-row cloud-row"
                id={'share-' + link.id}
                tabindex={-1}
                data-link={link.id}
                data-purpose={link.kind === 'request' ? 'request' : 'download'}
                data-link-state={status === 'Active' ? 'active' : 'inactive'}
                data-path={link.href}
              >
                <div class="entry-name">
                  <span class="entry-icon">
                    {icon(link.kind === 'request' ? 'upload' : 'share', 20)}
                  </span>
                  <span>
                    <span class="cloud-link-title">
                      {fileLocation ? (
                        <a href={fileLocation}>{title}</a>
                      ) : (
                        title
                      )}
                    </span>
                    <small class="meta">
                      {[
                        shareAccess[link.access],
                        status === 'Expired' ? '' : status,
                        link.expiresAt
                          ? (link.expiresAt <= now ? 'Expired ' : 'Expires ') +
                            dateLabel(link.expiresAt)
                          : 'No expiry',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                    <small class="meta cloud-path" title={link.href}>
                      {link.href}
                    </small>
                  </span>
                </div>
                {!link.revoked ? (
                  <div class="actions">
                    {status === 'Active' ? (
                      <>
                        <a class="button" href={link.href}>
                          Open
                        </a>
                        <button type="button" data-link-copy>
                          Copy link
                        </button>
                      </>
                    ) : null}
                    {fileLinks(title, [link], now, true)}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : (
        empty(
          'No shared links yet',
          'Share a file or create an upload request.',
          'share',
          <a class="button primary" href="/_/files">
            Choose a file {icon('arrow', 16)}
          </a>,
        )
      )}
    </section>
  )
}

function fileContents(library: CloudLibrary) {
  return (
    <div id="file-contents">
      {library.files.length ? (
        <div class="cloud-file-head" aria-hidden="true">
          <span>Name</span>
          <span>Sharing</span>
          <span>Size</span>
          <span>Actions</span>
        </div>
      ) : (
        empty(
          'No files yet',
          'Upload files to store them here and share them by link.',
        )
      )}
      {fileRows(library)}
    </div>
  )
}

export async function renderCloudLibrary(
  library: CloudLibrary,
  standalone: boolean,
  more: boolean,
) {
  const html = await renderToString(
    more
      ? fileRows(library)
      : standalone
        ? shareRows(library)
        : fileContents(library),
  )
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export async function renderCloudPage(
  kind: CloudPage,
  alias = '',
  user?: CloudUser,
  library?: CloudLibrary,
) {
  const heading =
    kind === 'home'
      ? 'Your files'
      : kind === 'shares'
        ? 'Shared links'
        : kind === 'admin'
          ? 'Administration'
          : kind === 'account'
            ? 'Account'
            : 'Shared file'
  const assets = {
    script: workspaceAssetPath + 'cloud.js',
    stylesheet: workspaceAssetPath + 'cloud.css',
  }
  if (kind === 'share') {
    return documentPage(
      heading,
      signedOut(
        defaultBrand,
        <div data-cloud-page={kind} data-alias={alias}>
          {feedback(true)}
          <section id="recipient" class="share-card" hidden>
            <span class="share-marker">{icon('share', 16)}Shared with you</span>
            <h1 id="recipient-title">{heading}</h1>
            <p id="recipient-description"></p>
            {
              <>
                <div id="download-area" hidden>
                  <a class="button primary" id="download">
                    {icon('download')}Download file
                  </a>
                </div>
                <form id="unlock" method="post" hidden>
                  <label>
                    Link password
                    <input
                      type="password"
                      name="password"
                      autocomplete="current-password"
                      required
                    />
                  </label>
                  <button type="submit" class="primary">
                    {icon('lock', 16)}Download file
                  </button>
                </form>
              </>
            }
          </section>
        </div>,
      ),
      '',
      200,
      defaultBrand,
      'system',
      assets,
    )
  }
  if (!user) throw new Error('Cloud workspace requires a session.')
  const requestButton = (
    <button type="button" id="new-request">
      Request files{icon('arrow', 16)}
    </button>
  )
  const tools = library && kind === 'shares' ? requestButton : undefined
  return documentPage(
    heading,
    appShell(
      {
        user: { id: user.id, username: user.email, admin: user.admin === true },
        csrf: '',
        mounts: [],
        profile: 'cloudflare',
      },
      kind === 'home' ? 'files' : kind,
      heading,
      <div data-cloud-page={kind}>
        {feedback()}
        {library ? (
          <div id="cloud-library">
            {kind === 'home' ? (
              <div class="library-layout">
                <div class="cloud-directory" id="drop">
                  {sharingDesk(
                    filePicker('Upload files'),
                    'cloud',
                    true,
                    'Get a link people can use to send you files after verifying their email.',
                  )}
                  <section aria-label="Files">
                    {transferList()}
                    <div class="library-title">
                      <h2>Saved files</h2>
                      {!user.admin ? <span>Kept for 30 days</span> : null}
                    </div>
                    {fileContents(library)}
                    <button
                      id="more-files"
                      type="button"
                      hidden={!library.nextCursor}
                    >
                      Load more files
                    </button>
                  </section>
                </div>
              </div>
            ) : (
              shareRows(library)
            )}
            {linkDialogs()}
          </div>
        ) : kind === 'admin' ? (
          <>
            <h2>Storage limits</h2>
            <dl class="profile">
              <dt>Member file size limit</dt>
              <dd>{sizeLabel(cloudLimits.maxFileBytes)} per file</dd>
              <dt>Member file retention</dt>
              <dd>30 days</dd>
              <dt>Administrator uploads</dt>
              <dd>No application quota or file expiry</dd>
            </dl>
          </>
        ) : (
          <>
            <h2>Profile</h2>
            <dl class="profile">
              <dt>Email address</dt>
              <dd>{user.email}</dd>
              <dt>Role</dt>
              <dd>{user.admin ? 'Administrator' : 'Member'}</dd>
            </dl>
            <button id="logout" type="button">
              {icon('exit')}Sign out
            </button>
          </>
        )}
      </div>,
      tools,
    ),
    '',
    200,
    defaultBrand,
    'system',
    assets,
  )
}
