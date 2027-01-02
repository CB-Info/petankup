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
    class="space-y-3 rounded-(--pk-r-card) bg-(--pk-card) p-3.5"
  >
    <div class="space-y-1">
      <p class="text-sm text-(--pk-subtle)">
        {{ kicker }}
      </p>
      <h3 class="text-[17px] font-bold tracking-[-0.03em] text-(--pk-ink)">
        {{ title }}
      </h3>
      <p
        v-for="detail in details"
        :key="detail"
        class="text-sm text-(--pk-subtle)"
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
        @click="emit('accept')"
      >
        Accepter
      </UButton>
    </div>
  </article>
</template>
