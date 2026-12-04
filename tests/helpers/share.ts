import type { TestFixtures } from 'e2e'

type Screen = TestFixtures['screen']

export async function folder(screen: Screen, name: string) {
  await screen.getByRole('button', 'New folder').tap()
  const form = screen.getByRole('dialog', 'New folder')
  await form.getByLabel('Name', { exact: true }).fill(name)
  await form.getByRole('button', 'Create folder').tap()
  await screen
    .getByRole('button', 'Actions for ' + name, { exact: true })
    .waitFor()
}
export async function shareItem(screen: Screen, name: string, upload = false) {
  if (!upload) {
    await screen.getByRole('button', 'Share ' + name, { exact: true }).tap()
    return
  }
  await screen.getByRole('button', 'Actions for ' + name, { exact: true }).tap()
  await screen.getByRole('button', 'Request uploads', { exact: true }).tap()
}
