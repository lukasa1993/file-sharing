import { bindings, defineConfig, exports, triggers } from 'cf/config'
import base from './scripts/cloud-worker-base.json' with { type: 'json' }

const account = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID
const jurisdiction = process.env.R2_JURISDICTION
const admin = process.env.CLOUD_ADMIN_EMAIL
if (
  (process.env.WORKERS_CI || account) &&
  !/^[a-f0-9]{32}$/.test(account ?? '')
)
  throw new Error(
    'Set R2_ACCOUNT_ID to the Worker account ID in Workers Builds.',
  )
if (
  account &&
  process.env.CLOUDFLARE_ACCOUNT_ID &&
  account !== process.env.CLOUDFLARE_ACCOUNT_ID
)
  throw new Error(
    'The Worker and its R2 bucket must belong to the same account.',
  )
if (jurisdiction && jurisdiction !== 'eu' && jurisdiction !== 'fedramp')
  throw new Error('Unsupported R2 jurisdiction.')

const [workspace] = base.durable_objects.bindings
export default defineConfig({
  worker: {
    name: base.name,
    compatibilityDate: base.compatibility_date,
    compatibilityFlags: base.compatibility_flags,
    entrypoint: base.main,
    workersDev: base.workers_dev,
    previewUrls: base.preview_urls,
    assets: { runWorkerFirst: base.assets.run_worker_first },
    domains: base.routes.map((route) => route.pattern),
    triggers: base.triggers.crons.map((schedule) =>
      triggers.scheduled({ schedule }),
    ),
    env: {
      ...Object.fromEntries(
        Object.entries(base.vars).map(([key, value]) => [
          key,
          bindings.text(value),
        ]),
      ),
      ...Object.fromEntries(
        base.secrets.required.map((key) => [key, bindings.secret()]),
      ),
      ...(account && { R2_ACCOUNT_ID: bindings.text(account) }),
      ...(admin && { CLOUD_ADMIN_EMAIL: bindings.text(admin) }),
      ...(jurisdiction && { R2_JURISDICTION: bindings.text(jurisdiction) }),
      BUCKET: bindings.r2({
        name: base.vars.R2_BUCKET_NAME,
        ...(jurisdiction && { jurisdiction }),
      }),
      EMAIL: bindings.sendEmail({}),
      WORKSPACE: bindings.durableObject({
        worker: base.name,
        exportName: workspace!.class_name,
      }),
      ASSETS: bindings.assets(),
    },
    exports: {
      [workspace!.class_name]: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
