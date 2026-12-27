<script setup lang="ts">
// Liens vers les deux pages légales, en bas d'un écran.
</script>

<template>
  <nav
    aria-label="Informations légales"
    class="flex flex-wrap justify-center gap-x-5 font-sans text-sm text-(--pk-subtle)"
  >
    <NuxtLink
      to="/conditions"
      class="inline-flex min-h-11 items-center underline"
    >
      Conditions d’utilisation
    </NuxtLink>
    <NuxtLink
      to="/donnees-personnelles"
      class="inline-flex min-h-11 items-center underline"
    >
      Données personnelles
    </NuxtLink>
  </nav>
</template>
