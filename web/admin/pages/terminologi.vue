<script setup lang="ts">
import type {
  TerminologyPreviewResponse,
  TerminologyRuleItem,
} from '~/composables/useAdminApi'
import { useSessionStore } from '~/stores/session'

const { t } = useCopy()
const api = useAdminApi()
const session = useSessionStore()

const rules = ref<TerminologyRuleItem[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const searchQuery = ref('')

// Add / Edit modal state
const modalOpen = ref(false)
const editingRule = ref<TerminologyRuleItem | null>(null)
const formAvoid = ref('')
const formPreferred = ref('')
const formNote = ref('')
const formActive = ref(true)
const formSaving = ref(false)
const formError = ref<string | null>(null)

// Delete confirmation state
const deleteTarget = ref<TerminologyRuleItem | null>(null)
const deleting = ref(false)

// Live preview ("Uji Teks") state
const previewInput = ref('Tuhan Yesus memberi kasih karunia agar kita masuk sorga.')
const previewResult = ref<TerminologyPreviewResponse | null>(null)
const previewRunning = ref(false)
const previewError = ref<string | null>(null)

const activeCount = computed(() => rules.value.filter((r) => r.is_active).length)

const filteredRules = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return rules.value
  return rules.value.filter(
    (r) =>
      r.avoid_term.toLowerCase().includes(q) ||
      r.preferred_term.toLowerCase().includes(q) ||
      (r.note || '').toLowerCase().includes(q),
  )
})

async function fetchRules() {
  loading.value = true
  loadError.value = null
  try {
    rules.value = await api.listTerminology()
  } catch (err: any) {
    loadError.value = err?.message || 'Gagal memuat daftar terminologi.'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await fetchRules()
})

function openAddModal() {
  editingRule.value = null
  formAvoid.value = ''
  formPreferred.value = ''
  formNote.value = ''
  formActive.value = true
  formError.value = null
  modalOpen.value = true
}

function openEditModal(rule: TerminologyRuleItem) {
  editingRule.value = rule
  formAvoid.value = rule.avoid_term
  formPreferred.value = rule.preferred_term
  formNote.value = rule.note || ''
  formActive.value = rule.is_active
  formError.value = null
  modalOpen.value = true
}

function closeModal() {
  modalOpen.value = false
  formError.value = null
}

async function submitForm() {
  formError.value = null
  const avoid = formAvoid.value.trim()
  const preferred = formPreferred.value.trim()
  const note = formNote.value.trim()

  if (!avoid || !preferred) {
    formError.value = 'Kata yang dihindari dan kata pengganti wajib diisi.'
    return
  }
  if (avoid.toLowerCase() === preferred.toLowerCase()) {
    formError.value = 'Kata yang dihindari dan kata pengganti tidak boleh sama.'
    return
  }

  formSaving.value = true
  try {
    if (editingRule.value) {
      const updated = await api.updateTerminology(editingRule.value.id, {
        avoid_term: avoid,
        preferred_term: preferred,
        note,
        is_active: formActive.value,
      })
      const idx = rules.value.findIndex((r) => r.id === updated.id)
      if (idx >= 0) rules.value[idx] = updated
    } else {
      const created = await api.createTerminology({
        avoid_term: avoid,
        preferred_term: preferred,
        note,
        is_active: formActive.value,
      })
      rules.value.push(created)
    }
    closeModal()
    if (previewResult.value) {
      await runPreview()
    }
  } catch (err: any) {
    formError.value = err?.message || 'Gagal menyimpan aturan terminologi.'
  } finally {
    formSaving.value = false
  }
}

async function toggleActive(rule: TerminologyRuleItem) {
  if (!session.canEdit) return
  const nextState = !rule.is_active
  rule.is_active = nextState
  try {
    const updated = await api.updateTerminology(rule.id, { is_active: nextState })
    const idx = rules.value.findIndex((r) => r.id === updated.id)
    if (idx >= 0) rules.value[idx] = updated
    if (previewResult.value) {
      await runPreview()
    }
  } catch (err: any) {
    rule.is_active = !nextState
    loadError.value = err?.message || 'Gagal mengubah status aturan.'
  }
}

function requestDelete(rule: TerminologyRuleItem) {
  deleteTarget.value = rule
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return
  deleting.value = true
  try {
    const id = deleteTarget.value.id
    await api.deleteTerminology(id)
    rules.value = rules.value.filter((r) => r.id !== id)
    deleteTarget.value = null
    if (previewResult.value) {
      await runPreview()
    }
  } catch (err: any) {
    loadError.value = err?.message || 'Gagal menghapus aturan terminologi.'
  } finally {
    deleting.value = false
  }
}

async function runPreview() {
  previewError.value = null
  const sample = previewInput.value.trim()
  if (!sample) {
    previewResult.value = null
    return
  }
  previewRunning.value = true
  try {
    previewResult.value = await api.previewTerminology(sample)
  } catch (err: any) {
    previewError.value = err?.message || 'Gagal menjalankan uji teks.'
  } finally {
    previewRunning.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader :title="t('terminology.title')" :subtitle="t('terminology.subtitle')">
      <template #actions>
        <button
          v-if="session.canEdit"
          type="button"
          class="rounded-lg bg-accent px-3.5 py-2 text-[13.5px] font-medium text-on-accent transition hover:bg-accent-hover"
          @click="openAddModal"
        >
          {{ t('terminology.add') }}
        </button>
      </template>
    </PageHeader>

    <p
      v-if="!session.canEdit"
      class="mb-4 rounded-xl border border-subtle bg-raised px-4 py-3 text-[13px] text-secondary"
    >
      {{ t('terminology.readonly_note') }}
    </p>

    <p
      v-if="loadError"
      class="mb-4 rounded-xl border border-danger/30 bg-danger-bg px-4 py-3 text-[13px] text-danger"
    >
      {{ loadError }}
    </p>

    <!-- Search & counter toolbar -->
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <input
        v-model="searchQuery"
        type="search"
        :placeholder="t('terminology.search')"
        class="w-full max-w-md rounded-lg border border-strong bg-surface px-3 py-2 text-[13.5px] text-primary placeholder:text-secondary focus:border-accent focus:outline-none"
      />
      <span class="rounded-full bg-raised px-3 py-1 text-[12.5px] text-secondary">
        {{ t('terminology.count', { active: activeCount, total: rules.length }) }}
      </span>
    </div>

    <!-- Rules table -->
    <div class="overflow-hidden rounded-xl border border-subtle bg-surface">
      <div v-if="loading" class="p-8 text-center text-[13.5px] text-secondary">
        {{ t('common.loading') }}
      </div>

      <div v-else-if="filteredRules.length === 0" class="p-8 text-center text-[13.5px] text-secondary">
        {{ searchQuery.trim() ? t('terminology.empty_search') : t('terminology.empty') }}
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full border-collapse text-left text-[13.5px]">
          <thead>
            <tr class="border-b border-subtle bg-raised text-[12px] font-medium text-secondary">
              <th class="px-4 py-3">{{ t('terminology.col_avoid') }}</th>
              <th class="px-4 py-3">{{ t('terminology.col_preferred') }}</th>
              <th class="px-4 py-3">{{ t('terminology.col_note') }}</th>
              <th class="px-4 py-3">{{ t('terminology.col_status') }}</th>
              <th v-if="session.canEdit" class="px-4 py-3 text-right">
                {{ t('terminology.col_actions') }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-subtle">
            <tr
              v-for="rule in filteredRules"
              :key="rule.id"
              :class="['transition hover:bg-raised/40', !rule.is_active && 'opacity-60']"
            >
              <td class="whitespace-nowrap px-4 py-3">
                <span class="rounded-md bg-raised px-2 py-0.5 font-mono text-[13px] text-primary">
                  {{ rule.avoid_term }}
                </span>
              </td>
              <td class="whitespace-nowrap px-4 py-3 font-medium text-accent">
                {{ rule.preferred_term }}
              </td>
              <td class="max-w-md px-4 py-3 text-[13px] text-secondary">
                {{ rule.note || '—' }}
              </td>
              <td class="whitespace-nowrap px-4 py-3">
                <button
                  v-if="session.canEdit"
                  type="button"
                  role="switch"
                  :aria-checked="rule.is_active"
                  :class="[
                    'inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12px] font-medium transition',
                    rule.is_active
                      ? 'bg-accent/15 text-accent'
                      : 'bg-raised text-secondary',
                  ]"
                  @click="toggleActive(rule)"
                >
                  <span
                    :class="[
                      'h-2 w-2 rounded-full',
                      rule.is_active ? 'bg-accent' : 'bg-secondary/50',
                    ]"
                  />
                  {{ rule.is_active ? t('terminology.active') : t('terminology.inactive') }}
                </button>
                <span
                  v-else
                  :class="[
                    'inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-medium',
                    rule.is_active
                      ? 'bg-accent/15 text-accent'
                      : 'bg-raised text-secondary',
                  ]"
                >
                  {{ rule.is_active ? t('terminology.active') : t('terminology.inactive') }}
                </span>
              </td>
              <td v-if="session.canEdit" class="whitespace-nowrap px-4 py-3 text-right">
                <div class="inline-flex items-center gap-2">
                  <button
                    type="button"
                    class="rounded-md border border-strong px-2.5 py-1 text-[12.5px] text-primary transition hover:bg-raised"
                    @click="openEditModal(rule)"
                  >
                    {{ t('terminology.edit') }}
                  </button>
                  <button
                    type="button"
                    class="rounded-md border border-danger/30 px-2.5 py-1 text-[12.5px] text-danger transition hover:bg-danger-bg"
                    @click="requestDelete(rule)"
                  >
                    {{ t('terminology.delete') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Live Preview Card ("Uji Teks") -->
    <section class="mt-6 rounded-xl border border-subtle bg-surface p-5">
      <div class="mb-3">
        <h2 class="text-[16px] font-medium text-primary">{{ t('terminology.preview_title') }}</h2>
        <p class="meta mt-0.5">{{ t('terminology.preview_subtitle') }}</p>
      </div>

      <textarea
        v-model="previewInput"
        rows="3"
        :placeholder="t('terminology.preview_placeholder')"
        class="w-full rounded-lg border border-strong bg-base px-3 py-2.5 text-[13.5px] text-primary placeholder:text-secondary focus:border-accent focus:outline-none"
      />

      <div class="mt-3 flex items-center gap-3">
        <button
          type="button"
          :disabled="previewRunning || !previewInput.trim()"
          class="rounded-lg bg-accent px-3.5 py-2 text-[13px] font-medium text-on-accent transition hover:bg-accent-hover disabled:opacity-50"
          @click="runPreview"
        >
          {{ previewRunning ? t('common.loading') : t('terminology.preview_run') }}
        </button>
        <span v-if="previewError" class="text-[13px] text-danger">{{ previewError }}</span>
      </div>

      <div v-if="previewResult" class="mt-4 space-y-3 rounded-lg border border-subtle bg-raised p-4">
        <div>
          <p class="text-[12px] font-medium text-secondary">
            {{ t('terminology.preview_result') }}
          </p>
          <p class="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-primary">
            {{ previewResult.normalized_text }}
          </p>
        </div>

        <div class="border-t border-subtle pt-3">
          <p class="text-[12px] font-medium text-secondary">
            {{ t('terminology.preview_applied') }}
          </p>
          <p
            v-if="previewResult.replacements.length === 0"
            class="mt-1 text-[13px] text-secondary"
          >
            {{ t('terminology.preview_none') }}
          </p>
          <div v-else class="mt-1.5 flex flex-wrap gap-2">
            <span
              v-for="rep in previewResult.replacements"
              :key="`${rep.avoid_term}-${rep.preferred_term}`"
              class="inline-flex items-center gap-1.5 rounded-full border border-subtle bg-surface px-2.5 py-1 text-[12px] text-primary"
            >
              <span class="font-mono text-secondary">{{ rep.avoid_term }}</span>
              <span aria-hidden="true">→</span>
              <span class="font-medium text-accent">{{ rep.preferred_term }}</span>
              <span class="text-secondary">({{ rep.count }}×)</span>
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- Add / Edit Modal -->
    <div
      v-if="modalOpen"
      class="fixed inset-0 z-50 grid place-items-center bg-primary/40 px-6"
      role="dialog"
      aria-modal="true"
    >
      <div class="w-full max-w-lg rounded-xl border border-subtle bg-surface p-5 shadow-md">
        <h2 class="text-[17px] text-primary">
          {{ editingRule ? t('terminology.modal_edit_title') : t('terminology.modal_add_title') }}
        </h2>

        <form class="mt-4 space-y-4" @submit.prevent="submitForm">
          <div>
            <label class="block text-[13px] font-medium text-primary" for="term-avoid">
              {{ t('terminology.field_avoid') }} *
            </label>
            <input
              id="term-avoid"
              v-model="formAvoid"
              type="text"
              maxlength="100"
              required
              :placeholder="t('terminology.field_avoid_placeholder')"
              class="mt-1 w-full rounded-lg border border-strong bg-base px-3 py-2 text-[13.5px] text-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label class="block text-[13px] font-medium text-primary" for="term-preferred">
              {{ t('terminology.field_preferred') }} *
            </label>
            <input
              id="term-preferred"
              v-model="formPreferred"
              type="text"
              maxlength="100"
              required
              :placeholder="t('terminology.field_preferred_placeholder')"
              class="mt-1 w-full rounded-lg border border-strong bg-base px-3 py-2 text-[13.5px] text-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label class="block text-[13px] font-medium text-primary" for="term-note">
              {{ t('terminology.field_note') }}
            </label>
            <textarea
              id="term-note"
              v-model="formNote"
              rows="2"
              maxlength="300"
              :placeholder="t('terminology.field_note_placeholder')"
              class="mt-1 w-full rounded-lg border border-strong bg-base px-3 py-2 text-[13.5px] text-primary focus:border-accent focus:outline-none"
            />
          </div>

          <label class="inline-flex cursor-pointer items-center gap-2 text-[13.5px] text-primary">
            <input v-model="formActive" type="checkbox" class="h-4 w-4 accent-accent" />
            <span>{{ t('terminology.field_active') }}</span>
          </label>

          <p
            v-if="formError"
            class="rounded-lg bg-danger-bg px-3 py-2 text-[13px] text-danger"
          >
            {{ formError }}
          </p>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-lg border border-strong px-3 py-2 text-[13px] text-primary transition hover:bg-raised"
              @click="closeModal"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              type="submit"
              :disabled="formSaving"
              class="rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-on-accent transition hover:bg-accent-hover disabled:opacity-50"
            >
              {{ formSaving ? t('common.loading') : t('common.save') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Delete confirmation dialog -->
    <ConfirmDialog
      :open="Boolean(deleteTarget)"
      :title="t('terminology.delete_title')"
      :body="
        deleteTarget
          ? t('terminology.delete_body', {
              avoid: deleteTarget.avoid_term,
              preferred: deleteTarget.preferred_term,
            })
          : ''
      "
      danger
      @cancel="deleteTarget = null"
      @confirm="confirmDelete"
    />
  </div>
</template>
