<script setup lang="ts">
// En-tête de colonnes du classement. Statique : les largeurs (V/D 28px, écart
// 44px), le gap (10px) et le padding horizontal (16px) DOIVENT rester alignés
// sur ceux de LigneClassement.
</script>

<template>
  <div class="flex gap-2.5 px-4 text-sm text-(--pk-subtle)">
    <span class="flex-1">Classement</span>
    <span class="w-7 text-center">V</span>
    <span class="w-7 text-center">D</span>
    <span class="w-11 text-right">Écart</span>
  </div>
</template>
