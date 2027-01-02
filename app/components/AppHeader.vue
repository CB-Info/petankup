<script lang="ts">
import type { StepProgress } from "../utils/step-by-step";

// Types publics du composant, importables par les écrans via
// `import type { HeaderOnglet } from './AppHeader.vue'`.

// Le bouton de retour mène à une page, ou exécute une action (revenir à la
// question précédente).
export type HeaderBack =
  | { label: string; to: string; onSelect?: never }
  | { label: string; onSelect: () => void; to?: never };

export type HeaderOnglet = {
  id: string;
  label: string;
};
</script>

<script setup lang="ts">
// En-tête de presque tous les écrans, posé sur le fond de page : retour,
// actions, titre, onglets. Purement présentationnel : navigation et onglet actif
// appartiennent au parent.
//
// Les boutons ronds et les onglets sont natifs : ce sont des contrôles de
// navigation à forme fixe, pas des actions (`UButton`).

const props = withDefaults(
  defineProps<{
    title?: string;
    /** Courte ligne au-dessus du titre. */
    kicker?: string;
    subtitle?: string;
    back?: HeaderBack;
    /** Avancement d'un parcours, montré à la place du titre. */
    progress?: StepProgress;
    closable?: boolean;
    tabs?: HeaderOnglet[];
    activeTab?: string;
    /** Le slot `actions` porte des boutons. */
    hasActions?: boolean;
    /** Image à droite du titre (page d'un tournoi). */
    illustration?: string;
  }>(),
  {
    title: undefined,
    kicker: undefined,
    subtitle: undefined,
    back: undefined,
    progress: undefined,
    closable: false,
    tabs: undefined,
    activeTab: undefined,
    hasActions: false,
    illustration: undefined,
  },
);

const emit = defineEmits<{
  close: [];
  "tab-change": [tabId: string];
}>();

const hasTabs = computed(() => (props.tabs?.length ?? 0) > 0);

// La rangée du haut n'existe que si elle porte un bouton.
const topRowVisible = computed(
  () => !!props.back || props.closable || props.hasActions,
);

// Un écran simple (titre et boutons seuls) tient sur une ligne.
const titleIsBesideButtons = computed(
  () =>
    topRowVisible.value &&
    !props.closable &&
    !props.kicker &&
    !props.subtitle &&
    !hasTabs.value &&
    !props.illustration,
);

// À côté de l'image, un long nom se resserre pour tenir en quelques lignes.
const titleIsLong = computed(() => (props.title ?? "").length > 24);

const ROUND_BUTTON_CLASS =
  "inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-(--pk-card) text-(--pk-ink)";
</script>

<template>
  <header class="overflow-x-clip px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
    <div v-if="topRowVisible" class="relative z-10 flex items-center gap-2.5">
      <NuxtLink
        v-if="back?.to"
        :to="back.to"
        :aria-label="`Retour : ${back.label}`"
        :class="ROUND_BUTTON_CLASS"
      >
        <UIcon name="i-lucide-chevron-left" class="size-6" />
      </NuxtLink>
      <button
        v-else-if="back?.onSelect"
        type="button"
        :aria-label="`Retour : ${back.label}`"
        :class="ROUND_BUTTON_CLASS"
        @click="back.onSelect"
      >
        <UIcon name="i-lucide-chevron-left" class="size-6" />
      </button>
      <template v-if="titleIsBesideButtons && progress">
        <h1 class="sr-only">{{ title }}</h1>
        <div
          role="img"
          :aria-label="`Question ${progress.current} sur ${progress.total}`"
          class="flex flex-1 gap-1.5 pe-12"
        >
          <span
            v-for="stepNumber in progress.total"
            :key="stepNumber"
            class="h-1.5 flex-1 rounded-full"
            :class="
              stepNumber <= progress.current
                ? 'bg-(--pk-ink)'
                : 'bg-(--pk-track)'
            "
          />
        </div>
      </template>
      <h1
        v-else-if="titleIsBesideButtons"
        class="min-w-0 text-[29px] leading-[1.05] font-bold tracking-[-0.03em] text-(--pk-ink) wrap-anywhere"
        :class="back ? 'ps-1' : 'ps-1.5'"
      >
        {{ title }}
      </h1>
      <div class="ml-auto flex shrink-0 items-center gap-2.5">
        <slot name="actions" />
        <button
          v-if="closable"
          type="button"
          aria-label="Fermer"
          :class="ROUND_BUTTON_CLASS"
          @click="emit('close')"
        >
          <UIcon name="i-lucide-x" class="size-6" />
        </button>
      </div>
    </div>

    <div v-if="illustration" class="relative mt-1 flex min-h-44 items-end pb-3">
      <img
        :src="illustration"
        alt=""
        width="840"
        height="720"
        class="pointer-events-none absolute -top-11.5 -right-8.5 w-59"
      >
      <h1
        class="relative w-[60%] ps-1.5 font-bold tracking-[-0.03em] text-(--pk-ink) wrap-anywhere"
        :class="
          titleIsLong ? 'text-[27px] leading-[1.02]' : 'text-[37px] leading-[0.98]'
        "
      >
        {{ title }}
      </h1>
    </div>

    <div
      v-else-if="!titleIsBesideButtons"
      class="px-1.5"
      :class="topRowVisible ? 'mt-4' : ''">
      <p v-if="kicker" class="mb-1 text-[15px] text-(--pk-subtle)">
        {{ kicker }}
      </p>
      <h1
        class="text-[34px] leading-none font-bold tracking-[-0.03em] whitespace-pre-line text-(--pk-ink) wrap-anywhere"
      >
        {{ title }}
      </h1>
      <p v-if="subtitle" class="mt-2 text-[15px] text-(--pk-subtle)">
        {{ subtitle }}
      </p>
    </div>

    <nav
      v-if="hasTabs"
      class="flex gap-1 rounded-(--pk-r-md) bg-(--pk-track) p-1"
      :class="illustration ? '' : 'mt-4.5'"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="min-h-11 flex-1 rounded-(--pk-r-sm) px-1 text-[15px] text-(--pk-ink)"
        :class="tab.id === activeTab ? 'bg-(--pk-card) font-bold' : 'font-medium'"
        :aria-current="tab.id === activeTab ? 'page' : undefined"
        @click="emit('tab-change', tab.id)"
      >
        {{ tab.label }}
      </button>
    </nav>
  </header>
</template>
