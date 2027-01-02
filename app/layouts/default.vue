<script setup lang="ts">
// Layout shell : header unique + zone de contenu centrée mobile-first.
// Couleurs neutres servies par les utilitaires sémantiques Nuxt UI
// (thème « Atelier », mode clair uniquement — pas de bascule dark).
//
// Une seule source de header : AppHeader est monté ICI, une fois, piloté par
// l'état de `useAppHeader`. Chaque page déclare sa config dans son setup.
// La déconnexion ne vit plus dans le layout : elle est accessible via /account
// (page profil → « Modifier mes infos »), donc aucun bouton logout ici.

import type { DropdownMenuItem } from "@nuxt/ui";
import type { AppHeaderState, HeaderMenuItem } from "~/composables/useAppHeader";

const { state: header } = useAppHeader();

// Première connexion : tant que le joueur n'a pas confirmé son profil, l'écran
// qui le lui demande remplace la page. Un visiteur sans compte, ou un profil qui
// ne se charge pas, garde la page.
const profileStore = useProfileStore();
const { currentProfile, profileNeedsConfirmation } = storeToRefs(profileStore);
const { currentUserId } = storeToRefs(useIdentityStore());

watch(
  currentUserId,
  (userId) => {
    if (userId !== null) void profileStore.loadCurrentProfile();
  },
  { immediate: true },
);

// Barre du bas : sur l'accueil et sur son propre profil seulement.
const route = useRoute();
const activeMainTab = computed(() =>
  mainTabOf(
    {
      path: route.path,
      isProfilePreview: route.query.preview === "stranger",
    },
    currentUserId.value,
  ),
);

// On retire les callbacks (on*), `actions` et `menuItems` avant de v-bind : les
// on* deviendraient des listeners en double avec les @… ci-dessous, et les deux
// autres passent par le slot, pas par une prop d'AppHeader.
//
// `header.value` est DeepReadonly (readonly() côté composable) alors qu'AppHeader
// attend des props mutables (ses tableaux, ex. `tabs`). On ne fait que lire ici,
// donc l'assertion locale vers AppHeaderState est sûre.
const headerProps = computed(() => {
  if (!header.value) return null;
  const {
    onClose,
    onTabChange,
    actions,
    menuItems,
    ...props
  } = header.value as AppHeaderState;
  return props;
});

const headerActions = computed(() => header.value?.actions ?? []);

function toDropdownItem(menuItem: HeaderMenuItem): DropdownMenuItem {
  return {
    label: menuItem.label,
    icon: menuItem.icon,
    color: menuItem.isDestructive ? "error" : undefined,
    onSelect: menuItem.onSelect,
  };
}

const dropdownItems = computed(() =>
  (header.value?.menuItems ?? []).map(toDropdownItem),
);

const hasHeaderButtons = computed(
  () => headerActions.value.length > 0 || dropdownItems.value.length > 0,
);

// Relais des emits vers les callbacks de l'état (fonctions nommées plutôt
// qu'expressions inline : lisibilité + narrowing TS propre).
function handleClose() {
  header.value?.onClose?.();
}
function handleTabChange(tabId: string) {
  header.value?.onTabChange?.(tabId);
}
</script>

<template>
  <div class="min-h-screen bg-default text-default">
    <div class="mx-auto max-w-2xl">
      <PremiereConnexion
        v-if="profileNeedsConfirmation && currentProfile !== null"
        :initial-display-name="currentProfile.displayName"
      />
      <template v-else>
        <AppHeader
          v-if="headerProps"
          v-bind="headerProps"
          :has-actions="hasHeaderButtons"
          @close="handleClose"
          @tab-change="handleTabChange"
        >
          <template #actions>
            <button
              v-for="action in headerActions"
              :key="action.id"
              type="button"
              :aria-label="action.ariaLabel"
              class="inline-flex h-12 items-center justify-center rounded-full bg-(--pk-card) text-(--pk-ink)"
              :class="action.label ? 'px-4.5' : 'w-12'"
              @click="action.onClick"
            >
              <span v-if="action.label" class="text-base font-semibold">
                {{ action.label }}
              </span>
              <UIcon v-else :name="action.icon" class="size-5.5" />
            </button>
            <UDropdownMenu
              v-if="dropdownItems.length"
              :items="dropdownItems"
              :content="{ align: 'end' }"
              :ui="{
                content: 'min-w-56',
                item: 'min-h-12 items-center gap-2.5 px-3.5 text-base',
                itemLeadingIcon: 'size-4.5',
              }"
            >
              <button
                type="button"
                aria-label="Autres actions"
                class="inline-flex size-12 items-center justify-center rounded-full bg-(--pk-card) text-(--pk-ink)"
              >
                <UIcon name="i-lucide-ellipsis" class="size-6" />
              </button>
            </UDropdownMenu>
          </template>
        </AppHeader>

        <!-- La place de la barre du bas : elle flotte au-dessus de la page. -->
        <main class="px-4 pt-4.5" :class="activeMainTab ? 'pb-32' : 'pb-10'">
          <slot />
        </main>

        <BarreOnglets
          v-if="activeMainTab && currentUserId"
          :active-tab="activeMainTab"
          :profile-path="profilePathOf(currentUserId)"
        />
      </template>
    </div>
  </div>
</template>
