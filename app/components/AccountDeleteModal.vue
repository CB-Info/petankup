<script setup lang="ts">
// Confirmation de la suppression du compte. Elle dit ce qui part et ce qui
// reste, puis demande de retaper le pseudo : rien ne se récupère ensuite. Même
// motif que les autres confirmations : le composant signale `confirmed`, la
// page agit.
import type { OrganizedTournaments } from "../utils/account-deletion";

const props = defineProps<{
  open: boolean;
  displayName: string;
  organizedTournaments: OrganizedTournaments;
  isSubmitting?: boolean;
}>();

const emit = defineEmits<{
  (e: "update:open", value: boolean): void;
  (e: "confirmed"): void;
}>();

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit("update:open", value),
});

const typedName = ref("");

// Une confirmation abandonnée ne doit pas rester prête à partir.
watch(
  () => props.open,
  () => {
    typedName.value = "";
  },
);

const canConfirm = computed(() =>
  confirmsDisplayName(typedName.value, props.displayName),
);

function confirm() {
  if (canConfirm.value && !props.isSubmitting) emit("confirmed");
}
</script>

<template>
  <UModal
    v-model:open="openModel"
    title="Supprimer mon compte"
    :dismissible="!isSubmitting"
  >
    <template #body>
      <div class="space-y-4 text-sm text-default">
        <p class="font-semibold">
          C’est immédiat et définitif : un compte supprimé ne se récupère pas.
        </p>

        <div class="space-y-1">
          <h3 class="font-semibold">Ce qui est supprimé</h3>
          <ul class="list-disc space-y-1 ps-5">
            <li>
              Votre adresse e-mail, votre profil, vos statistiques et vos amis.
            </li>
            <li v-if="organizedTournaments.deletedNames.length > 0">
              Vos tournois en brouillon ou en cours :
              <strong class="wrap-anywhere">{{
                organizedTournaments.deletedNames.join(", ")
              }}</strong
              >.
            </li>
          </ul>
        </div>

        <div class="space-y-1">
          <h3 class="font-semibold">Ce qui reste</h3>
          <ul class="list-disc space-y-1 ps-5">
            <li>
              Les scores de vos parties avec d’autres comptes. Votre nom y
              devient « Joueur supprimé ».
            </li>
            <li v-if="organizedTournaments.completedNames.length > 0">
              Vos tournois terminés, si un autre joueur y est relié à son compte :
              <strong class="wrap-anywhere">{{
                organizedTournaments.completedNames.join(", ")
              }}</strong
              >. Plus personne ne pourra les modifier. Les autres sont
              supprimés.
            </li>
            <li>
              Votre pseudo, dans les parties dont vous vous êtes déjà retiré.
            </li>
          </ul>
        </div>

        <UFormField :label="`Pour confirmer, écrivez votre pseudo : ${displayName}`">
          <UInput
            v-model="typedName"
            autocomplete="off"
            autocapitalize="off"
            :disabled="isSubmitting"
            size="xl"
            class="w-full"
            @keydown.enter="confirm"
          />
        </UFormField>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2">
        <UButton
          color="error"
          size="xl"
          :loading="isSubmitting"
          :disabled="!canConfirm"
          block
          @click="confirm"
        >
          Supprimer définitivement
        </UButton>
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          :disabled="isSubmitting"
          block
          @click="openModel = false"
        >
          Annuler
        </UButton>
      </div>
    </template>
  </UModal>
</template>
