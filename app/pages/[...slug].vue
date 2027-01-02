<script setup lang="ts">
import matchImage from "~/assets/illustrations/partie.webp";

// Sans cela, l'en-tête de la page quittée resterait affiché.
const { clear: clearHeader } = useAppHeader();
clearHeader();

useHead({ title: "Page introuvable — Pétankup" });
</script>

<template>
  <div class="flex flex-col items-center py-12 text-center">
    <img :src="matchImage" alt="" width="840" height="720" class="w-60">
    <h1
      class="mt-4 text-[34px] leading-none font-bold tracking-[-0.03em] text-(--pk-ink)"
    >
      Page introuvable
    </h1>
    <p class="mt-3 text-[17px] text-balance text-(--pk-subtle)">
      Elle n'existe pas, ou elle a été déplacée.
    </p>
    <UButton to="/" color="primary" block size="xl" class="mt-7">
      Retour à l'accueil
    </UButton>
  </div>
</template>
