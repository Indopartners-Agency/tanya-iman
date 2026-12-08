// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../stores/auth'

describe('Chat history sidebar visibility rules', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('guest users have isGuest=true (sidebar hidden for guests)', async () => {
    const auth = useAuthStore()
    await auth.signInAsGuest()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isGuest).toBe(true)
  })

  it('google signed-in users have isGuest=false (sidebar enabled)', async () => {
    const auth = useAuthStore()
    await auth.signInWithGoogle('token_123', { uid: 'google_1', email: 'user@example.com' })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isGuest).toBe(false)
  })

  it('phone signed-in users have isGuest=false (sidebar enabled)', async () => {
    const auth = useAuthStore()
    await auth.signInWithPhone('081234567890', 'whatsapp')
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isGuest).toBe(false)
  })
})
