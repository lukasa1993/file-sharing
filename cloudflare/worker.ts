import {
  TransferError,
  controlText,
  maxCompletionBytes,
} from '../shared/transfers.ts'
import { CloudCatalog } from './catalog.ts'
import { CloudIdentity, type CloudAuthEnv, type CloudUser } from './identity.ts'
import { sendCapacityAlert } from './mail.ts'
import { CloudSharing } from './sharing.ts'
import { R2Transfers, type R2Environment } from './r2.ts'
import {
  type CloudFilePage,
  type CloudLibrary,
  nextPage,
  renderActivation,
  renderCloudLibrary,
  renderCloudPage,
  renderUploadRequest,
} from './ui.tsx'
import type { OwnerShare } from '../shared/shares.ts'
import {
  cloudWorkspaceAssets,
  workspaceAssetPath,
} from '../app/ui/workspace-assets.ts'
import { renderError } from '../app/ui/base'
import { renderLogin } from '../app/ui/login.tsx'
import { workspaceStylesheetName } from '../app/ui/stylesheet.ts'
import { cloudApi, type CloudApiServices } from './api.ts'
import { Cause, Context, Effect, Exit, Layer, ManagedRuntime } from 'effect'
import { attempt } from '../app/effects.ts'
import { cleanupFile } from './transfers.ts'

export interface CloudEnvironment extends R2Environment, CloudAuthEnv {
  WORKSPACE: DurableObjectNamespace
  ASSETS: Fetcher
  PUBLIC_ORIGIN: string
}

const retryMs = 60_000

async function readLibrary(
  request: Request,
  env: CloudEnvironment,
  cursor: string | null = null,
): Promise<CloudLibrary> {
  const origin = new URL(request.url).origin
  const store = workspace(env)
  async function read<Data>(path: string): Promise<Data> {
    const response = await store.fetch(
      new Request(origin + path, { headers: request.headers }),
    )
    if (!response.ok) {
      throw new TransferError(
        response.status,
        'Unable to open your library. Try again.',
      )
    }
    return response.json<Data>()
  }
  if (cursor)
    return read<CloudLibrary>(
      '/api/transfers/files?' +
        new URLSearchParams({ cursor, include: 'shares' }),
    )
  const focus = new URL(request.url).searchParams.get('focus')
  const search = focus ? '?' + new URLSearchParams({ focus }) : ''
  const [files, links] = await Promise.all([
    read<CloudFilePage>('/api/transfers/files' + search),
    read<{ shares: OwnerShare[] }>('/api/shares'),
  ])
  return { ...files, shares: links.shares }
}

function errorResponse(error: unknown) {
  if (error instanceof TransferError)
    return Response.json({ error: error.message }, { status: error.status })
  console.error('lshare cloud request failed')
  return Response.json(
    { error: 'Service temporarily unavailable.' },
    { status: 503 },
  )
}

const WorkspaceServices = Context.Service<CloudApiServices>(
  'lshare/cloud/Workspace',
)

function openRuntime(
  state: DurableObjectState,
  env: CloudEnvironment,
  endpoint?: string,
) {
  const layer = Layer.sync(WorkspaceServices, () => {
    const catalog = new CloudCatalog(state.storage)
    const sharing = new CloudSharing(state.storage.sql, (owner, id, now) => {
      const file = catalog.ready(id, now)
      return file?.ownerId === owner ? file : null
    })
    return {
      catalog,
      sharing,
      identity: new CloudIdentity(
        state.storage,
        Date.now,
        env.CLOUD_ADMIN_EMAIL,
      ),
      r2: new R2Transfers(env, endpoint ? { endpoint } : {}),
    }
  })
  return ManagedRuntime.make(layer)
}

function deliverAlerts(catalog: CloudCatalog, env: CloudEnvironment) {
  return Effect.forEach(
    catalog.claimAlerts(Date.now()),
    (alert) =>
      attempt(() =>
        sendCapacityAlert(
          env,
          'lshare crossed its 3.6 GB storage warning at ' +
            new Date(alert.createdAt).toISOString() +
            '. Stored and reserved files accounted for ' +
            alert.bytes.toLocaleString('en-US') +
            ' bytes of the 4,000,000,000-byte limit. Review your storage at ' +
            env.PUBLIC_ORIGIN +
            '.',
        ),
      ).pipe(
        Effect.match({
          onSuccess: () => {
            catalog.ackAlert(alert.id, alert.token)
          },
          onFailure: () => {
            catalog.releaseAlert(alert.id, alert.token, Date.now() + retryMs)
            console.error('lshare storage alert awaiting email retry')
          },
        }),
      ),
    { concurrency: 2, discard: true },
  )
}

export class CloudWorkspace {
  private readonly runtime: ReturnType<typeof openRuntime>
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: CloudEnvironment,
    options: { r2Endpoint?: string } = {},
  ) {
    this.runtime = openRuntime(state, env, options.r2Endpoint)
  }

  async alarm() {
    const { env, state } = this
    await this.runtime.runPromise(
      Effect.gen(function* () {
        const { catalog, r2 } = yield* WorkspaceServices
        const claims = catalog.claimCleanup(Date.now())
        yield* Effect.forEach(
          claims,
          (claim) =>
            attempt(() => cleanupFile(catalog, r2, claim)).pipe(
              Effect.catch(() =>
                Effect.sync(() =>
                  console.error('lshare storage cleanup awaiting retry'),
                ),
              ),
            ),
          { concurrency: 4, discard: true },
        )
        yield* deliverAlerts(catalog, env)
        if (claims.length === 25)
          yield* attempt(() => state.storage.setAlarm(Date.now() + 1000))
      }),
    )
  }

  async fetch(request: Request) {
    const path = new URL(request.url).pathname
    try {
      if (path === '/internal/maintenance' && request.method === 'POST') {
        await this.alarm()
        return new Response(null, { status: 204 })
      }
      const result = await this.runtime.runPromiseExit(
        Effect.flatMap(WorkspaceServices, (services) =>
          attempt(() => cloudApi(request, this.env, services)),
        ),
      )
      if (Exit.isFailure(result)) throw Cause.squash(result.cause)
      return result.value
    } catch (error) {
      return errorResponse(error)
    } finally {
      if (request.method === 'POST' && path === '/api/transfers/uploads')
        this.state.waitUntil(
          this.runtime.runPromise(
            Effect.flatMap(WorkspaceServices, (s) =>
              deliverAlerts(s.catalog, this.env),
            ),
          ),
        )
    }
  }
}

function loopback(url: URL) {
  return (
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  )
}
function protectedResponse(response: Response, storageOrigin: string) {
  const result = new Response(response.body, response)
  const headers = result.headers
  headers.set(
    'Referrer-Policy',
    headers.get('Content-Type')?.startsWith('text/html')
      ? 'same-origin'
      : 'no-referrer',
  )
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set(
    'Content-Security-Policy',
    [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "font-src 'self'",
      "img-src 'self'",
      "connect-src 'self' " + storageOrigin,
      "form-action 'self' " + storageOrigin,
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
  )
  return result
}
const assets = new Set([
  'cloud.css',
  'cloud.js',
  'transfer-client.js',
  'lshare-folio.webp',
  'lshare-mark.png',
  'files.css',
  'geist-latin.woff2',
  'geist-license.txt',
  'library-ui.js',
  workspaceStylesheetName,
  'hydrate-login.js',
  'login-client.js',
])
export function workspace(env: CloudEnvironment) {
  return env.WORKSPACE.get(env.WORKSPACE.idFromName('lshare-v1'))
}

function pageRedirect(next: string, cookies: string[] = []) {
  const headers = new Headers({ Location: next, 'Cache-Control': 'no-store' })
  for (const value of cookies) headers.append('Set-Cookie', value)
  return new Response(null, { status: 303, headers })
}

async function authPage(request: Request, env: CloudEnvironment, url: URL) {
  const login = url.pathname === '/login'
  const verify = url.pathname === '/activate/verify'
  const next = nextPage(url.searchParams.get('next'))
  if (request.method === 'GET' || request.method === 'HEAD')
    return login
      ? renderLogin({ csrf: '', emailLogin: true, next })
      : renderActivation(next)
  if (request.method !== 'POST')
    throw new TransferError(405, 'Unsupported authentication method.')
  if (
    request.headers.get('Origin') !== url.origin ||
    request.headers.get('Sec-Fetch-Site') === 'cross-site'
  )
    throw new TransferError(403, 'Same-origin request required.')
  if (
    request.headers.get('Content-Type')?.split(';')[0] !==
    'application/x-www-form-urlencoded'
  )
    throw new TransferError(415, 'Expected a sign-in form.')
  const form = new URLSearchParams(await controlText(request, 4096))
  const email = form.get('email') ?? ''
  const target = nextPage(form.get('next'))
  const headers = new Headers(request.headers)
  headers.delete('Content-Length')
  headers.set('Content-Type', 'application/json')
  const action = login ? 'login' : verify ? 'verify' : 'start'
  const response = await workspace(env).fetch(
    new Request(url.origin + '/api/auth/' + action, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email,
        ...(login || verify ? { password: form.get('password') } : {}),
        ...(verify ? { code: form.get('code') } : {}),
      }),
    }),
  )
  const cookies = response.headers.getSetCookie()
  const data = await response.json<{ error?: string }>()
  if (response.ok && (login || verify)) return pageRedirect(target, cookies)
  const page = login
    ? await renderLogin({
        csrf: '',
        emailLogin: true,
        next: target,
        ...(data.error ? { error: data.error } : {}),
      })
    : await renderActivation(
        target,
        verify || response.ok ? email : '',
        data.error,
        response.ok ? 200 : response.status,
      )
  for (const value of cookies) page.headers.append('Set-Cookie', value)
  return page
}

export function createCloudWorker(fixtureStorageOrigin?: string) {
  return {
    async fetch(request: Request, env: CloudEnvironment): Promise<Response> {
      const url = new URL(request.url)
      let storageOrigin = ''
      try {
        if (
          url.origin !== env.PUBLIC_ORIGIN ||
          (url.protocol !== 'https:' && !loopback(url))
        )
          throw new TransferError(421, 'Incorrect application origin.')
        if (
          !/^[a-f0-9]{32}$/i.test(env.R2_ACCOUNT_ID) ||
          (env.R2_JURISDICTION &&
            !['eu', 'fedramp'].includes(env.R2_JURISDICTION))
        )
          throw new Error('Invalid storage configuration')
        storageOrigin =
          'https://' +
          env.R2_ACCOUNT_ID +
          (env.R2_JURISDICTION ? '.' + env.R2_JURISDICTION : '') +
          '.r2.cloudflarestorage.com'
        if (fixtureStorageOrigin) {
          const fixture = new URL(fixtureStorageOrigin)
          if (
            !loopback(fixture) ||
            !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
          )
            throw new Error('Invalid fixture endpoint')
          storageOrigin = fixture.origin
        }

        if (url.pathname.startsWith('/api/')) {
          const write = request.method === 'POST' || request.method === 'DELETE'
          if (!write && request.method !== 'GET')
            throw new TransferError(405, 'Unsupported metadata method.')
          if (
            write &&
            (request.headers.get('Origin') !== env.PUBLIC_ORIGIN ||
              request.headers.get('Sec-Fetch-Site') === 'cross-site')
          )
            throw new TransferError(403, 'Same-origin request required.')
          // Only the browser follows signed downloads. Following here could proxy object bytes.
          const init: RequestInit = {
            method: request.method,
            headers: request.headers,
            redirect: 'manual',
          }
          if (request.method === 'POST') {
            const type = request.headers
              .get('Content-Type')
              ?.split(';')[0]
              ?.trim()
              .toLowerCase()
            if (
              type !== 'application/json' &&
              !(
                type === 'application/x-www-form-urlencoded' &&
                /^\/api\/links\/[^/]+\/download$/.test(url.pathname)
              )
            )
              throw new TransferError(415, 'Expected transfer metadata.')
            const completion =
              /^\/api\/transfers\/uploads\/[A-Za-z0-9_-]+\/complete$/.test(
                url.pathname,
              )
            init.body = await controlText(
              request,
              completion ? maxCompletionBytes : undefined,
            )
          } else if (request.body) {
            await controlText(request, 0)
          }
          const response = await workspace(env).fetch(
            new Request(request.url, init),
          )
          let control = response
          if (response.status === 303 || response.status === 204) {
            // A workerd binding may represent an empty redirect body with a stream.
            await response.body?.cancel()
            if (response.status === 303) {
              const location = response.headers.get('Location')
              if (!location)
                throw new TransferError(502, 'Missing transfer destination.')
              const destination = new URL(location, url)
              if (
                destination.origin !== storageOrigin &&
                destination.origin !== url.origin
              )
                throw new TransferError(502, 'Invalid transfer destination.')
            }
            control = new Response(null, response)
          } else if (
            response.headers.get('Content-Type')?.split(';')[0] !==
            'application/json'
          ) {
            await response.body?.cancel()
            throw new TransferError(502, 'Invalid metadata response.')
          }
          const secured = protectedResponse(control, storageOrigin)
          secured.headers.set('Cache-Control', 'no-store')
          return secured
        }

        if (
          ['/login', '/activate', '/activate/verify'].includes(url.pathname)
        ) {
          const page = await authPage(request, env, url)
          return protectedResponse(
            request.method === 'HEAD' ? new Response(null, page) : page,
            storageOrigin,
          )
        }
        if (!['GET', 'HEAD'].includes(request.method))
          throw new TransferError(405, 'Unsupported method.')
        if (url.pathname === '/assets/workspace-icon')
          return protectedResponse(
            await env.ASSETS.fetch(
              new Request(url.origin + '/assets/lshare-mark.png', request),
            ),
            storageOrigin,
          )
        if (url.pathname.startsWith(workspaceAssetPath)) {
          const filename = url.pathname.slice(workspaceAssetPath.length)
          if (!cloudWorkspaceAssets.has(filename))
            throw new TransferError(404, 'Asset not found')
          const asset = await env.ASSETS.fetch(
            new Request(url.origin + '/assets/' + filename, request),
          )
          const response = new Response(asset.body, asset)
          if (asset.ok)
            response.headers.set(
              'Cache-Control',
              'public, max-age=31536000, immutable',
            )
          return protectedResponse(response, storageOrigin)
        }
        if (
          url.pathname.startsWith('/assets/') &&
          assets.has(url.pathname.slice('/assets/'.length))
        )
          return protectedResponse(
            await env.ASSETS.fetch(request),
            storageOrigin,
          )
        const link = /^\/(s|r)\/([A-Za-z0-9_-]+)$/.exec(url.pathname)
        let page: Response
        if (link?.[1] === 'r' && link[2]) {
          const grant = await workspace(env).fetch(
            new Request(url.origin + '/api/links/' + link[2], {
              headers: request.headers,
            }),
          )
          const data = await grant.json<{
            kind?: string
            authorized?: boolean
            error?: string
          }>()
          if (!grant.ok || data.kind !== 'request')
            page = await renderUploadRequest(link[2], {
              status: grant.ok ? 404 : grant.status,
              message: data.error ?? 'Link unavailable.',
            })
          else if (!data.authorized)
            page = pageRedirect(
              '/login?' + new URLSearchParams({ next: nextPage(url.pathname) }),
            )
          else page = await renderUploadRequest(link[2])
        } else if (link?.[2]) page = await renderCloudPage('share', link[2])
        else {
          const fragment = url.pathname === '/_/library'
          const standalone = url.searchParams.get('view') === 'shares'
          const views = {
            '/': 'home',
            '/_/files': 'home',
            '/_/shares': 'shares',
            '/_/account': 'account',
            '/_/admin': 'admin',
          } as const
          const kind = fragment
            ? standalone
              ? 'shares'
              : 'home'
            : Object.hasOwn(views, url.pathname)
              ? views[url.pathname as keyof typeof views]
              : undefined
          if (!kind) throw new TransferError(404, 'Page not found.')
          const session = await workspace(env).fetch(
            new Request(url.origin + '/api/auth/me', {
              headers: request.headers,
            }),
          )
          const { user } = await session.json<{ user?: CloudUser | null }>()
          if (!user && fragment)
            throw new TransferError(401, 'Sign in again to open your library.')
          else if (!user)
            page = pageRedirect(
              '/login?' + new URLSearchParams({ next: nextPage(url.pathname) }),
            )
          else if (kind === 'admin' && user.admin !== true)
            throw new TransferError(403, 'Administrator access required.')
          else if (fragment) {
            const cursor = standalone
              ? null
              : url.searchParams.get('cursor') || null
            page = await renderCloudLibrary(
              await readLibrary(request, env, cursor),
              standalone,
              !!cursor,
            )
          } else {
            const library =
              kind === 'home' || kind === 'shares'
                ? await readLibrary(request, env)
                : undefined
            page = await renderCloudPage(kind, '', user, library)
          }
        }
        return protectedResponse(
          request.method === 'HEAD' ? new Response(null, page) : page,
          storageOrigin,
        )
      } catch (error) {
        let failure = errorResponse(error)
        if (
          request.method === 'GET' &&
          request.headers.get('Accept')?.includes('text/html') &&
          !url.pathname.startsWith('/api/') &&
          !url.pathname.startsWith('/assets/')
        ) {
          const { error: message } = await failure.json<{ error: string }>()
          failure = await renderError({ status: failure.status, message })
        }
        const response = protectedResponse(failure, storageOrigin)
        response.headers.set('Cache-Control', 'no-store')
        return response
      }
    },
    async scheduled(_event: ScheduledController, env: CloudEnvironment) {
      const result = await workspace(env).fetch(
        'https://internal/internal/maintenance',
        { method: 'POST' },
      )
      if (!result.ok) throw new Error('Storage maintenance failed')
    },
  }
}

export default createCloudWorker()
