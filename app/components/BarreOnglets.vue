<script setup lang="ts">
// Barre du bas, sur les deux pages d'onglet : Accueil, « + », Profil. Le « + »
// ouvre le choix de ce qu'on crée, au-dessus de la barre.
import matchImage from "~/assets/illustrations/partie.webp";
import podiumImage from "~/assets/illustrations/podium.webp";
import type { MainTab } from "../utils/main-navigation";

const props = defineProps<{
  activeTab: MainTab;
  profilePath: string;
}>();

const tabs = computed(() => ({
  home: { label: "Accueil", icon: "i-lucide-house", to: "/" },
  profile: {
    label: "Profil",
    icon: "i-lucide-user-round",
    to: props.profilePath,
  },
}));

const isCreationOpen = ref(false);

function closeCreation() {
  isCreationOpen.value = false;
}

// Même place pour la barre et pour la croix qui recouvre le « + ».
const BAR_POSITION_CLASS =
  "px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]";
// La page s'efface sous la barre, sauf quand le voile la couvre déjà.
const PAGE_FADE_CLASS =
  "bg-linear-to-t from-(--pk-page) from-45% to-transparent";
const ROUND_BUTTON_CLASS =
  "flex size-14 items-center justify-center rounded-full";

function tabClass(tab: MainTab): string {
  return tab === props.activeTab
    ? "bg-(--pk-page) font-bold text-(--pk-ink)"
    : "font-medium text-(--pk-subtle)";
}
</script>

<template>
  <div>
    <div
      class="pointer-events-none fixed inset-x-0 bottom-0 z-30 pt-12"
      :class="[BAR_POSITION_CLASS, isCreationOpen ? '' : PAGE_FADE_CLASS]"
    >
      <nav
        aria-label="Navigation principale"
        class="pointer-events-auto mx-auto grid h-17 max-w-lg grid-cols-[1fr_auto_1fr] items-stretch gap-1.5 rounded-full bg-(--pk-card) p-1.5 shadow-lg"
      >
        <NuxtLink
          :to="tabs.home.to"
          :aria-current="activeTab === 'home' ? 'page' : undefined"
          class="flex flex-col items-center justify-center gap-0.5 rounded-full text-sm leading-tight"
          :class="tabClass('home')"
        >
          <UIcon :name="tabs.home.icon" class="size-6" />
          {{ tabs.home.label }}
        </NuxtLink>

        <button
          type="button"
          aria-label="Créer"
          aria-haspopup="dialog"
          :aria-expanded="isCreationOpen"
          class="bg-primary-500 text-primary-950"
          :class="ROUND_BUTTON_CLASS"
          @click="isCreationOpen = true"
        >
          <UIcon name="i-lucide-plus" class="size-7" />
        </button>

        <NuxtLink
          :to="tabs.profile.to"
          :aria-current="activeTab === 'profile' ? 'page' : undefined"
          class="flex flex-col items-center justify-center gap-0.5 rounded-full text-sm leading-tight"
          :class="tabClass('profile')"
        >
          <UIcon :name="tabs.profile.icon" class="size-6" />
          {{ tabs.profile.label }}
        </NuxtLink>
      </nav>
    </div>

    <!-- Sans portail, pour que la barre reste claire au-dessus du voile. La
         fenêtre couvre l'écran : toucher hors du panneau la ferme. -->
    <UModal
      v-model:open="isCreationOpen"
      fullscreen
      :portal="false"
      title="Créer"
      :ui="{ overlay: 'z-20', content: 'z-40 bg-transparent' }"
    >
      <template #content>
        <div
          class="flex h-full flex-col justify-end gap-3"
          :class="BAR_POSITION_CLASS"
          @click.self="closeCreation"
        >
          <section
            class="mx-auto w-full max-w-lg rounded-(--pk-r-panel) bg-(--pk-page) px-3 pt-5 pb-3"
          >
            <h2
              class="px-2 text-[28px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)"
            >
              Créer
            </h2>
            <div class="mt-3 grid grid-cols-2 gap-3">
              <TuileCreation
                label="Nouveau tournoi"
                to="/tournaments/new"
                :image="podiumImage"
                @click="closeCreation"
              />
              <TuileCreation
                label="Match libre"
                to="/free-matches/new"
                :image="matchImage"
                @click="closeCreation"
              />
            </div>
          </section>

          <div
            class="flex h-17 shrink-0 items-center justify-center"
            @click.self="closeCreation"
          >
            <button
              type="button"
              aria-label="Fermer"
              class="bg-(--pk-ink) text-white"
              :class="ROUND_BUTTON_CLASS"
              @click="closeCreation"
            >
              <UIcon name="i-lucide-x" class="size-7" />
            </button>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
