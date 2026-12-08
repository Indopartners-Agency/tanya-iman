import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AuthMethod } from '@tanya-iman/shared'

/**
 * Seeker identity.
 *
 * Guests get a real Firebase anonymous uid rather than a client-side fake. That
 * is what makes F-4 possible: when a guest later verifies a phone number, the
 * anonymous credential is upgraded in place and their existing conversation
 * survives. A locally-invented id would strand that history.
 *
 * Phase 3 (PIP Task 3.1) replaces the dev token below with the Firebase SDK.
 */
function safeGetItem(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    // Sandboxed iframe without allow-same-origin blocks localStorage
  }
}

function safeRemoveItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
  } catch {
    // Sandboxed iframe without allow-same-origin blocks localStorage
  }
}

export const useAuthStore = defineStore('auth', () => {
  const storedUid = safeGetItem('ti_dev_uid')
  const storedMethod = safeGetItem('ti_dev_method') as AuthMethod | null
  const storedGoogleToken = safeGetItem('ti_google_token')

  const uid = ref<string | null>(storedUid)
  const method = ref<AuthMethod | null>(storedUid ? (storedMethod ?? 'guest') : null)
  const googleToken = ref<string | null>(storedGoogleToken)
  const ready = ref(Boolean(storedUid))

  const isAuthenticated = computed(() => uid.value !== null)
  const isGuest = computed(() => method.value === 'guest')

  async function signInAsGuest() {
    // Phase 2 stand-in for Firebase anonymous auth. The uid is persisted so a
    // reload keeps the same conversation, which is the behaviour the real
    // implementation must also have.
    const stored = safeGetItem('ti_dev_uid')
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12)
        : Math.random().toString(36).slice(2, 14)
    const id = stored ?? `guest_${rand}`
    safeSetItem('ti_dev_uid', id)
    safeSetItem('ti_dev_method', 'guest')

    uid.value = id
    method.value = 'guest'
    ready.value = true
  }

  async function signInWithGoogle(
    idToken?: string,
    profile?: { uid?: string; email?: string; name?: string },
  ) {
    const rawUid = profile?.uid || (profile?.email ? `google_${profile.email}` : null)
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12)
        : Math.random().toString(36).slice(2, 14)
    const id = rawUid ?? (storedUid || `google_user_${rand}`)

    safeSetItem('ti_dev_uid', id)
    safeSetItem('ti_dev_method', 'google')
    if (idToken) {
      safeSetItem('ti_google_token', idToken)
    }

    uid.value = id
    method.value = 'google'
    if (idToken) {
      googleToken.value = idToken
    }
    ready.value = true
  }

  async function signInWithPhone(phone: string, channel: 'sms' | 'whatsapp' = 'whatsapp') {
    // F-4 & F-25: upgrading from guest preserves the existing uid so active
    // session and conversation history carry over seamlessly.
    const cleanPhone = phone.replace(/\D/g, '')
    const existingUid = uid.value ?? safeGetItem('ti_dev_uid')
    const id = existingUid ?? `user_${cleanPhone || 'verified'}`
    safeSetItem('ti_dev_uid', id)
    safeSetItem('ti_dev_method', channel)

    uid.value = id
    method.value = channel
    ready.value = true
  }

  async function getIdToken(): Promise<string | null> {
    if (!uid.value || !method.value) return null
    if (googleToken.value) return googleToken.value
    // Matches the `dev:<uid>:<method>` form accepted by the backend only when
    // ENV=development. See backend/services/auth.py.
    return `dev:${uid.value}:${method.value}`
  }

  async function signOut() {
    safeRemoveItem('ti_dev_uid')
    safeRemoveItem('ti_dev_method')
    safeRemoveItem('ti_google_token')
    uid.value = null
    method.value = null
    googleToken.value = null
  }

  return {
    uid,
    method,
    googleToken,
    ready,
    isAuthenticated,
    isGuest,
    signInAsGuest,
    signInWithGoogle,
    signInWithPhone,
    getIdToken,
    signOut,
  }
})
