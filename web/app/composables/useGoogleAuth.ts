/**
 * Google Sign-In composable.
 *
 * Implements Google Identity Services (GIS) Web Sign-In for Seeker Auth.
 * Supports:
 * 1. Native Google Play Services / Credential Manager on Android/iOS via
 *    `@capgo/capacitor-social-login` when running inside Capacitor.
 * 2. Google OAuth 2.0 Token Client popup (`google.accounts.oauth2.initTokenClient`)
 *    triggered directly on "Masuk dengan Google" button click on Web.
 * 3. Google Identity Services ID Token (JWT) via ambient One Tap prompt on page load on Web.
 * 4. Development / Demo mode fallback when running locally or offline.
 */
import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'

export function useGoogleAuth() {
  const auth = useAuthStore()
  const router = useRouter()
  const config = useRuntimeConfig()
  const busy = ref(false)
  const error = ref<string | null>(null)

  function decodeJwtPayload(token: string): Record<string, any> | null {
    try {
      const parts = token.split('.')
      if (parts.length < 2) return null
      const base64Url = parts[1]
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join(''),
      )
      return JSON.parse(jsonPayload)
    } catch {
      return null
    }
  }

  async function handleCredentialResponse(response: any) {
    busy.value = true
    error.value = null
    try {
      const credential = response?.credential
      if (!credential) {
        throw new Error('No credential received from Google')
      }
      const payload = decodeJwtPayload(credential)
      const sub = payload?.sub || ''
      const email = payload?.email || ''
      const name = payload?.name || ''

      await auth.signInWithGoogle(credential, {
        uid: sub ? `google_${sub}` : undefined,
        email,
        name,
      })
      await router.push('/chat')
    } catch (err: any) {
      error.value = err?.message || 'Gagal masuk dengan Google.'
    } finally {
      busy.value = false
    }
  }

  function initOneTap() {
    if (Capacitor.isNativePlatform()) return
    const clientId = String(config.public?.googleClientId || '').trim()
    const g = typeof window !== 'undefined' ? (window as any).google : null
    if (!clientId || !g?.accounts?.id) return

    try {
      g.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true,
      })
      g.accounts.id.prompt((notification: any) => {
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          console.info('Google One Tap ambient prompt:', notification)
        }
      })
    } catch (err) {
      console.warn('Google One Tap ambient init error:', err)
    }
  }

  async function signInWithGoogle() {
    busy.value = true
    error.value = null

    const clientId = String(config.public?.googleClientId || '').trim()
    const g = typeof window !== 'undefined' ? (window as any).google : null

    // 1. Native mobile flow: Credential Manager / Play Services via Capacitor plugin
    if (Capacitor.isNativePlatform() && clientId) {
      try {
        const { SocialLogin } = await import('@capgo/capacitor-social-login')
        await SocialLogin.initialize({
          google: {
            webClientId: clientId,
            mode: 'online',
          },
        })

        const res = await SocialLogin.login({
          provider: 'google',
          options: {
            scopes: ['email', 'profile'],
            style: 'bottom',
            filterByAuthorizedAccounts: false,
          },
        })

        const result: any = res?.result
        const idToken = result?.idToken || result?.accessToken?.token
        const profile = result?.profile
        const email = profile?.email || ''
        const name = profile?.name || ''
        const sub = profile?.id || ''

        if (!idToken) {
          throw new Error('No token returned from native Google login')
        }

        await auth.signInWithGoogle(idToken, {
          uid: sub ? `google_${sub}` : undefined,
          email,
          name,
        })
        await router.push('/chat')
        return
      } catch (err: any) {
        console.warn('Native Google Auth error:', err)
        // If user cancelled or dismissed the sheet, do not trigger dev fallback
        const msg = String(err?.message || err?.errorMessage || err || '')
        if (
          msg.includes('cancel') ||
          msg.includes('Cancel') ||
          err?.code === '16' ||
          err?.code === '12501'
        ) {
          return
        }
        error.value = msg || 'Gagal masuk dengan Google.'
        return
      } finally {
        busy.value = false
      }
    }

    // 2. Preferred Web user-initiated flow: Google OAuth2 Token Client popup
    if (clientId && g?.accounts?.oauth2?.initTokenClient) {
      try {
        const tokenResponse = await new Promise<any>((resolve, reject) => {
          const client = g.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: 'openid email profile',
            callback: (resp: any) => {
              if (resp.error) {
                reject(resp)
              } else {
                resolve(resp)
              }
            },
            error_callback: (err: any) => reject(err),
          })
          client.requestAccessToken({ prompt: 'select_account' })
        })

        if (!tokenResponse?.access_token) {
          throw new Error('No access token received from Google')
        }

        // Fetch basic user profile from Google's userinfo endpoint
        let email = ''
        let name = ''
        let sub = ''
        try {
          const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
          })
          if (res.ok) {
            const userinfo = await res.json()
            email = userinfo.email || ''
            name = userinfo.name || ''
            sub = userinfo.sub || ''
          }
        } catch (fetchErr) {
          console.warn('Failed to fetch Google user profile info:', fetchErr)
        }

        await auth.signInWithGoogle(tokenResponse.access_token, {
          uid: sub ? `google_${sub}` : undefined,
          email,
          name,
        })
        await router.push('/chat')
        return
      } catch (err: any) {
        console.warn('Google OAuth2 popup result:', err)
        // Check if user intentionally closed or dismissed the popup
        if (
          err?.type === 'popup_closed' ||
          err?.error === 'access_denied' ||
          err?.error === 'user_closed_popup'
        ) {
          return
        }
      } finally {
        busy.value = false
      }
    }

    // 2. Fallback: Google Identity Services One Tap prompt if oauth2 is unavailable
    if (clientId && g?.accounts?.id) {
      try {
        g.accounts.id.initialize({
          client_id: clientId,
          callback: handleCredentialResponse,
          auto_select: false,
          cancel_on_tap_outside: true,
        })
        g.accounts.id.prompt()
        return
      } catch (err: any) {
        console.warn('GIS One Tap fallback error:', err)
      } finally {
        busy.value = false
      }
    }

    // 3. Dev/Demo fallback when running offline, in test mocks, or before Google Client ID is configured
    try {
      await auth.signInWithGoogle(undefined, {
        uid: 'google_seeker_dev',
        email: 'seeker@example.com',
        name: 'Pengguna Google',
      })
      await router.push('/chat')
    } catch (err: any) {
      error.value = err?.message || 'Gagal masuk dengan Google.'
    } finally {
      busy.value = false
    }
  }

  return {
    busy,
    error,
    signInWithGoogle,
    initOneTap,
    handleCredentialResponse,
  }
}
