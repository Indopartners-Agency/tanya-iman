<script setup lang="ts">
import {
  glossary,
  intro,
  menuSections,
  pipeline,
  roleLabel,
  roleRows,
  roleTone,
  routine,
  toc,
  type GuideNote,
} from '~/content/tutorial'

/**
 * Panduan — the in-portal tutorial for the editorial team.
 *
 * Every section is visible to every role (a reviewer should still understand
 * what an editor or super_admin can do); role-limited sections carry a chip
 * instead of being hidden. All text lives in content/tutorial.ts.
 */
const { t } = useCopy()

const noteClass: Record<GuideNote['tone'], string> = {
  info: 'bg-info-bg text-info',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
}

const noteLabel: Record<GuideNote['tone'], string> = {
  info: 'Catatan',
  warning: 'Perhatikan',
  danger: 'Penting',
}
</script>

<template>
  <div>
    <PageHeader
      :title="t('nav.guide')"
      subtitle="Cara kerja Tanya Iman dan cara memakai setiap halaman portal ini."
    />

    <div class="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
      <!-- Table of contents: a wrapping chip row on narrow screens, a sticky list on desktop. -->
      <nav aria-label="Daftar isi" class="mb-6 lg:mb-0">
        <ol
          class="flex flex-wrap gap-1.5 lg:sticky lg:top-6 lg:flex-col lg:gap-0.5 lg:border-l lg:border-subtle lg:pl-3"
        >
          <li v-for="entry in toc" :key="entry.id">
            <a
              :href="`#${entry.id}`"
              class="block rounded-md px-2 py-1 text-[12.5px] text-secondary transition hover:bg-raised hover:text-primary max-lg:border max-lg:border-subtle max-lg:bg-surface"
            >
              {{ entry.title }}
            </a>
          </li>
        </ol>
      </nav>

      <div class="min-w-0 max-w-[880px] space-y-10">
        <!-- 1. Start here -->
        <section id="mulai" class="guide-section">
          <h2 class="text-[19px] text-primary">Mulai di sini</h2>
          <p v-for="(para, i) in intro" :key="i" class="mt-3 max-w-[72ch] text-[14px] text-primary">
            {{ para }}
          </p>

          <h3 class="mt-6 text-[14px] font-semibold text-primary">Tiga peran</h3>
          <p class="meta mt-1">
            Peran Anda tampil di pojok kanan atas. Tombol yang tidak bisa Anda pakai disembunyikan,
            bukan dinonaktifkan.
          </p>
          <div class="mt-3 overflow-x-auto rounded-xl border border-subtle bg-surface">
            <table class="w-full min-w-[560px] text-left">
              <thead>
                <tr class="text-[12px] text-secondary">
                  <th class="px-3 py-2 font-medium">Peran</th>
                  <th class="px-3 py-2 font-medium">Bisa</th>
                  <th class="px-3 py-2 font-medium">Tidak bisa</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in roleRows" :key="row.role" class="border-t border-subtle align-top">
                  <td class="whitespace-nowrap px-3 py-2.5 text-[13.5px] font-medium text-primary">
                    {{ row.role }}
                  </td>
                  <td class="px-3 py-2.5 text-[13px] text-primary">{{ row.can }}</td>
                  <td class="px-3 py-2.5 text-[13px] text-secondary">{{ row.cannot }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 2. How a question becomes an answer -->
        <section id="alur" class="guide-section">
          <h2 class="text-[19px] text-primary">Perjalanan sebuah pertanyaan</h2>
          <p class="mt-3 max-w-[72ch] text-[14px] text-primary">
            Setiap pertanyaan melewati langkah-langkah di bawah ini secara berurutan. Pertanyaan
            bisa berhenti di tengah jalan; label di kotak berwarna adalah nilai kolom
            <strong class="font-medium">Hasil</strong> yang Anda lihat di halaman Pertanyaan.
          </p>

          <ol class="mt-4 space-y-2.5">
            <li
              v-for="(step, i) in pipeline"
              :key="step.title"
              class="grid grid-cols-[28px_minmax(0,1fr)] gap-3 rounded-xl border border-subtle bg-surface p-4"
            >
              <span
                class="tabular flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[12.5px] text-on-accent"
                aria-hidden="true"
              >
                {{ i + 1 }}
              </span>
              <div class="min-w-0">
                <h3 class="text-[14px] font-semibold text-primary">{{ step.title }}</h3>
                <p class="mt-1 text-[13.5px] text-primary">{{ step.body }}</p>
                <div
                  v-if="step.exit"
                  class="mt-2.5 flex flex-wrap items-start gap-2 rounded-lg bg-raised px-3 py-2"
                >
                  <StatusChip :label="step.exit.label" :tone="step.exit.tone" />
                  <p class="min-w-0 flex-1 text-[12.5px] text-secondary">{{ step.exit.text }}</p>
                </div>
              </div>
            </li>
          </ol>
        </section>

        <!-- 3. One section per admin page -->
        <section
          v-for="section in menuSections"
          :id="section.id"
          :key="section.id"
          class="guide-section"
        >
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-[19px] text-primary">{{ section.title }}</h2>
            <StatusChip :label="roleLabel(section.roles)" :tone="roleTone(section.roles)" />
          </div>
          <p class="mt-2 max-w-[72ch] text-[14px] text-primary">{{ section.purpose }}</p>

          <figure
            v-for="img in section.images"
            :key="img.src"
            class="mt-4 overflow-hidden rounded-xl border border-subtle bg-raised shadow-sm"
          >
            <img
              :src="img.src"
              :alt="img.alt"
              width="1280"
              height="800"
              loading="lazy"
              class="block h-auto w-full"
            />
          </figure>

          <h3 class="mt-5 text-[14px] font-semibold text-primary">Cara memakai</h3>
          <ol class="mt-2 list-decimal space-y-1.5 pl-5 text-[13.5px] text-primary marker:text-secondary">
            <li v-for="(step, i) in section.steps" :key="i" class="pl-1">{{ step }}</li>
          </ol>

          <div
            v-for="(note, i) in section.notes"
            :key="i"
            :class="['mt-3 rounded-lg px-3 py-2.5 text-[13px]', noteClass[note.tone]]"
          >
            <strong class="font-semibold">{{ noteLabel[note.tone] }}:</strong>
            {{ note.text }}
          </div>
        </section>

        <!-- 4. Suggested routine -->
        <section id="rutinitas" class="guide-section">
          <h2 class="text-[19px] text-primary">Rutinitas yang disarankan</h2>
          <p class="mt-2 max-w-[72ch] text-[14px] text-primary">
            Urutan kerja mingguan untuk Editor. Peninjau dapat mengikuti langkah 1, 2, 3, dan 5.
          </p>
          <ol class="mt-4 grid gap-2.5 sm:grid-cols-2">
            <li v-for="(item, i) in routine" :key="item.title">
              <NuxtLink
                :to="item.to"
                class="flex h-full gap-3 rounded-xl border border-subtle bg-surface p-4 transition hover:border-strong hover:bg-raised/60"
              >
                <span class="tabular text-[13px] font-semibold text-accent">{{ i + 1 }}</span>
                <span class="min-w-0">
                  <span class="block text-[13.5px] font-medium text-primary">{{ item.title }}</span>
                  <span class="meta mt-0.5 block">{{ item.text }}</span>
                </span>
              </NuxtLink>
            </li>
          </ol>
        </section>

        <!-- 5. Glossary -->
        <section id="istilah" class="guide-section">
          <h2 class="text-[19px] text-primary">Istilah</h2>
          <dl class="mt-3 divide-y divide-subtle rounded-xl border border-subtle bg-surface">
            <div
              v-for="item in glossary"
              :key="item.term"
              class="grid gap-1 px-4 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4"
            >
              <dt class="text-[13.5px] font-medium text-primary">{{ item.term }}</dt>
              <dd class="text-[13px] text-secondary">{{ item.meaning }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Anchor jumps from the table of contents should not land flush against the
   top edge of the viewport. */
.guide-section {
  scroll-margin-top: 24px;
}
</style>
