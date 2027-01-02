<script setup lang="ts">
// Une question d'un parcours « une question par écran » : un grand titre, puis
// sa réponse. Une question fermée reste montée, pour garder sa saisie quand on y
// revient.
//
// Pas de UStepper : il montre le titre de toutes les étapes, alors qu'ici seule
// la question en cours compte. L'avancement est dans l'en-tête (`AppHeader`).
const props = defineProps<{
  isOpen: boolean;
  question: string;
  /** La question attend un texte : son champ prend le curseur. */
  asksForText?: boolean;
}>();

const heading = useTemplateRef<HTMLElement>("heading");
const content = useTemplateRef<HTMLElement>("content");

// La question qui s'ouvre prend le focus : un lecteur d'écran la lit, et le
// clavier est prêt quand il faut écrire.
watch(
  () => props.isOpen,
  async (isOpen) => {
    if (!isOpen) return;
    // Un élément encore caché par v-show refuserait le focus.
    await nextTick();
    const textField =
      content.value?.querySelector<HTMLElement>("input, textarea");
    const target = props.asksForText ? textField : heading.value;
    target?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  },
);
</script>

<template>
  <section v-show="isOpen" ref="content" class="pt-2">
    <h2
      ref="heading"
      tabindex="-1"
      class="mb-5 px-1.5 text-[36px] leading-[1.04] font-bold tracking-[-0.03em] text-(--pk-ink) outline-none max-[340px]:text-[31px]"
    >
      {{ question }}
    </h2>
    <slot />
  </section>
</template>
