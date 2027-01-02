<script lang="ts">
// Types publics du composant, importables par les écrans via
// `import type { HeaderTournoi } from './AppHeader.vue'`.
export interface HeaderTournoi {
  /** Titre du tournoi, multi-ligne via \n (rendu whitespace-pre-line). */
  titre: string;
  matchsJoues: number;
  matchsTotal: number;
  equipes: number;
  /** Label du CTA, ex. « Reprendre le tournoi ». */
  ctaLabel: string;
}

export type HeaderMode = "interne" | "accueil";

export type HeaderOnglet = {
  id: string;
  label: string;
};
</script>

<script setup lang="ts">
// En-tête de presque tous les écrans, posé sur le fond de page, en deux
// variantes : `interne` (retour, actions, titre, onglets) et `accueil` (nom de
// l'application, compte, tournoi en cours). Purement présentationnel :
// navigation, onglet actif et initiale du profil appartiennent au parent ; le
// bouton du tournoi émet `reprendre` sans câbler de navigation.
//
// Les boutons ronds et les onglets sont natifs : ce sont des contrôles de
// navigation à forme fixe, pas des actions (`UButton`).

const props = withDefaults(
  defineProps<{
    mode?: HeaderMode;
    /** Requis en mode interne ; en mode accueil le titre vit dans `tournoi`. */
    title?: string;
    /** Courte ligne au-dessus du titre. */
    kicker?: string;
    subtitle?: string;
    back?: { label: string; to: string };
    closable?: boolean;
    tabs?: HeaderOnglet[];
    activeTab?: string;
    /** Initiale du bouton de compte (mode accueil). */
    profileInitial?: string;
    /** Tournoi en cours (mode accueil). Absent = état vide. */
    tournoi?: HeaderTournoi;
  }>(),
  {
    mode: "interne",
    title: undefined,
    kicker: undefined,
    subtitle: undefined,
    back: undefined,
    closable: false,
    tabs: undefined,
    activeTab: undefined,
    profileInitial: undefined,
    tournoi: undefined,
  },
);

const emit = defineEmits<{
  close: [];
  "tab-change": [tabId: string];
  profile: [];
  reprendre: [];
}>();

const slots = useSlots();

const isAccueil = computed(() => props.mode === "accueil");
const hasTabs = computed(() => (props.tabs?.length ?? 0) > 0);

// En mode interne, la rangée du haut n'existe que si elle porte un bouton.
const topRowVisible = computed(
  () => !!props.back || props.closable || !!slots.actions,
);

const ROUND_BUTTON_CLASS =
  "inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-(--pk-card) text-(--pk-ink)";
</script>

<template>
  <header class="px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
    <template v-if="isAccueil">
      <div class="flex items-center justify-between ps-1.5">
        <span class="text-[28px] font-bold tracking-[-0.03em] text-(--pk-ink)">
          Pétankup
        </span>
        <button
          type="button"
          aria-label="Mon compte"
          class="inline-flex size-12 items-center justify-center rounded-full bg-(--pk-ink) text-lg font-bold text-white"
          @click="emit('profile')"
        >
          {{ profileInitial }}
        </button>
      </div>

      <section
        v-if="tournoi"
        class="mt-4 rounded-(--pk-r-panel) bg-(--pk-card) p-5"
      >
        <StatutBadge statut="in_progress" live />
        <h1
          class="mt-1.5 text-[32px] leading-[1.05] font-bold tracking-[-0.03em] whitespace-pre-line text-(--pk-ink) wrap-anywhere"
        >
          {{ tournoi.titre }}
        </h1>
        <p class="mt-2.5 text-[15px] text-(--pk-subtle) tabular-nums">
          {{ tournoi.matchsJoues }}/{{ tournoi.matchsTotal }} matchs joués ·
          {{ tournoi.equipes }} équipes
        </p>
        <!-- ms-0 : `block` pousserait la flèche au bord droit. -->
        <UButton
          color="primary"
          size="xl"
          block
          trailing-icon="i-lucide-arrow-right"
          class="mt-4.5"
          :ui="{ trailingIcon: 'ms-0 size-5' }"
          @click="emit('reprendre')"
        >
          {{ tournoi.ctaLabel }}
        </UButton>
      </section>
    </template>

    <template v-else>
      <div v-if="topRowVisible" class="flex items-center gap-2.5">
        <NuxtLink
          v-if="back"
          :to="back.to"
          :aria-label="`Retour : ${back.label}`"
          :class="ROUND_BUTTON_CLASS"
        >
          <UIcon name="i-lucide-chevron-left" class="size-6" />
        </NuxtLink>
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

      <div class="px-1.5" :class="topRowVisible ? 'mt-4' : ''">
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
        class="mt-4.5 flex gap-1 rounded-(--pk-r-md) bg-(--pk-track) p-1"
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
