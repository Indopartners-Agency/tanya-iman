<script setup lang="ts">
/**
 * Chat UX section 5 (F-1).
 *
 * All three options are full-width buttons of equal size. Guest is outline
 * rather than filled — permitted as a difference in weight — but it is never
 * smaller, lower-contrast, or below the fold. Someone with questions about
 * faith may have good reasons not to attach their phone number to them, and
 * making that the awkward path costs us the conversation.
 *
 * No option is explained. If a label needs explaining, the label is wrong.
 */
const { t } = useCopy()
const auth = useAuthStore()
const router = useRouter()
const googleAuth = useGoogleAuth()

const guestBusy = ref(false)
const busy = computed(() => guestBusy.value || googleAuth.busy.value)

onMounted(() => {
  googleAuth.initOneTap()
})

async function continueAsGuest() {
  guestBusy.value = true
  try {
    await auth.signInAsGuest()
    await router.push('/chat')
  } finally {
    guestBusy.value = false
  }
}

async function continueWithGoogle() {
  await googleAuth.signInWithGoogle()
}
</script>

<template>
  <main class="flex min-h-dvh flex-col bg-base px-6 pt-[env(safe-area-inset-top)]">
    <div class="flex flex-1 flex-col justify-center">
      <div class="mx-auto w-full max-w-[400px]">
        <h1 class="text-center font-serif text-[30px] leading-tight text-primary">
          {{ t('ui.app_name') }}
        </h1>
        <p class="mx-auto mt-3 max-w-[28ch] text-center text-[15px] leading-relaxed text-secondary">
          {{ t('ui.tagline') }}
        </p>

        <div class="mt-10 space-y-3">
          <button
            type="button"
            :disabled="busy"
            class="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-xl border border-strong bg-surface px-4 text-[15px] font-medium text-primary shadow-sm transition hover:bg-raised disabled:opacity-50"
            @click="continueWithGoogle"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            {{ t('ui.login_google') }}
          </button>

          <NuxtLink
            to="/masuk?channel=whatsapp"
            class="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-on-accent transition hover:bg-accent-hover"
          >
            {{ t('ui.login_whatsapp') }}
          </NuxtLink>

          <button
            type="button"
            :disabled="busy"
            class="flex min-h-[52px] w-full items-center justify-center rounded-xl border-2 border-accent bg-transparent px-4 text-[15px] font-medium text-accent transition hover:bg-raised disabled:opacity-50"
            @click="continueAsGuest"
          >
            {{ t('ui.login_guest') }}
          </button>
        </div>
      </div>
    </div>

    <!-- F-4: footer link, 44px tap target even though the text is small. -->
    <footer class="pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center">
      <NuxtLink
        to="/privasi"
        class="meta inline-flex min-h-[44px] items-center underline underline-offset-2"
      >
        {{ t('ui.privacy') }}
      </NuxtLink>
    </footer>
  </main>
</template>
