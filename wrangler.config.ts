import { defineWranglerConfig } from 'wrangler/experimental-config'
import base from './scripts/cloud-worker-base.json' with { type: 'json' }

export default defineWranglerConfig({ assetsDirectory: base.assets.directory })
