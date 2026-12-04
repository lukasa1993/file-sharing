/// <reference path="./workspace-imports.d.ts" />
import { createHash } from 'node:crypto'
import actions from '../../public/actions.js' with { type: 'text' }
import files from '../../public/files.js' with { type: 'text' }
import library from '../../public/library-ui.js' with { type: 'text' }
import operations from '../../public/operation-progress.js' with { type: 'text' }
import transfers from '../../public/transfer-client.js' with { type: 'text' }
import uploads from '../../public/uploads.js' with { type: 'text' }
import workspace from '../../public/workspace.js' with { type: 'text' }
import cloud from '../../cloudflare/assets/cloud.js' with { type: 'text' }
import cloudStyles from '../../cloudflare/assets/cloud.css' with { type: 'text' }

// Relative imports inherit the directory of their entry module. A change to
// any dependency must give the whole graph fresh URLs, including its entry.
const nativeModules = {
  'files.js': files,
  'actions.js': actions,
  'library-ui.js': library,
  'operation-progress.js': operations,
  'uploads.js': uploads,
  'workspace.js': workspace,
}
const cloudModules = {
  'cloud.js': cloud,
  'cloud.css': cloudStyles,
  'library-ui.js': library,
  'transfer-client.js': transfers,
}
export const nativeWorkspaceAssets = new Set(Object.keys(nativeModules))
export const cloudWorkspaceAssets = new Set(Object.keys(cloudModules))
const hash = createHash('sha256')
for (const [name, source] of Object.entries({
  ...nativeModules,
  ...cloudModules,
})) {
  hash.update(name).update('\0').update(source).update('\0')
}
export const workspaceAssetDirectory =
  'workspace-' + hash.digest('hex').slice(0, 16)
export const workspaceAssetPath = '/assets/' + workspaceAssetDirectory + '/'
