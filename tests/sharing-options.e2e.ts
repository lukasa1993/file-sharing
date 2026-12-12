import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { beforeEach, describe, test } from '@e2e-dev/web'
import { expect, secrets, type TestFixtures } from 'e2e'
import { createMember } from './helpers/member.ts'
import { folder, shareItem } from './helpers/share.ts'
import { filePayload, uploadFiles } from './helpers/transfer.ts'

type Screen = TestFixtures['screen']
const unique = (prefix: string) => prefix + '-' + randomUUID().slice(0, 12)

async function publicAccess(screen: Screen) {
  await screen
    .getByLabel('Who can use this link?', { exact: true })
    .selectOption({ value: 'public' })
  await expect(
    screen.getByRole('button', /^(Create|Save) public link$/),
  ).toBeVisible()
}
async function options(screen: Screen) {
  if (!(await screen.getByLabel('Expires at').isVisible()))
    await screen.getByText('Link settings', { exact: true }).tap()
  await screen.getByLabel('Expires at').waitFor()
}
async function save(screen: Screen, button: string) {
  await screen.getByRole('button', button, { exact: true }).tap()
  const result = screen.getByRole('dialog', 'Your link is ready')
  await result.waitFor()
  const url = await result.getByLabel('Share URL').inputValue()
  await screen.getByRole('button', 'Done', { exact: true }).tap()
  return new URL(url).pathname
}
async function edit(app: TestFixtures['app'], screen: Screen, path: string) {
  await app.open('/_/shares')
  const record = screen.getByRole('article').filter({
    has: screen.getByRole('checkbox', 'Select ' + path, { exact: true }),
  })
  await record.getByText('Manage', { exact: true }).tap()
  await options(screen)
}

describe('owner share options', { session: 'owner' }, () => {
  beforeEach(async ({ app }) => {
    await app.open('/_/files?mount=e2e')
  })

  test('follows a file to its links and back, then removes a revoked link from the file', async ({
    app,
    browser,
    screen,
  }) => {
    const file = filePayload('review notes.txt', 'Draft')
    await uploadFiles(screen, [file])
    await shareItem(screen, file.name)
    const alias = unique('review')
    await options(screen)
    await screen.getByRole('textbox', /^Custom link address/).fill(alias)
    await save(screen, 'Create link')
    const disclosure = screen.getByLabel(
      'Shared links for ' + file.name + ' (1)',
      { exact: true },
    )
    await screen
      .getByRole('button', 'Actions for ' + file.name, { exact: true })
      .tap()
    await screen.getByRole('button', 'Details', { exact: true }).tap()
    const details = screen.getByRole('dialog', 'File details')
    await expect(
      details.getByRole('link', '/' + alias, { exact: true }),
    ).toBeVisible()
    await details.getByRole('button', 'Close File details').tap()
    await disclosure.tap()
    await expect(
      screen.getByRole('button', 'Copy /' + alias, { exact: true }),
    ).toBeVisible()
    const links = screen.getByRole('dialog', 'Shared links')
    await links.getByRole('button', 'Manage /' + alias, { exact: true }).tap()
    const editor = screen.getByRole('dialog', 'Edit shared link')
    await expect(editor).toBeVisible()
    expect(await browser.evaluate(() => location.pathname)).toBe('/_/files')
    await editor.getByRole('button', 'Cancel').tap()
    await links.getByRole('button', 'Close Shared links').tap()
    await expect(disclosure).toBeFocused()
    await app.open('/_/shares')
    const record = screen.getByRole('article').filter({
      has: screen.getByRole('checkbox', 'Select /' + alias, { exact: true }),
    })
    await screen.getByRole('button', 'File requests', { exact: true }).tap()
    await expect(record).toBeHidden()
    await screen.getByRole('button', 'Downloads', { exact: true }).tap()
    await expect(record).toBeVisible()
    await screen.getByLabel('Search shared links').fill('no-match-' + alias)
    await expect(screen.getByText('No matching links')).toBeVisible()
    await screen.getByRole('button', 'Clear filters').tap()
    await expect(screen.getByLabel('Search shared links')).toHaveValue('')
    await expect(record).toBeVisible()
    await screen.getByLabel('Search shared links').fill(alias)
    await expect(record).toContainText('Downloads immediately')
    await expect(record).toContainText('Signed-in users')
    await record.getByRole('link', new RegExp(file.name)).tap()
    await disclosure.tap()
    await links.getByRole('button', 'Manage /' + alias, { exact: true }).tap()
    await editor.getByRole('button', 'Delete link', { exact: true }).tap()
    await screen.getByRole('button', 'Confirm', { exact: true }).tap()
    await screen.getByText('Link deleted.', { exact: true }).waitFor()
    expect(await browser.evaluate(() => location.pathname)).toBe('/_/files')
    await expect(record).toHaveCount(0)
    await screen
      .getByRole('navigation', 'Workspace')
      .getByRole('link', 'Files', { exact: true })
      .tap()
    await expect(
      screen.getByRole('link', file.name, { exact: true }),
    ).toBeVisible()
    await expect(disclosure).toHaveCount(0)
  })

  test('a random direct link honors a resumed download lease and the owner’s expiry', async ({
    app,
    browser,
    screen,
    request,
  }) => {
    const original = await readFile(
      new URL('./fixtures/handoff.txt', import.meta.url),
      'utf8',
    )
    const future = new Date(Date.now() + 7 * 86400000)
      .toISOString()
      .slice(0, 16)
    await shareItem(screen, 'handoff.txt')
    await publicAccess(screen)
    await options(screen)
    await screen.getByLabel('Expires at').fill(future)
    await screen.getByLabel('Download limit', { exact: true }).fill('1')
    const path = await save(screen, 'Create public link')
    await edit(app, screen, path)
    const expiry = await screen.getByLabel('Expires at').inputValue()
    const limit = await screen
      .getByLabel('Download limit', { exact: true })
      .inputValue()
    const mode = await screen.getByLabel('Open link as').inputValue()
    // A browser download manager retries and resumes with the same session and representation.
    const first = await browser.evaluate(async (path: string) => {
      const head = await fetch(path, { method: 'HEAD' })
      const whole = await fetch(path)
      const etag = whole.headers.get('etag') || ''
      const original = await whole.text()
      const part = await fetch(path, {
        headers: { Range: 'bytes=0-3', 'If-Range': etag },
      })
      return {
        head: head.status,
        status: whole.status,
        disposition: whole.headers.get('content-disposition'),
        original,
        partStatus: part.status,
        prefix: await part.text(),
      }
    }, path)
    const spent = await request.get(path)
    await screen.getByLabel('Expires at').fill('2020-06-15T12:00')
    await publicAccess(screen)
    await save(screen, 'Save public link')
    const expired = await request.get(path)

    expect(path).toMatch(/^\/[0-9a-f]{32}$/)
    expect(expiry).toBe(future)
    expect(limit).toBe('1')
    expect(mode).toBe('direct')
    expect(first).toMatchObject({
      head: 200,
      status: 200,
      original,
      partStatus: 206,
      prefix: original.slice(0, 4),
    })
    expect(first.disposition).toContain('attachment')
    expect(spent.status).toBe(410)
    expect(expired.status).toBe(404)
    await expect(
      screen.getByRole('article').filter({ hasText: path }),
    ).toContainText('Expired')
  })

  test('a latest-at-path landing link serves revised bytes and keeps its configured download rate', async ({
    app,
    browser,
    screen,
  }) => {
    const file = filePayload(
      'releases.txt',
      'Original release notes\n',
      'text/plain',
    )
    const revised = 'Revised payload.\n'
    await uploadFiles(screen, [file])
    await shareItem(screen, file.name)
    const alias = unique('release')
    await options(screen)
    await screen.getByRole('textbox', /^Custom link address/).fill(alias)
    await publicAccess(screen)
    await screen.getByLabel('Open link as').selectOption({ value: 'landing' })
    await options(screen)
    await screen.getByLabel('Download bandwidth (KiB/s)').fill('1.5')
    await screen.getByRole('checkbox', /Share the latest version/).check()
    const path = await save(screen, 'Create public link')
    await edit(app, screen, path)
    const configuredRate = await screen
      .getByLabel('Download bandwidth (KiB/s)')
      .inputValue()
    const follows = await screen
      .getByRole('checkbox', /Share the latest version/)
      .isChecked()
    const mode = await screen.getByLabel('Open link as').inputValue()
    await app.open('/_/files?mount=e2e')
    await screen.getByRole('link', file.name, { exact: true }).tap()
    await screen.getByRole('button', 'Edit text').tap()
    await screen.getByLabel('File contents').fill(revised)
    await screen.getByRole('button', 'Save changes', { exact: true }).tap()
    await screen.getByText('Changes saved.', { exact: true }).waitFor()
    await browser.clearCookies()
    await app.open(path)
    const received = await browser.waitForDownload(() =>
      screen.getByRole('link', 'Download', { exact: true }).tap(),
    )

    await expect(
      screen.getByRole('heading', file.name, { exact: true }),
    ).toBeVisible()
    expect(configuredRate).toBe('1.5')
    expect(follows).toBe(true)
    expect(mode).toBe('landing')
    expect(received.suggestedFilename).toBe(file.name)
    expect(await readFile(received.absolutePath, 'utf8')).toBe(revised)
  })

  test('a fractional MiB request cap is shared across completed uploads from separate guest sessions', async ({
    app,
    screen,
    browser,
  }) => {
    const name = unique('drop')
    await folder(screen, name)
    await shareItem(screen, name, true)
    await publicAccess(screen)
    await options(screen)
    const kibInMib = String(1 / 1024)
    await screen.getByLabel('Total upload limit (MiB)').fill(kibInMib)
    const path = await save(screen, 'Create public link')
    await edit(app, screen, path)
    const limit = await screen
      .getByLabel('Total upload limit (MiB)')
      .inputValue()
    const rateControl = await screen
      .getByLabel('Download bandwidth (KiB/s)')
      .isVisible()
    await browser.clearCookies()
    await app.open(path)
    await screen.getByRole('button', 'Choose files').setInputFiles({
      name: 'first.txt',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(800, 65),
    })
    await screen.getByText(/Sent ·/).waitFor()
    await browser.clearCookies()
    await app.open(path)
    await screen.getByRole('button', 'Choose files').setInputFiles({
      name: 'second.txt',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(225, 66),
    })

    await expect(screen.getByRole('alert')).toContainText(
      'Upload capacity exceeded',
    )
    expect(rateControl).toBe(false)
    expect(limit).toBe(kibInMib)
  })
  test('the administrator transfers link management to another authorized member', async ({
    app,
    screen,
    browser,
  }) => {
    const member = unique('editor')
    await app.open('/_/admin')
    await createMember(screen, member)
    for (const permission of ['share', 'read']) {
      await app.open('/_/admin')
      await screen
        .getByText('Change a directory grant', { exact: true, visible: true })
        .tap()
      const form = screen.getByRole('form', 'Change a directory grant')
      await form
        .getByLabel('Principal')
        .selectOption({ label: member + ' (user)' })
      await form
        .getByLabel('Permission', { exact: true })
        .selectOption({ label: permission })
      await form.getByLabel('Effect').selectOption({ label: 'allow' })
      await form.getByRole('button', 'Save grant').tap()
      await screen
        .getByRole('row')
        .filter({ hasText: member })
        .filter({ hasText: permission })
        .waitFor()
    }
    await app.open('/_/files?mount=e2e')
    await shareItem(screen, 'handoff.txt')
    await publicAccess(screen)
    const path = await save(screen, 'Create public link')
    await edit(app, screen, path)
    await screen.getByLabel('Link owner').selectOption({ label: member })
    await publicAccess(screen)
    await save(screen, 'Save public link')
    await browser.clearCookies()
    await app.open('/login')
    await screen.getByLabel('Username').fill(member)
    await screen
      .getByLabel('Password', { exact: true })
      .fill(secrets.get('memberPassword'))
    await screen.getByRole('button', 'Sign in').tap()
    await screen.getByRole('navigation', 'Workspace').waitFor()
    await edit(app, screen, path)
    const canTransfer = await screen.getByLabel('Link owner').count()
    const newAlias = unique('member-link')
    await options(screen)
    await screen.getByRole('textbox', /^Custom link address/).fill(newAlias)
    await publicAccess(screen)
    const renamed = await save(screen, 'Save public link')

    expect(canTransfer).toBe(0)
    expect(renamed).toBe('/' + newAlias)
    await expect(
      screen.getByRole('article').filter({ hasText: renamed }),
    ).toBeVisible()
  })
})
