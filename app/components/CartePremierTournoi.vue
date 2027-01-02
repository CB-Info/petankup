<script setup lang="ts">
// Accueil d'un joueur qui n'a encore aucun tournoi : ce qui l'attend, en trois
// étapes, et un seul bouton. L'image est petite pour que ce bouton reste au-dessus
// de la barre du bas.
import podiumImage from "~/assets/illustrations/podium.webp";

const STEPS = [
  {
    title: "Donnez-lui un nom",
    description: "Et choisissez comment on joue",
  },
  {
    title: "Ajoutez les équipes",
    description: "Un prénom suffit, sans compte",
  },
  { title: "Lancez le tournoi", description: "Les matchs sont prêts" },
];
</script>

<template>
  <section
    class="overflow-hidden rounded-(--pk-r-panel) bg-(--pk-card) px-5 pb-5"
  >
    <img
      :src="podiumImage"
      alt=""
      width="840"
      height="720"
      class="mx-auto -mt-2 -mb-3.5 w-full max-w-50"
    >
    <h2
      class="text-[31px] leading-[1.02] font-bold tracking-[-0.03em] text-(--pk-ink)"
    >
      Créez votre premier tournoi
    </h2>
    <ol class="mt-3.5 mb-4.5 space-y-2">
      <li
        v-for="(step, stepIndex) in STEPS"
        :key="step.title"
        class="flex min-h-12.5 items-center gap-3.5"
      >
        <span
          aria-hidden="true"
          class="flex size-8.5 shrink-0 items-center justify-center rounded-full bg-(--pk-page) text-base font-bold text-(--pk-ink)"
        >
          {{ stepIndex + 1 }}
        </span>
        <span>
          <span class="block text-[17px] leading-tight font-semibold text-(--pk-ink)">
            {{ step.title }}
          </span>
          <span class="block text-[15px] text-(--pk-subtle)">
            {{ step.description }}
          </span>
        </span>
      </li>
    </ol>
    <UButton to="/tournaments/new" color="primary" size="xl" block>
      Commencer
    </UButton>
  </section>
</template>
