import { expect, test } from 'bun:test'
import { workspaceAssetPath } from '../../app/ui/workspace-assets.ts'
import { workspaceStylesheetHref } from '../../app/ui/stylesheet.ts'
import {
  createCloudWorker,
  type CloudEnvironment,
} from '../../cloudflare/worker.ts'

const origin = 'https://dl.ldev.cloud'
function fixture(
  reply: (request: Request) => Response = () => Response.json({ ok: true }),
) {
  const requests: Request[] = []
  const env = {
    PUBLIC_ORIGIN: origin,
    R2_ACCOUNT_ID: '1'.repeat(32),
    WORKSPACE: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: (request: Request) => {
          requests.push(request)
          return reply(request)
        },
      }),
    },
    ASSETS: {
      fetch: () =>
        new Response('export default 1', {
          headers: { 'Content-Type': 'text/javascript' },
        }),
    },
  } as unknown as CloudEnvironment
  const worker = createCloudWorker()
  return {
    requests,
    env,
    send: (path: string, init?: RequestInit) =>
      worker.fetch(new Request(origin + path, init), env),
  }
}

test('only packaged assets and application shells are available outside the metadata API', async () => {
  const { send, requests } = fixture()
  const home = await send('/')
  expect(home.status).toBe(303)
  expect(home.headers.get('Location')).toStartWith('/login?')
  for (const path of ['/login', '/activate', '/s/work']) {
    const page = await send(path)
    expect(page.status).toBe(200)
    expect(page.headers.get('Referrer-Policy')).toBe('same-origin')
    expect(page.headers.get('Content-Security-Policy')).toContain(
      "connect-src 'self' https://" +
        '1'.repeat(32) +
        '.r2.cloudflarestorage.com',
    )
    expect(await page.text()).toContain('lshare')
  }
  expect(await (await send('/login', { method: 'HEAD' })).text()).toBe('')
  expect(await (await send('/login')).text()).toContain(workspaceStylesheetHref)
  expect((await send(workspaceStylesheetHref)).status).toBe(200)
  expect((await send('/assets/transfer-client.js')).status).toBe(200)
  for (const name of [
    'cloud.js',
    'library-ui.js',
    'transfer-client.js',
    'cloud.css',
  ]) {
    const asset = await send(workspaceAssetPath + name)
    expect(asset.status).toBe(200)
    expect(asset.headers.get('Cache-Control')).toContain('immutable')
  }
  for (const path of [
    workspaceAssetPath + 'worker.ts',
    '/assets/workspace-obsolete/cloud.js',
    '/internal/maintenance',
    '/assets/worker.ts',
    '/objects/foreign',
  ])
    expect((await send(path)).status).toBe(404)
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    '/api/auth/me',
  ])
})

test('administration requires the authenticated admin role', async () => {
  const email = 'reader@example.test'
  const member = fixture(() => Response.json({ user: { id: 'member', email } }))
  expect((await member.send('/_/admin')).status).toBe(403)
  const admin = fixture(() =>
    Response.json({ user: { id: 'admin', email, admin: true } }),
  )
  const page = await admin.send('/_/admin')
  expect(page.status).toBe(200)
  expect(await page.text()).toContain('Administrator uploads')
})

test('the library document and paginated fragments render private file rows on the server', async () => {
  const anonymous = fixture()
  expect((await anonymous.send('/_/library')).status).toBe(401)
  expect(anonymous.requests).toHaveLength(1)

  const cookie = 'session=owner'
  const owner = fixture((request) => {
    expect(request.headers.get('Cookie')).toBe(cookie)
    const url = new URL(request.url)
    if (url.pathname === '/api/auth/me')
      return Response.json({
        user: { id: 'owner', email: 'owner@example.test' },
      })
    if (url.pathname === '/api/shares') return Response.json({ shares: [] })
    expect(url.pathname).toBe('/api/transfers/files')
    const more = url.searchParams.get('cursor') === 'page-two'
    return Response.json({
      files: [
        {
          id: 'id',
          name: more ? 'Other file.txt' : '<notes>.txt',
          size: 1024,
          expiresAt: null,
        },
      ],
      ...(more && url.searchParams.get('include') === 'shares'
        ? {
            shares: [
              {
                id: 'link',
                fileId: 'id',
                href: '/s/second-page',
                access: 'verified',
                kind: 'file',
              },
            ],
          }
        : {}),
      nextCursor: more ? null : 'page-two',
    })
  })
  const init = { headers: { Cookie: cookie } }
  const page = await owner.send('/_/files', init)
  expect(page.status).toBe(200)
  expect(page.headers.get('Cache-Control')).toBe('no-store')
  const html = await page.text()
  expect(html).toContain('&lt;notes&gt;.txt')
  expect(html).toContain('data-next-cursor="page-two"')

  const more = await owner.send('/_/library?cursor=page-two', init)
  expect(more.status).toBe(200)
  expect(more.headers.get('Cache-Control')).toBe('no-store')
  const fragment = await more.text()
  expect(fragment).toContain('Other file.txt')
  expect(fragment).toContain('/s/second-page')
  expect(
    owner.requests.filter(
      (request) => new URL(request.url).pathname === '/api/shares',
    ),
  ).toHaveLength(1)
})

test('metadata boundary rejects byte transports, oversized metadata and foreign origins before the Durable Object', async () => {
  const { send, requests } = fixture()
  const path = '/api/transfers/uploads'
  const headers = { Origin: origin, 'Content-Type': 'application/json' }
  for (const method of ['PUT', 'PATCH'])
    expect((await send(path, { method, headers, body: 'data' })).status).toBe(
      405,
    )
  expect((await send(path, { method: 'POST', body: 'file' })).status).toBe(403)
  expect(
    (
      await send(path, {
        method: 'POST',
        headers: { ...headers, Origin: 'https://example.com' },
        body: '{}',
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await send(path, {
        method: 'POST',
        headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' },
        body: '{}',
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await send(path, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
        body: 'file',
      })
    ).status,
  ).toBe(415)
  expect(
    (await send(path, { method: 'POST', headers, body: 'x'.repeat(17 * 1024) }))
      .status,
  ).toBe(413)
  expect(
    (
      await send('/api/transfers/files/id', {
        method: 'DELETE',
        headers,
        body: 'x',
      })
    ).status,
  ).toBe(413)
  expect(requests).toHaveLength(0)
})

test('same-origin metadata and empty-body deletions reach the control plane', async () => {
  const { send, requests } = fixture()
  const headers = { Origin: origin, 'Content-Type': 'application/json' }
  const created = await send('/api/transfers/uploads', {
    method: 'POST',
    headers,
    body: '{"size":2}',
  })
  expect(await requests[0]?.json()).toEqual({ size: 2 })
  expect(created.headers.get('Cache-Control')).toBe('no-store')
  expect(created.headers.get('Referrer-Policy')).toBe('no-referrer')
  expect(
    (
      await send('/api/transfers/files/id', {
        method: 'DELETE',
        headers,
        body: '',
      })
    ).status,
  ).toBe(200)
  expect(requests[1]?.body).toBeNull()
  await send('/api/transfers/files/id/download')
  expect(requests.map((request) => request.redirect)).toEqual([
    'manual',
    'manual',
    'manual',
  ])
})

test('invalid deployment origins fail closed and fixture storage cannot be used on the public domain', async () => {
  const { env, requests } = fixture()
  expect(
    (
      await createCloudWorker().fetch(
        new Request('https://wrong.example/'),
        env,
      )
    ).status,
  ).toBe(421)
  expect(
    (
      await createCloudWorker('http://127.0.0.1:9000').fetch(
        new Request(origin + '/'),
        env,
      )
    ).status,
  ).toBe(503)
  expect(requests).toHaveLength(0)
})

test('storage redirects remain bodyless across the workerd service binding', async () => {
  const destination =
    'https://' + '1'.repeat(32) + '.r2.cloudflarestorage.com/bucket/file'
  const send = (reply: Response) =>
    fixture(() => reply).send('/api/transfers/files/id/download')
  const accepted = await send(
    new Response('', { status: 303, headers: { Location: destination } }),
  )
  expect(accepted.status).toBe(303)
  expect(accepted.headers.get('Location')).toBe(destination)
  expect(accepted.body).toBeNull()
  expect(
    (
      await send(
        new Response('bad', {
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      )
    ).status,
  ).toBe(502)
  expect(
    (
      await send(
        new Response(null, {
          status: 303,
          headers: { Location: 'https://foreign.example/' },
        }),
      )
    ).status,
  ).toBe(502)
})
