<script setup lang="ts">
import type { Tournament } from "../types";

// Ligne d'un tournoi dans la liste de l'accueil : image, nom, sous-info, statut.
// Purement présentationnel : la sous-info (date · lieu) est composée par l'écran.
defineProps<{
  tournament: Tournament;
  subInfo: string;
}>();

const { illustrationUrl } = useTournamentIllustration();
</script>

<template>
  <article
    class="flex min-h-21 items-center gap-3.5 rounded-(--pk-r-card) bg-(--pk-card) py-2 ps-2 pe-4"
  >
    <span class="w-20 shrink-0 overflow-hidden rounded-(--pk-r-sm) bg-(--pk-page)">
      <img
        :src="illustrationUrl(tournament)"
        alt=""
        width="840"
        height="720"
        class="w-full"
      >
    </span>

    <div class="min-w-0 flex-1">
      <h3
        class="line-clamp-2 text-lg leading-tight font-semibold text-(--pk-ink) wrap-anywhere"
      >
        {{ tournament.name }}
      </h3>
      <p class="mt-0.5 text-[15px] leading-snug wrap-anywhere text-(--pk-subtle)">
        {{ subInfo }}
      </p>
    </div>

    <StatutBadge :statut="tournament.status" class="shrink-0" />
  </article>
</template>
