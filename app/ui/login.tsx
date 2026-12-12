/** @jsxImportSource remix/component */
import { authLayout, csrfField, documentPage, icon, signedOut } from './base'
import { defaultBrand } from '../contracts'
import { PasswordField } from './login-client'

export async function renderLogin({
  csrf,
  error,
  oidc,
  providerError,
  next,
  brand = defaultBrand,
  emailLogin = false,
}: {
  csrf: string
  error?: string
  oidc?: boolean
  providerError?: boolean
  next?: string
  brand?: string
  emailLogin?: boolean
}) {
  const returningToShare = next && !next.startsWith('/_/') && next !== '/'
  const identifier = {
    'aria-invalid': error && !providerError ? true : undefined,
    'aria-describedby': error && !providerError ? 'login-error' : undefined,
    required: true,
    autocomplete: 'username',
    autocapitalize: 'none' as const,
    spellcheck: false,
  }
  return documentPage(
    'Sign in',
    signedOut(
      brand,
      authLayout(
        <>
          <h1>Sign in</h1>
          <p>
            {returningToShare
              ? 'Sign in to return to the shared link you opened.'
              : 'Access your files and shared folders.'}
          </p>
          <form action="/login" method="post" data-rmx-document>
            {csrfField(csrf)}
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <label>
              {emailLogin ? 'Email address' : 'Username'}
              {emailLogin ? (
                <input type="email" name="email" {...identifier} />
              ) : (
                <input name="username" {...identifier} />
              )}
            </label>
            <PasswordField invalid={Boolean(error && !providerError)} />
            {error ? (
              <p id="login-error" class="error" role="alert">
                {error}
              </p>
            ) : null}
            <button class="primary" type="submit">
              Sign in {icon('arrow', 17)}
            </button>
          </form>
          {oidc ? (
            <form action="/_/auth/oidc" method="post" data-rmx-document>
              {csrfField(csrf)}
              {next ? <input type="hidden" name="next" value={next} /> : null}
              <button type="submit">Continue with identity provider</button>
            </form>
          ) : null}
          {emailLogin ? (
            <p class="auth-alternative">
              <span>First time here?</span>{' '}
              <a
                data-rmx-document
                href={
                  '/activate' +
                  (next ? '?' + new URLSearchParams({ next }) : '')
                }
              >
                Activate account
              </a>
            </p>
          ) : null}
          {returningToShare ? null : (
            <div class="auth-help">
              {icon('share', 16)}
              <p>
                Have a share link? Open it directly to access the shared files.
              </p>
            </div>
          )}
          <script type="module" src="/assets/hydrate-login.js"></script>
        </>,
      ),
      true,
    ),
    csrf,
    error ? 401 : 200,
    brand,
    'system',
    emailLogin ? { script: null } : {},
  )
}
