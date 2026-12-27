<script setup lang="ts">
// Cadre commun aux conditions d'utilisation et aux données personnelles.
//
// Ces pages n'utilisent pas le layout par défaut : il remplacerait le texte par
// l'écran de première connexion, alors qu'on doit pouvoir le lire avant de
// choisir son pseudo. Elles s'ouvrent aussi sans compte (`redirectOptions.exclude`
// dans nuxt.config.ts).
defineProps<{
  title: string;
  lastUpdate: string;
}>();
</script>

<template>
  <div class="min-h-screen bg-default text-default">
    <div class="mx-auto max-w-2xl">
      <AppHeader
        mode="interne"
        kicker="Pétankup"
        :title="title"
        :back="{ label: 'Accueil', to: '/' }"
      />

      <main
        class="space-y-3 px-4.5 pt-5.5 pb-10 font-sans text-[15px] leading-relaxed text-(--pk-ink) [&_a]:font-semibold [&_a]:text-primary-700 [&_a]:underline [&_a]:wrap-anywhere [&_h2]:pt-4 [&_h2]:font-disp [&_h2]:text-[19px] [&_h2]:leading-snug [&_h2]:font-extrabold [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:ps-5"
      >
        <slot />

        <p class="pt-4 text-sm text-(--pk-subtle)">
          Dernière mise à jour : {{ lastUpdate }}.
        </p>
      </main>
    </div>
  </div>
</template>
