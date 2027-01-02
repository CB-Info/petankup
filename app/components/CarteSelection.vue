<script setup lang="ts">
// Sélecteur en cartes (Visibilité, Format, et futures options). ENVELOPPE
// URadioGroup variant="card" : la sélection, le v-model, la navigation
// clavier et l'accessibilité sont natifs — le composant n'ajoute que
// l'habillage Atelier (pastille d'icône, titre, sous-texte, contour noir et
// coche sur l'option active). `indicator="hidden"` masque le point
// radio natif : la coche est l'unique indicateur de sélection.
//
// La disposition interne est couplée à `columns` (2 ou 3 → verticale :
// pastille au-dessus du titre ; 1 → horizontale : pastille · texte · coche)
// car les cas actuels tombent ainsi. Si un jour une carte pleine largeur
// doit être verticale, découpler via une prop `layout` dédiée. À 3 colonnes
// (format du match libre) le titre est réduit pour tenir sur une ligne.

type CarteSelectionOption = {
  value: string;
  label: string;
  description?: string;
  icon?: string;
  /** Illustration à gauche, à la place de l'icône (cartes pleine largeur). */
  image?: string;
};

const props = withDefaults(
  defineProps<{
    options: CarteSelectionOption[];
    name?: string;
    /**
     * 2 = cartes côte à côte (Visibilité), 1 = pleine largeur (Format de
     * tournoi), 3 = trois cartes serrées (Format du match libre).
     */
    columns?: 1 | 2 | 3;
  }>(),
  {
    name: undefined,
    columns: 1,
  },
);

const model = defineModel<string>();

const isHorizontal = computed(() => props.columns === 1);

// Le sous-texte et l'icône passent sous des clés que URadioGroup ne connaît
// pas (`subtext` ≠ `description`, `badgeIcon` ≠ `icon`) : avec les clés
// natives, il les rendrait lui-même en plus, hors du flux flex — tout le
// contenu de la carte est rendu dans le slot #label.
const radioItems = computed(() =>
  props.options.map((option) => ({
    value: option.value,
    label: option.label,
    badgeIcon: option.icon,
    image: option.image,
    subtext: option.description,
  })),
);

const hasImages = computed(() =>
  props.options.some((option) => option.image !== undefined),
);

const FIELDSET_CLASS_BY_COLUMNS: Record<1 | 2 | 3, string> = {
  1: "flex w-full flex-col gap-2.75",
  2: "grid w-full grid-cols-2 gap-2.75",
  3: "grid w-full grid-cols-3 gap-2.75",
};

const fieldsetClass = computed(() => FIELDSET_CLASS_BY_COLUMNS[props.columns]);

const labelSizeClass = computed(() => {
  if (hasImages.value) return "text-[22px] tracking-[-0.03em]";
  return props.columns === 3 ? "text-[15px]" : "text-[17px]";
});
</script>

<template>
  <URadioGroup
    v-model="model"
    :items="radioItems"
    :name="name"
    variant="card"
    indicator="hidden"
    :ui="{
      fieldset: fieldsetClass,
      item: [
        hasImages ? 'py-2.5 ps-2 pe-4' : 'p-4',
        'relative w-full rounded-(--pk-r-card) border-0 bg-(--pk-card) has-data-[state=checked]:bg-(--pk-card) has-data-[state=checked]:inset-ring-3 has-data-[state=checked]:inset-ring-(--pk-ink)',
      ],
      // text-left : neutralise le `text-center` que la variante
      // indicator=hidden du thème pose sur le wrapper.
      wrapper: 'w-full text-left',
      label: 'w-full',
    }"
  >
    <template #label="{ item, modelValue }">
      <span
        class="flex w-full text-left"
        :class="isHorizontal ? 'items-center gap-2.5' : 'flex-col items-start'"
      >
        <img
          v-if="item.image"
          :src="item.image"
          alt=""
          width="840"
          height="720"
          class="w-31.5 shrink-0"
        >
        <span
          v-if="item.badgeIcon"
          class="flex size-9 shrink-0 items-center justify-center rounded-(--pk-r-sm)"
          :class="[
            item.value === modelValue
              ? 'bg-(--pk-ink) text-white'
              : 'bg-(--pk-page) text-(--pk-ink)',
            isHorizontal ? '' : 'mb-2.5',
          ]"
        >
          <UIcon :name="item.badgeIcon" class="size-4.5" />
        </span>

        <span class="min-w-0" :class="isHorizontal ? 'flex-1' : ''">
          <span
            class="block leading-tight font-bold text-(--pk-ink)"
            :class="labelSizeClass"
          >
            {{ item.label }}
          </span>
          <span
            v-if="item.subtext"
            class="mt-1 block text-(--pk-subtle)"
            :class="hasImages ? 'text-[15px] leading-snug' : 'text-sm'"
          >
            {{ item.subtext }}
          </span>
        </span>

        <!-- Coche : uniquement sur l'option active (le point radio
             natif est masqué, ceci est l'indicateur de sélection). Une carte
             illustrée s'en passe : le contour suffit.
             Verticale : absolue haut-droite ; horizontale : fin de ligne. -->
        <span
          v-if="item.value === modelValue && !hasImages"
          class="flex size-6 shrink-0 items-center justify-center rounded-full bg-(--pk-ink)"
          :class="isHorizontal ? '' : 'absolute top-3 right-3'"
        >
          <UIcon name="i-lucide-check" class="size-4 text-white" />
        </span>
      </span>
    </template>
  </URadioGroup>
</template>
