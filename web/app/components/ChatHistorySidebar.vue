<script setup lang="ts">
const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const chat = useChatStore()
const { t } = useCopy()

async function onNewChat() {
  await chat.startNewChat()
  emit('close')
}

async function onSelectSession(id: string) {
  await chat.selectSession(id)
  emit('close')
}

async function onDeleteSession(id: string) {
  await chat.deleteSession(id)
}
</script>

<template>
  <!-- Mobile backdrop -->
  <div
    v-if="open"
    class="fixed inset-0 z-20 bg-black/30 md:hidden"
    aria-hidden="true"
    @click="emit('close')"
  />

  <aside
    :aria-label="t('ui.history_title')"
    :class="[
      'flex flex-col border-r border-subtle bg-surface transition-all duration-200',
      'fixed inset-y-0 left-0 z-30 w-72 md:static md:z-auto',
      open ? 'translate-x-0 md:w-64' : '-translate-x-full md:w-0 md:overflow-hidden md:border-r-0',
    ]"
  >
    <div class="flex items-center justify-between border-b border-subtle p-3">
      <button
        type="button"
        class="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2 text-[14px] font-medium text-on-accent transition hover:opacity-95"
        @click="onNewChat"
      >
        <span aria-hidden="true" class="text-base leading-none">+</span>
        <span>{{ t('ui.history_new') }}</span>
      </button>
    </div>

    <div class="flex-1 overflow-y-auto p-2">
      <p
        v-if="chat.sessions.length === 0"
        class="px-3 py-6 text-center text-[13px] text-secondary"
      >
        {{ t('ui.history_empty') }}
      </p>

      <ul v-else class="flex flex-col gap-1">
        <li
          v-for="item in chat.sessions"
          :key="item.session_id"
          class="group relative flex items-center"
        >
          <button
            type="button"
            :class="[
              'flex min-h-[40px] w-full items-center rounded-lg pl-3 pr-9 text-left text-[13.5px] transition',
              item.session_id === chat.sessionId
                ? 'bg-raised font-medium text-primary'
                : 'text-secondary hover:bg-raised/60 hover:text-primary',
            ]"
            :title="item.title"
            @click="onSelectSession(item.session_id)"
          >
            <span class="truncate">{{ item.title }}</span>
          </button>

          <button
            type="button"
            class="absolute right-1.5 grid h-7 w-7 place-items-center rounded-md text-secondary opacity-70 transition hover:bg-surface hover:text-primary group-hover:opacity-100"
            :aria-label="t('ui.history_delete')"
            :title="t('ui.history_delete')"
            @click.stop="onDeleteSession(item.session_id)"
          >
            <svg
               xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              class="h-4 w-4"
              aria-hidden="true"
            >
              <path
                fill-rule="evenodd"
                d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z"
                clip-rule="evenodd"
              />
            </svg>
          </button>
        </li>
      </ul>
    </div>
  </aside>
</template>
