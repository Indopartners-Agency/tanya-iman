<script setup lang="ts">
/**
 * Header, persistent source note, and the footer privacy link.
 *
 * In embed mode the header and the outer background are suppressed, but the
 * source note and the privacy link stay: F-4 and F-6 apply inside the widget
 * exactly as they do in the app (Chat UX section 11).
 */
const props = defineProps<{ embed?: boolean }>()

const { t } = useCopy()
const auth = useAuthStore()
const chat = useChatStore()
const router = useRouter()

const menuOpen = ref(false)
const sidebarOpen = ref(true)

const showHistorySidebar = computed(
  () => !props.embed && auth.isAuthenticated && !auth.isGuest,
)

onMounted(() => {
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    sidebarOpen.value = false
  }
})

function closeMobileSidebar() {
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    sidebarOpen.value = false
  }
}

// In embed mode the host page sizes its iframe from what we report.
useEmbedHeight(computed(() => Boolean(props.embed)))

async function signOut() {
  menuOpen.value = false
  chat.reset()
  await auth.signOut()
  await router.push('/')
}
</script>

<template>
  <!--
    Outside the widget the shell owns the viewport, so the transcript scrolls
    inside a fixed height. Inside it, the host page sizes the iframe from what
    useEmbedHeight reports, so a viewport-height shell would report the frame's
    own height back to itself and collapse toward zero. min-height with a
    content-driven box is what makes the negotiation converge.
  -->
  <div
    :class="[
      'flex flex-col',
      embed ? 'bg-surface' : 'h-dvh bg-base',
    ]"
  >
    <header
      v-if="!embed"
      class="flex items-center justify-between border-b border-subtle bg-surface px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      <div class="flex items-center gap-2">
        <button
          v-if="showHistorySidebar"
          type="button"
          class="grid h-10 w-10 place-items-center rounded-lg text-secondary transition hover:bg-raised"
          :aria-label="t('ui.history_toggle')"
          :aria-expanded="sidebarOpen"
          @click="sidebarOpen = !sidebarOpen"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            class="h-5 w-5"
            aria-hidden="true"
          >
            <path
              fill-rule="evenodd"
              d="M2 4.75A.75.75 0 012.75 4h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 4.75zM2 10a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 10zm0 5.25a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75z"
              clip-rule="evenodd"
            />
          </svg>
        </button>

        <h1 class="font-serif text-[17px] text-primary">{{ t('ui.app_name') }}</h1>
      </div>

      <div class="relative">
        <button
          type="button"
          class="grid h-11 w-11 place-items-center rounded-lg text-secondary transition hover:bg-raised"
          :aria-label="t('ui.menu')"
          :aria-expanded="menuOpen"
          @click="menuOpen = !menuOpen"
        >
          <span aria-hidden="true" class="text-lg leading-none">&#8942;</span>
        </button>

        <div
          v-if="menuOpen"
          class="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-xl border border-subtle bg-surface shadow-md"
        >
          <NuxtLink
            v-if="auth.isGuest"
            to="/masuk?channel=whatsapp"
            class="block border-b border-subtle px-4 py-3 text-[14px] font-medium text-accent hover:bg-raised"
            :title="t('ui.upgrade_prompt')"
            @click="menuOpen = false"
          >
            {{ t('ui.upgrade_action') }}
          </NuxtLink>
          <NuxtLink
            to="/privasi"
            class="block px-4 py-3 text-[14px] text-primary hover:bg-raised"
            @click="menuOpen = false"
          >
            {{ t('ui.privacy') }}
          </NuxtLink>
          <button
            type="button"
            class="block w-full px-4 py-3 text-left text-[14px] text-primary hover:bg-raised"
            @click="signOut"
          >
            {{ t('ui.logout') }}
          </button>
        </div>
      </div>
    </header>

    <!-- F-6: persistent, not dismissible, does not scroll away. -->
    <p class="meta border-b border-subtle bg-raised px-4 py-2">
      {{ t('shared.source_note') }}
    </p>

    <div class="relative flex flex-1 overflow-hidden">
      <ChatHistorySidebar
        v-if="showHistorySidebar"
        :open="sidebarOpen"
        @close="closeMobileSidebar"
      />

      <div class="flex flex-1 flex-col overflow-hidden">
        <slot />
      </div>
    </div>

    <!-- F-4: reachable from every screen, including inside the widget. -->
    <footer class="border-t border-subtle bg-surface px-4 py-2 text-center">
      <NuxtLink
        to="/privasi"
        class="meta inline-flex min-h-[44px] items-center underline underline-offset-2"
      >
        {{ t('ui.privacy') }}
      </NuxtLink>
    </footer>
  </div>
</template>
