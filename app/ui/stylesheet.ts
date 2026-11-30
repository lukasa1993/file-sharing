/// <reference path="./stylesheet-imports.d.ts" />
import { createHash } from 'node:crypto'
import css from '../../public/files.css' with { type: 'text' }

const fingerprint = createHash('sha256').update(css).digest('hex').slice(0, 16)
export const workspaceStylesheetName = 'files-' + fingerprint + '.css'
export const workspaceStylesheetHref = '/assets/' + workspaceStylesheetName
