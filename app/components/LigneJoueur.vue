<script setup lang="ts">
// Un joueur qui a un compte, sur une ligne : le nom mène à son profil, l'action
// se place au bout.
defineProps<{
  userId: string;
  displayName: string;
  /** Courte phrase sous le nom. */
  mention?: string;
}>();

const emit = defineEmits<{ visit: [event: MouseEvent] }>();
</script>

<template>
  <div class="flex min-h-17 items-center gap-3 py-2">
    <NuxtLink
      :to="`/profile/${userId}`"
      class="flex min-h-11 min-w-0 flex-1 items-center gap-3"
      @click="(event) => emit('visit', event)"
    >
      <UAvatar :alt="displayName" size="2xl" />
      <span class="min-w-0">
        <span
          class="block text-lg leading-tight font-semibold text-(--pk-ink) wrap-anywhere"
        >
          {{ displayName }}
        </span>
        <span v-if="mention" class="mt-0.5 block text-[15px] text-(--pk-subtle)">
          {{ mention }}
        </span>
      </span>
    </NuxtLink>
    <slot />
  </div>
</template>
