// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../stores/auth'

describe('Seeker Google Authentication', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('signs in with Google and persists identity', async () => {
    const auth = useAuthStore()

    await auth.signInWithGoogle('fake.jwt.id_token', {
      uid: 'google_123456789',
      email: 'seeker@gmail.com',
      name: 'Seeker Satu',
    })

    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isGuest).toBe(false)
    expect(auth.method).toBe('google')
    expect(auth.uid).toBe('google_123456789')
    expect(await auth.getIdToken()).toBe('fake.jwt.id_token')

    expect(localStorage.getItem('ti_dev_method')).toBe('google')
    expect(localStorage.getItem('ti_google_token')).toBe('fake.jwt.id_token')
  })

  it('falls back to dev Google token when no idToken provided', async () => {
    const auth = useAuthStore()

    await auth.signInWithGoogle(undefined, {
      uid: 'google_dev_user',
    })

    expect(auth.isAuthenticated).toBe(true)
    expect(auth.method).toBe('google')
    expect(auth.uid).toBe('google_dev_user')
    expect(await auth.getIdToken()).toBe('dev:google_dev_user:google')
  })

  it('clears Google token on signOut', async () => {
    const auth = useAuthStore()

    await auth.signInWithGoogle('fake.jwt.token')
    expect(auth.isAuthenticated).toBe(true)

    await auth.signOut()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.uid).toBeNull()
    expect(auth.googleToken).toBeNull()
    expect(localStorage.getItem('ti_google_token')).toBeNull()
  })
})
