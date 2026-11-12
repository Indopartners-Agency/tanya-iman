/**
 * Google Sign-In composable.
 *
 * Implements Google Identity Services (GIS) Web Sign-In for Seeker Auth.
 * When `NUXT_PUBLIC_GOOGLE_CLIENT_ID` is provided and Google GIS script is
 * loaded, initializes the One Tap / prompt credential picker.
 *
 * In development or demo mode (or when no client ID is yet configured),
 * seamlessly falls back to a development Google principal so the app remains
 * fully testable offline and locally.
 */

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

  async function signInWithGoogle() {
    busy.value = true
    error.value = null

    const clientId = String(config.public.googleClientId || '').trim()
    const g = typeof window !== 'undefined' ? (window as any).google : null

    if (clientId && g?.accounts?.id) {
      try {
        g.accounts.id.initialize({
          client_id: clientId,
          callback: handleCredentialResponse,
          auto_select: false,
          cancel_on_tap_outside: true,
        })
        g.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            console.info('Google One Tap prompt notification:', notification)
          }
        })
        return
      } catch (err: any) {
        console.warn('GIS initialization error, using dev fallback:', err)
      }
    }

    // Dev/Demo fallback when running locally or before Google Client ID is configured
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
  }
}
