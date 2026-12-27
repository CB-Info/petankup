<script setup lang="ts">
// Une invitation reçue. Le composant signale la réponse, il n'écrit rien.
defineProps<{
  kicker: string
  title: string
  details: string[]
  pendingAnswer: 'accept' | 'refuse' | null
}>()

const emit = defineEmits<{
  accept: []
  refuse: []
}>()
</script>

<template>
  <article
    class="space-y-3 rounded-(--pk-r-card) border border-(--pk-line) bg-(--pk-card) p-3.5 shadow-(--pk-shadow-card-lg)"
  >
    <div class="space-y-1">
      <p class="font-sans text-sm text-(--pk-subtle)">
        {{ kicker }}
      </p>
      <h3 class="font-disp text-[16.5px] font-bold tracking-[-0.01em] text-(--pk-ink)">
        {{ title }}
      </h3>
      <p
        v-for="detail in details"
        :key="detail"
        class="font-sans text-sm text-(--pk-subtle)"
      >
        {{ detail }}
      </p>
    </div>

    <div class="grid grid-cols-2 gap-2.75">
      <UButton
        color="neutral"
        variant="outline"
        block
        :loading="pendingAnswer === 'refuse'"
        :disabled="pendingAnswer !== null"
        :aria-label="`Refuser : ${title}`"
        class="h-11 rounded-[12px] font-disp text-[13px] font-extrabold tracking-[0.02em] uppercase"
        @click="emit('refuse')"
      >
        Refuser
      </UButton>
      <UButton
        color="primary"
        block
        :loading="pendingAnswer === 'accept'"
        :disabled="pendingAnswer !== null"
        :aria-label="`Accepter : ${title}`"
        class="h-11 rounded-[12px] font-disp text-[13px] font-extrabold tracking-[0.02em] uppercase text-(--pk-cream)"
        @click="emit('accept')"
      >
        Accepter
      </UButton>
    </div>
  </article>
</template>
