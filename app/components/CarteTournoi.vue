<script setup lang="ts">
import type { TournamentStatus } from "../types";

// Ligne d'un tournoi dans la liste de l'accueil : nom, sous-info, statut à
// droite. Purement présentationnel : la sous-info (date · lieu, ou « En cours ·
// 3/6 matchs ») est composée par l'écran.

defineProps<{
  name: string;
  subInfo: string;
  status: TournamentStatus;
}>();
</script>

<template>
  <article
    class="flex min-h-19 items-center gap-3 rounded-(--pk-r-card) bg-(--pk-card) px-4.5 py-3"
  >
    <div class="min-w-0 flex-1">
      <h3 class="truncate text-lg leading-tight font-semibold text-(--pk-ink)">
        {{ name }}
      </h3>
      <p class="mt-0.5 truncate text-[15px] text-(--pk-subtle)">
        {{ subInfo }}
      </p>
    </div>

    <StatutBadge :statut="status" class="shrink-0" />
  </article>
</template>
