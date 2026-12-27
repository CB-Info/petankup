<script setup lang="ts">
// Partager un tournoi : QR code à faire scanner ou à imprimer, et envoi du lien.
// Un tournoi privé ne s'ouvre pas par son lien : la modale propose d'abord à
// l'organisateur de le rendre public. Elle signale l'intention via `makePublic` ;
// la page écrit, puis la modale montre le QR code.
import type { TournamentVisibility } from "../types";

const props = defineProps<{
  open: boolean;
  tournamentId: string;
  tournamentName: string;
  visibility: TournamentVisibility;
  isMakingPublic?: boolean;
}>();

const emit = defineEmits<{
  (e: "update:open", value: boolean): void;
  (e: "makePublic"): void;
}>();

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit("update:open", value),
});

const toast = useToast();
const { showError } = useErrorToast();

const shareLink = computed(() =>
  buildTournamentShareLink(window.location.origin, props.tournamentId),
);
const qrCodeImage = useQrCodeImage(() => shareLink.value);

// Le menu d'envoi du téléphone (messages, e-mail…) n'existe pas dans tous les
// navigateurs d'ordinateur : il reste alors « Copier le lien ».
const deviceCanSendLink = "share" in navigator;

async function sendLink() {
  try {
    await navigator.share({ title: props.tournamentName, url: shareLink.value });
  } catch (error) {
    const wasCancelledByUser =
      error instanceof DOMException && error.name === "AbortError";
    if (!wasCancelledByUser) showError(error);
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareLink.value);
    toast.add({ title: "Lien copié", color: "success", icon: "i-lucide-check" });
  } catch (error) {
    showError(error);
  }
}
</script>

<template>
  <UModal v-model:open="openModel" title="Partager le tournoi">
    <template #body>
      <p v-if="visibility === 'private'" class="font-sans text-sm text-(--pk-ink)">
        «&nbsp;<strong>{{ tournamentName }}</strong>&nbsp;» est privé. Pour le
        partager, rendez-le public : il sera visible par tous les utilisateurs de
        Pétankup et, sans compte, par toute personne qui a son lien : équipes,
        noms des joueurs et scores.
      </p>

      <div v-else class="space-y-3 text-center">
        <img
          :src="qrCodeImage"
          :alt="`QR code du tournoi ${tournamentName}`"
          class="mx-auto w-full max-w-72 rounded-(--pk-r-md)"
        >
        <p class="font-sans text-sm text-(--pk-subtle)">
          Scannez ce QR code pour suivre le tournoi en direct, sans compte.
        </p>
        <p class="font-sans text-sm break-all text-(--pk-ink) select-all">
          {{ shareLink }}
        </p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2">
        <UButton
          v-if="visibility === 'private'"
          color="primary"
          block
          :loading="isMakingPublic"
          class="min-h-11"
          @click="emit('makePublic')"
        >
          Rendre public et partager
        </UButton>
        <template v-else>
          <UButton
            v-if="deviceCanSendLink"
            color="primary"
            icon="i-lucide-send"
            block
            class="min-h-11"
            @click="sendLink"
          >
            Envoyer le lien
          </UButton>
          <UButton
            :color="deviceCanSendLink ? 'neutral' : 'primary'"
            :variant="deviceCanSendLink ? 'outline' : 'solid'"
            icon="i-lucide-copy"
            block
            class="min-h-11"
            @click="copyLink"
          >
            Copier le lien
          </UButton>
          <UButton
            :href="qrCodeImage"
            download="qr-code-petankup.png"
            external
            color="neutral"
            variant="ghost"
            icon="i-lucide-download"
            block
            class="min-h-11"
          >
            Télécharger le QR code
          </UButton>
        </template>
      </div>
    </template>
  </UModal>
</template>
