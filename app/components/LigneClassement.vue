<script setup lang="ts">
// Ligne du classement : rang, nom d'équipe, colonnes V / D / écart. La première
// place se lit en blanc sur noir. Le composant formate le signe de l'écart
// (« +11 », « -13 ») ; il ne calcule ni rang ni stats.
// L'alignement des colonnes est partagé avec LigneClassementEntete — toute
// modification de largeur/gap doit être répercutée des deux côtés.

const props = defineProps<{
  rank: number;
  teamName: string;
  wins: number;
  losses: number;
  diff: number;
  /** Équipe qualifiée pour la phase finale (classement de poule). */
  isQualified?: boolean;
}>();

const isLeader = computed(() => props.rank === 1);

const formattedDiff = computed(() =>
  props.diff > 0 ? `+${props.diff}` : String(props.diff),
);

const secondaryTextClass = computed(() =>
  isLeader.value ? "text-(--pk-on-night-subtle)" : "text-(--pk-subtle)",
);

const diffClass = computed(() => {
  if (isLeader.value) return "text-white";
  if (props.diff > 0) return "text-success";
  if (props.diff < 0) return "text-primary";
  return "text-(--pk-ink)"; // écart nul : ni gain ni perte, encre neutre
});
</script>

<template>
  <div
    class="flex min-h-16 items-center gap-2.5 rounded-(--pk-r-md) px-4 py-2.5 tabular-nums"
    :class="
      isLeader
        ? 'bg-(--pk-ink) text-white'
        : 'bg-(--pk-card) text-(--pk-ink)'
    "
  >
    <span class="w-6 shrink-0 text-2xl font-bold tracking-[-0.03em]">
      {{ rank }}
    </span>

    <div class="min-w-0 flex-1">
      <h3 class="truncate text-[17px] leading-tight font-semibold">
        {{ teamName }}
      </h3>
      <p v-if="isQualified" class="text-sm" :class="secondaryTextClass">
        Qualifiée
      </p>
    </div>

    <span class="w-7 text-center text-base font-semibold">{{ wins }}</span>

    <span class="w-7 text-center text-base" :class="secondaryTextClass">
      {{ losses }}
    </span>

    <span class="w-11 text-right text-base font-bold" :class="diffClass">
      {{ formattedDiff }}
    </span>
  </div>
</template>
