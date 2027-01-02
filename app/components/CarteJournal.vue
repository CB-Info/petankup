<script lang="ts">
export type JournalBadgeTone = "gold" | "ink" | "neutral";
</script>

<script setup lang="ts">
// Une ligne du journal de bord : ce qu'on a obtenu à gauche, ce qu'on a joué au
// milieu, le score à droite. Le tournoi et la simple partie y mettent leur
// contenu.
//
// `interactive` : la page enveloppe la carte d'un lien ; un chevron le montre.
defineProps<{
  badge: string;
  /** Le résultat en toutes lettres, pour un lecteur d'écran. */
  badgeLabel: string;
  badgeTone: JournalBadgeTone;
  title: string;
  details: string[];
  score: string;
  interactive?: boolean;
}>();

const BADGE_CLASS_BY_TONE: Record<JournalBadgeTone, string> = {
  gold: "bg-secondary text-(--pk-ink)",
  ink: "bg-(--pk-ink) text-white",
  neutral: "bg-(--pk-page) text-(--pk-ink)",
};
</script>

<template>
  <article
    class="flex items-center gap-3.5 rounded-(--pk-r-card) bg-(--pk-card) p-3.5"
  >
    <span
      class="flex size-13 shrink-0 items-center justify-center rounded-(--pk-r-sm) text-[22px] font-bold tracking-[-0.03em]"
      :class="BADGE_CLASS_BY_TONE[badgeTone]"
    >
      <span aria-hidden="true">{{ badge }}</span>
      <span class="sr-only">{{ badgeLabel }}</span>
    </span>

    <div class="min-w-0 flex-1">
      <h3
        class="line-clamp-2 text-lg leading-tight font-semibold text-(--pk-ink) wrap-anywhere"
      >
        {{ title }}
      </h3>
      <p
        v-for="detail in details"
        :key="detail"
        class="mt-0.5 text-[15px] leading-snug text-(--pk-subtle) wrap-anywhere"
      >
        {{ detail }}
      </p>
    </div>

    <p
      class="shrink-0 text-[17px] font-semibold text-(--pk-ink) tabular-nums"
    >
      {{ score }}
    </p>
    <UIcon
      v-if="interactive"
      name="i-lucide-chevron-right"
      class="-ms-1.5 size-5 shrink-0 text-(--pk-subtle)"
    />
  </article>
</template>
