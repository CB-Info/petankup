<script lang="ts">
// Joueur affiché sur la carte : nom déjà résolu par l'écran (pseudo live ou
// snapshot) + userId pour lier vers le profil. userId null = joueur libre,
// rendu en texte simple (pas de profil, jamais de lien).
export type CarteEquipePlayer = {
  displayName: string;
  userId: string | null;
  // Invité qui n'a pas encore répondu ; connu de celui qui l'a invité.
  isPending?: boolean;
};
</script>

<script setup lang="ts">
// Carte d'une équipe dans la liste du tournoi : nom, ligne des joueurs
// (séparés par « · », les joueurs à compte liant vers leur profil), boutons
// éditer/supprimer. Le composant SIGNALE les intentions via les emits
// `edit`/`delete` — il ne modifie ni ne supprime rien lui-même. L'en-tête de
// liste (« N équipes inscrites ») et le bouton « Ajouter une équipe » vivent
// dans l'écran, pas ici.
//
// Deux états d'actions DISTINCTS (ne pas fusionner) :
// - `showActions: false` → boutons masqués (l'utilisateur n'a pas le droit,
//   ex. non-owner) ;
// - `deleteDisabled: true` → suppression visible mais désactivée (tournoi
//   lancé : une équipe se corrige encore, elle ne se supprime plus).

withDefaults(
  defineProps<{
    name: string;
    players: CarteEquipePlayer[];
    showActions?: boolean;
    deleteDisabled?: boolean;
  }>(),
  {
    showActions: true,
    deleteDisabled: false,
  },
);

const emit = defineEmits<{
  edit: [];
  delete: [];
}>();
</script>

<template>
  <article
    class="overflow-hidden rounded-(--pk-r-card) bg-(--pk-card)"
  >
    <div class="flex min-h-19 items-center gap-3 py-3 ps-4.5 pe-3">
      <div class="min-w-0 flex-1">
        <h3
          class="text-lg leading-tight font-semibold text-(--pk-ink) wrap-anywhere"
        >
          {{ name }}
        </h3>
        <!-- Rendu au repos identique à l'ancienne string jointe par « · » ;
             seule l'interactivité s'ajoute sur les joueurs à compte. -->
        <p class="mt-0.5 text-[15px] leading-snug wrap-anywhere text-(--pk-subtle)">
          <template
            v-for="(player, playerIndex) in players"
            :key="playerIndex"
          >
            <span v-if="playerIndex > 0"> · </span>
            <!-- py-2 sur un élément inline : n'affecte pas la hauteur de
                 ligne (rendu au repos inchangé) mais agrandit la zone de
                 tap verticale — mobile-first. -->
            <NuxtLink
              v-if="player.userId !== null"
              :to="`/profile/${player.userId}`"
              :aria-label="`Voir le profil de ${player.displayName}`"
              class="py-2 hover:underline active:underline focus-visible:outline-2 focus-visible:outline-primary"
            >{{ player.displayName }}</NuxtLink>
            <span v-else>{{ player.displayName }}<template v-if="player.isPending"> (en attente)</template></span>
          </template>
        </p>
      </div>

      <div v-if="showActions" class="flex shrink-0 gap-1.5">
        <UButton
          icon="i-lucide-pencil"
          color="neutral"
          variant="ghost"
          square
          :aria-label="`Modifier l'équipe ${name}`"
          class="size-11 justify-center rounded-full bg-(--pk-page)"
          @click="emit('edit')"
        />
        <UButton
          icon="i-lucide-trash-2"
          color="error"
          variant="soft"
          square
          :disabled="deleteDisabled"
          :aria-label="`Supprimer l'équipe ${name}`"
          class="size-11 justify-center rounded-full"
          @click="emit('delete')"
        />
      </div>
    </div>
  </article>
</template>
