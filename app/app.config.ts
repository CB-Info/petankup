// Thème « Atelier » : rôles sémantiques Nuxt UI et habillage commun des
// composants (rampes et variables dans assets/css/main.css).
//   primary = flame (orange du cochonnet), secondary = gold (doré du podium),
//   success = green, error = danger.
//
// Boutons, champs et fenêtres prennent ici leur forme : un écran ne redonne ni
// couleur, ni rayon, ni taille de texte, seulement sa mise en page.
const FIELD_BASE_CLASS =
  'min-h-13 rounded-(--pk-r-md) bg-(--pk-card) text-base text-(--pk-ink) ring-0 placeholder:text-(--pk-subtle)'

// Champ où l'on écrit, posé sur la page grise : contour noir, comme un choix
// sélectionné.
const FOCUSED_FIELD_CLASS =
  'focus-visible:ring-0 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-(--pk-ink)'

// Listes déroulantes et menus : blancs, pour se détacher de la page grise.
const FLOATING_LIST_CLASS = 'rounded-(--pk-r-md) bg-(--pk-card)'

export default defineAppConfig({
  ui: {
    colors: {
      primary: 'flame',
      secondary: 'gold',
      success: 'green',
      error: 'danger',
      neutral: 'zinc',
    },
    button: {
      slots: {
        base: 'rounded-(--pk-r-md) font-semibold',
      },
      variants: {
        color: {
          // Bouton blanc, sur l'écran de nuit.
          light: '',
        },
        variant: {
          // Bordure pointillée des boutons « ajouter ».
          dashed: '',
        },
        size: {
          sm: { base: 'min-h-11 px-3.5 text-sm' },
          md: { base: 'min-h-11 px-4 text-base' },
          lg: { base: 'min-h-13 px-4 text-base' },
          xl: { base: 'min-h-14 px-5 text-[17px]' },
        },
      },
      compoundVariants: [
        // Texte presque noir sur l'orange : le blanc n'y est pas assez lisible.
        {
          color: 'primary',
          variant: 'solid',
          class:
            'bg-primary-500 text-primary-950 hover:bg-primary-400 active:bg-primary-400 disabled:bg-(--pk-track) aria-disabled:bg-(--pk-track) disabled:text-(--pk-subtle) aria-disabled:text-(--pk-subtle)',
        },
        {
          color: 'light',
          variant: 'solid',
          class:
            'bg-(--pk-on-night) text-(--pk-ink) hover:bg-white/90 active:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--pk-on-night)',
        },
        {
          color: 'neutral',
          variant: 'solid',
          class:
            'disabled:bg-(--pk-track) aria-disabled:bg-(--pk-track) disabled:text-(--pk-subtle) aria-disabled:text-(--pk-subtle)',
        },
        // Bouton secondaire : blanc plein, sans contour.
        {
          color: 'neutral',
          variant: 'outline',
          class: 'bg-(--pk-card) ring-0 hover:bg-(--pk-track) active:bg-(--pk-track)',
        },
        {
          color: 'primary',
          variant: 'dashed',
          class:
            'border-2 border-dashed border-(--ui-border-accented) text-(--pk-ink) hover:bg-(--pk-card) active:bg-(--pk-card) disabled:bg-transparent aria-disabled:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        },
      ],
    },
    input: {
      // `soft` : champ gris, posé dans un bloc blanc.
      variants: {
        variant: {
          outline: FIELD_BASE_CLASS,
          soft: `${FIELD_BASE_CLASS} min-h-14 bg-(--pk-page)`,
        },
      },
      compoundVariants: [
        { variant: ['outline', 'soft'], class: 'px-4 md:text-base' },
        // `xl` : champ d'un écran de création, où la saisie est l'essentiel.
        {
          size: 'xl',
          variant: 'outline',
          class: `min-h-14.5 px-4.5 text-[17px] font-semibold md:text-[17px] ${FOCUSED_FIELD_CLASS}`,
        },
        { leading: true, variant: 'outline', class: 'ps-11' },
        { trailing: true, variant: 'outline', class: 'pe-11' },
      ],
    },
    textarea: {
      variants: { variant: { outline: `${FIELD_BASE_CLASS} py-3.5` } },
      compoundVariants: [
        { variant: 'outline', class: `px-4 md:text-base ${FOCUSED_FIELD_CLASS}` },
      ],
    },
    selectMenu: {
      slots: { content: FLOATING_LIST_CLASS },
      variants: { variant: { outline: FIELD_BASE_CLASS } },
      compoundVariants: [
        { variant: 'outline', class: 'ps-4 md:text-base' },
      ],
    },
    dropdownMenu: {
      slots: { content: FLOATING_LIST_CLASS },
    },
    // Initiales d'un joueur, sur un bloc blanc.
    avatar: {
      slots: {
        root: 'bg-(--pk-page)',
        fallback: 'font-bold text-(--pk-ink) uppercase',
      },
    },
    badge: {
      variants: {
        size: { sm: 'rounded-full px-2.5 py-0.5 text-sm', md: 'rounded-full px-2.5 py-0.5 text-sm' },
      },
    },
    formField: {
      slots: { label: 'text-[15px] font-semibold text-(--pk-ink)' },
    },
    modal: {
      slots: {
        // La croix est posée par-dessus : un titre long s'arrête avant elle.
        wrapper: 'pe-11',
        title: 'text-[22px] font-bold leading-tight tracking-[-0.03em]',
      },
      variants: {
        fullscreen: {
          false: { content: 'rounded-(--pk-r-panel) divide-y-0 ring-0' },
        },
        overlay: {
          true: { overlay: 'bg-(--pk-ink)/50' },
        },
      },
    },
    toast: {
      slots: { root: 'rounded-(--pk-r-card) bg-(--pk-card)' },
    },
  },
})
