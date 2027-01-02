<script setup lang="ts">
// Champ de date qui montre le jour en toutes lettres (« Samedi 20 mars »). Le
// champ natif reste dessous : il ouvre le calendrier du téléphone et montre sa
// propre saisie tant qu'il a le focus.
defineProps<{
  /** Dernier jour possible, au format ISO. */
  max?: string;
}>();

const model = defineModel<string>({ required: true });

const todayIsoDate = toLocalIsoDate(new Date());

const chosenDay = computed(() =>
  model.value === ""
    ? "Choisir le jour"
    : formatChosenDay(model.value, todayIsoDate),
);
</script>

<template>
  <div class="group relative">
    <!-- L'icône native du calendrier, rendue invisible, couvre tout le champ :
         un clic n'importe où l'ouvre aussi sur ordinateur. -->
    <UInput
      v-model="model"
      type="date"
      :max="max"
      size="xl"
      class="w-full"
      :ui="{
        base: 'not-focus:text-transparent [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:opacity-0',
      }"
    />
    <span
      aria-hidden="true"
      class="pointer-events-none absolute inset-y-0 start-4.5 flex items-center text-[17px] font-semibold text-(--pk-ink) group-focus-within:hidden"
    >
      {{ chosenDay }}
    </span>
  </div>
</template>
