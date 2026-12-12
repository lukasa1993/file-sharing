import { describe, test } from '@e2e-dev/web'
import { expect, secrets } from 'e2e'
import { randomUUID } from 'node:crypto'
import { createMember } from './helpers/member.ts'

describe('workspace appearance', { session: 'owner' }, () => {
  test('keeps the chosen appearance on another page and on a fresh load', async ({
    app,
    browser,
    screen,
  }) => {
    await app.open('/_/files?mount=e2e')
    await screen.getByRole('button', 'Menu', { exact: true }).tap()
    await screen.getByRole('button', 'Display preferences').tap()
    await screen.getByLabel('Appearance').selectOption({ value: 'dark' })
    await browser.locator('html[data-theme="dark"]').waitFor()

    await app.open('/_/account')
    await screen.getByRole('button', 'Menu', { exact: true }).tap()
    await screen.getByRole('button', 'Display preferences').tap()
    await expect(screen.getByLabel('Appearance')).toHaveValue('dark')
    await expect(browser.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
  test('sorting updates the listing while the preferences dialog keeps keyboard focus', async ({
    app,
    screen,
    browser,
  }) => {
    const username = 'sort-' + randomUUID().slice(0, 8)
    await app.open('/_/admin')
    await createMember(screen, username)
    await screen.getByText('Change a directory grant', { exact: true }).tap()
    const grant = screen.getByRole('form', 'Change a directory grant')
    await grant
      .getByLabel('Principal')
      .selectOption({ label: username + ' (user)' })
    await grant
      .getByLabel('Permission', { exact: true })
      .selectOption({ label: 'list' })
    await grant.getByLabel('Effect').selectOption({ label: 'allow' })
    await grant.getByRole('button', 'Save grant').tap()
    await screen
      .getByRole('row')
      .filter({ hasText: username })
      .filter({ hasText: 'allow' })
      .waitFor()
    await browser.clearCookies()
    await app.open('/login')
    await screen.getByLabel('Username').fill(username)
    await screen
      .getByLabel('Password', { exact: true })
      .fill(secrets.get('memberPassword'))
    await screen.getByRole('button', 'Sign in', { exact: true }).tap()
    await screen.getByRole('navigation', 'Workspace').waitFor()
    await app.open('/_/files?mount=e2e')
    await screen.getByRole('button', 'Menu', { exact: true }).tap()
    await screen.getByRole('button', 'Display preferences').tap()
    const picker = screen.getByLabel('Sort files by')
    await picker.focus()
    await picker.selectOption({ value: 'size-desc' })
    await browser
      .locator('[data-sort="size"][aria-label="Size, sorted descending"]')
      .waitFor({ state: 'attached' })

    await expect(
      screen.getByRole('dialog', 'Display preferences'),
    ).toBeVisible()
    await expect(picker).toBeFocused()
    await browser.keyboard.press('Escape')
    await expect(
      screen.getByRole('button', 'Menu', { exact: true }),
    ).toBeFocused()
  })
})
