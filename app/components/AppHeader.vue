<script lang="ts">
import type { StepProgress } from "../utils/step-by-step";

// Types publics du composant, importables par les écrans via
// `import type { HeaderOnglet } from './AppHeader.vue'`.
export type HeaderMode = "interne" | "accueil";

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
// En-tête de presque tous les écrans, posé sur le fond de page, en deux
// variantes : `interne` (retour, actions, titre, onglets) et `accueil` (titre et
// bouton du compte). Purement présentationnel : navigation, onglet actif et
// initiale du profil appartiennent au parent.
//
// Les boutons ronds et les onglets sont natifs : ce sont des contrôles de
// navigation à forme fixe, pas des actions (`UButton`).

const props = withDefaults(
  defineProps<{
    mode?: HeaderMode;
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
    /** Image à droite du titre (page d'un tournoi). */
    illustration?: string;
    /** Initiale du bouton de compte (mode accueil). */
    profileInitial?: string;
  }>(),
  {
    mode: "interne",
    title: undefined,
    kicker: undefined,
    subtitle: undefined,
    back: undefined,
    progress: undefined,
    closable: false,
    tabs: undefined,
    activeTab: undefined,
    illustration: undefined,
    profileInitial: undefined,
  },
);

const emit = defineEmits<{
  close: [];
  "tab-change": [tabId: string];
  profile: [];
}>();

const slots = useSlots();

const isAccueil = computed(() => props.mode === "accueil");
const hasTabs = computed(() => (props.tabs?.length ?? 0) > 0);

// En mode interne, la rangée du haut n'existe que si elle porte un bouton.
const topRowVisible = computed(
  () => !!props.back || props.closable || !!slots.actions,
);

// Un écran simple (retour et titre seuls) tient sur une ligne.
const titleIsBesideBack = computed(
  () =>
    !!props.back &&
    !props.closable &&
    !props.kicker &&
    !props.subtitle &&
    !hasTabs.value &&
    !props.illustration &&
    !slots.actions,
);

// À côté de l'image, un long nom se resserre pour tenir en quelques lignes.
const titleIsLong = computed(() => (props.title ?? "").length > 24);

const ROUND_BUTTON_CLASS =
  "inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-(--pk-card) text-(--pk-ink)";
</script>

<template>
  <header class="overflow-x-clip px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
    <template v-if="isAccueil">
      <div class="flex items-center justify-between gap-3 ps-1.5">
        <h1
          class="min-w-0 text-[32px] leading-[1.05] font-bold tracking-[-0.03em] text-(--pk-ink) wrap-anywhere"
        >
          {{ title }}
        </h1>
        <button
          type="button"
          aria-label="Mon compte"
          class="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-(--pk-ink) text-lg font-bold text-white"
          @click="emit('profile')"
        >
          {{ profileInitial }}
        </button>
      </div>
    </template>

    <template v-else>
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
        <template v-if="titleIsBesideBack && progress">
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
          v-else-if="titleIsBesideBack"
          class="min-w-0 ps-1 text-[29px] leading-[1.05] font-bold tracking-[-0.03em] text-(--pk-ink) wrap-anywhere"
        >
          {{ title }}
        </h1>
        <div class="ml-auto flex items-center gap-2.5">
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
        v-else-if="!titleIsBesideBack"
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
    </template>
  </header>
</template>
