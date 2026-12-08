import { defineStore } from 'pinia'
import {
  ApiError,
  type AnswerSource,
  type AskResponse,
  type Citation,
  type SessionSummary,
} from '@tanya-iman/shared'

/**
 * The backend's AnswerSource plus the one state that arrives as an HTTP status
 * rather than as a field. Chat UX section 8 lists rate-limited alongside the
 * answer sources because it is a bubble the seeker sees, but the wire type in
 * web/shared mirrors backend/models/schemas.py and must not gain a member the
 * backend never sends.
 */
type MessageSource = AnswerSource | 'rate_limited'

export interface Message {
  id: string
  role: 'seeker' | 'iman'
  text: string
  citations?: Citation[]
  /** Absent on seeker messages and on system copy. */
  questionId?: string
  likeable?: boolean
  liked?: boolean
  pending?: boolean
  /**
   * Drives which bubble treatment renders (Chat UX section 8). The frontend
   * selects on this and on `likeable`; it never re-derives either.
   */
  answerSource?: MessageSource
  /** Set on a rate-limited turn. Seconds remaining, counted down live. */
  retryAfterSeconds?: number
  /** The seeker text that produced a failed turn, so Coba lagi can resend it. */
  failedQuestion?: string
  /** The turn failed because the request never left the device. */
  offline?: boolean
}

const SESSION_ID_KEY = 'ti_chat_session_id'
const MESSAGES_KEY = 'ti_chat_messages'

function loadPersistedMessages(): Message[] {
  try {
    if (typeof sessionStorage === 'undefined') return []
    const raw = sessionStorage.getItem(MESSAGES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((m) => !m?.pending) : []
  } catch {
    return []
  }
}

function loadPersistedSessionId(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    return sessionStorage.getItem(SESSION_ID_KEY)
  } catch {
    return null
  }
}

export const useChatStore = defineStore('chat', () => {
  const messages = ref<Message[]>(loadPersistedMessages())
  const sessionId = ref<string | null>(loadPersistedSessionId())
  const sessions = ref<SessionSummary[]>([])
  const loadingHistory = ref(false)
  const sending = ref(false)
  const error = ref<string | null>(null)

  const { t } = useCopy()

  function persistState() {
    try {
      if (typeof sessionStorage === 'undefined') return
      if (sessionId.value) sessionStorage.setItem(SESSION_ID_KEY, sessionId.value)
      else sessionStorage.removeItem(SESSION_ID_KEY)
      const serializable = messages.value.filter((m) => !m.pending)
      if (serializable.length > 0) {
        sessionStorage.setItem(MESSAGES_KEY, JSON.stringify(serializable))
      } else {
        sessionStorage.removeItem(MESSAGES_KEY)
      }
    } catch {
      // Ignore storage quota or sandboxed iframe errors
    }
  }

  function push(message: Message) {
    messages.value.push(message)
    persistState()
  }

  /**
   * Opening the conversation must not depend on the network: offline at
   * launch, the greeting still renders and the session is opened by the first
   * question instead (Chat UX section 12).
   *
   * F-5: If an active conversation already exists in memory or sessionStorage
   * (e.g. returning from /privasi or /masuk guest upgrade, or reloading /chat),
   * preserve it instead of wiping the transcript.
   */
  async function start(forceReset = false) {
    if (!forceReset && messages.value.length > 0) {
      if (!sessionId.value) {
        try {
          await openSession()
        } catch (err) {
          if (!isNetworkFailure(err, navigator.onLine)) throw err
        }
      }
      return
    }

    messages.value = []
    sessionId.value = null
    push({
      id: 'greeting',
      role: 'iman',
      text: t('shared.greeting'),
    })

    try {
      await openSession()
    } catch (err) {
      if (!isNetworkFailure(err, navigator.onLine)) throw err
    }
  }

  async function openSession(): Promise<string> {
    const { platform, embedOrigin } = usePlatform()
    const { session_id } = await useApi().createSession({
      platform,
      embed_origin: embedOrigin,
    })
    sessionId.value = session_id
    persistState()
    return session_id
  }

  async function ask(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending.value) return

    error.value = null
    sending.value = true

    push({ id: `local_${Date.now()}`, role: 'seeker', text: trimmed })
    const placeholderId = `pending_${Date.now()}`
    push({ id: placeholderId, role: 'iman', text: '', pending: true })

    try {
      const session = sessionId.value ?? (await openSession())
      const response: AskResponse = await useApi().ask({
        session_id: session,
        text: trimmed,
      })
      replacePending(placeholderId, {
        id: response.question_id,
        role: 'iman',
        text: response.answer_text,
        citations: response.citations,
        questionId: response.question_id,
        likeable: response.likeable,
        liked: false,
        answerSource: response.answer_source,
      })
      void loadSessions()
    } catch (err) {
      handleAskError(err, placeholderId, trimmed)
    } finally {
      sending.value = false
    }
  }

  function replacePending(placeholderId: string, message: Message) {
    const index = messages.value.findIndex((m) => m.id === placeholderId)
    if (index >= 0) {
      messages.value[index] = message
      persistState()
    }
  }

  function handleAskError(err: unknown, placeholderId: string, question: string) {
    // Rate limits and expired sessions are ordinary outcomes, not faults, and
    // are shown as a message in the conversation rather than as an error
    // banner. Getting told "you have asked a lot today, come back in 20
    // minutes" should not feel like the app broke.
    if (err instanceof ApiError && err.isRateLimited) {
      replacePending(placeholderId, {
        id: placeholderId,
        role: 'iman',
        text: '',
        answerSource: 'rate_limited',
        retryAfterSeconds: err.retryAfterSeconds ?? 60 * 60,
        failedQuestion: question,
      })
      return
    }

    if (err instanceof ApiError && err.isSessionGone) {
      sessionId.value = null
      persistState()
      replacePending(placeholderId, {
        id: placeholderId,
        role: 'iman',
        text: t('ui.session_expired'),
        answerSource: 'error',
        failedQuestion: question,
      })
      return
    }

    if (isNetworkFailure(err, navigator.onLine)) {
      replacePending(placeholderId, {
        id: placeholderId,
        role: 'iman',
        text: t('ui.network_error'),
        answerSource: 'error',
        failedQuestion: question,
        offline: true,
      })
      return
    }

    // The failure is visible inside the conversation with its own retry, so a
    // separate error banner would say the same thing twice.
    replacePending(placeholderId, {
      id: placeholderId,
      role: 'iman',
      text: '',
      answerSource: 'error',
      failedQuestion: question,
    })
  }

  async function toggleLike(questionId: string) {
    const message = messages.value.find((m) => m.questionId === questionId)
    if (!message || !message.likeable) return

    const next = !message.liked
    message.liked = next // optimistic; a failed like is not worth an error state
    persistState()
    try {
      await useApi().like(questionId, next)
    } catch {
      message.liked = !next
      persistState()
    }
  }

  /**
   * F-27: the failed question stays in the transcript and Coba lagi resends
   * the identical text. The seeker never retypes.
   */
  async function retry(messageId: string) {
    const index = messages.value.findIndex((m) => m.id === messageId)
    if (index < 0) return

    const question = messages.value[index]?.failedQuestion
    if (!question) return

    // Drop the failed answer bubble and the seeker bubble above it, then ask
    // again — otherwise the transcript accumulates a copy of the question per
    // attempt.
    const removeFrom =
      index > 0 && messages.value[index - 1]?.role === 'seeker' ? index - 1 : index
    messages.value.splice(removeFrom)
    persistState()

    await ask(question)
  }

  /** Chat UX section 12: when the connection returns, resend the last turn that never left. */
  async function retryOffline() {
    if (sending.value) return
    const failed = [...messages.value].reverse().find((m) => m.offline && m.failedQuestion)
    if (failed) await retry(failed.id)
  }

  async function loadSessions() {
    const auth = useAuthStore()
    if (!auth.isAuthenticated || auth.isGuest) {
      sessions.value = []
      return
    }
    try {
      sessions.value = await useApi().listSessions()
    } catch {
      // Ignore background sidebar fetch failure
    }
  }

  async function selectSession(targetSessionId: string) {
    if (sending.value) return
    loadingHistory.value = true
    error.value = null
    try {
      const history = await useApi().getSessionHistory(targetSessionId)
      const loaded: Message[] = [
        {
          id: 'greeting',
          role: 'iman',
          text: t('shared.greeting'),
        },
      ]
      for (const turn of history.turns) {
        loaded.push({
          id: `seeker_${turn.question_id}`,
          role: 'seeker',
          text: turn.question_text,
        })
        loaded.push({
          id: turn.question_id,
          role: 'iman',
          text: turn.answer_text,
          citations: turn.citations,
          questionId: turn.question_id,
          likeable: turn.likeable,
          liked: turn.liked,
          answerSource: turn.answer_source,
        })
      }
      sessionId.value = history.session_id
      messages.value = loaded
      persistState()
    } catch {
      // Ignore if session no longer exists
    } finally {
      loadingHistory.value = false
    }
  }

  async function startNewChat() {
    if (sending.value) return
    await start(true)
  }

  async function deleteSession(targetSessionId: string) {
    try {
      await useApi().deleteSession(targetSessionId)
      sessions.value = sessions.value.filter((s) => s.session_id !== targetSessionId)
      if (sessionId.value === targetSessionId) {
        await startNewChat()
      }
    } catch {
      // Ignore delete error
    }
  }

  function reset() {
    messages.value = []
    sessionId.value = null
    sessions.value = []
    error.value = null
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(SESSION_ID_KEY)
        sessionStorage.removeItem(MESSAGES_KEY)
      }
    } catch {
      // Ignore storage errors
    }
  }

  return {
    messages,
    sessionId,
    sessions,
    loadingHistory,
    sending,
    error,
    start,
    ask,
    toggleLike,
    retry,
    retryOffline,
    loadSessions,
    selectSession,
    startNewChat,
    deleteSession,
    reset,
  }
})
