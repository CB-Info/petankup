<script setup lang="ts">
// Partager l'image du podium : aperçu, puis menu d'envoi du téléphone ou
// téléchargement. L'image est dessinée dès l'ouverture : le navigateur n'accepte
// d'ouvrir le menu d'envoi que juste après un appui, sans travail entre les deux.
import type { PodiumImageContent } from "../utils/podium-image";

const props = defineProps<{
  open: boolean;
  content: PodiumImageContent;
  // Adresse du tournoi à joindre à l'image ; null s'il est privé.
  publicLink: string | null;
}>();

const emit = defineEmits<{ "update:open": [value: boolean] }>();

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit("update:open", value),
});

const IMAGE_FILE_NAME = "podium-petankup.png";

const { showError } = useErrorToast();
const { drawPodiumImage } = usePodiumImage();

const imageFile = shallowRef<File | null>(null);
const imageUrl = ref<string | null>(null);

function forgetImage() {
  if (imageUrl.value !== null) URL.revokeObjectURL(imageUrl.value);
  imageUrl.value = null;
  imageFile.value = null;
}

// Une correction reçue en direct redessine l'image : seul le dernier dessin
// demandé compte.
let lastDrawingId = 0;

watch(
  () => (props.open ? props.content : null),
  async (content) => {
    const drawingId = ++lastDrawingId;
    if (content === null) return;
    try {
      const image = await drawPodiumImage(content);
      if (drawingId !== lastDrawingId) return;
      forgetImage();
      imageFile.value = new File([image], IMAGE_FILE_NAME, { type: image.type });
      imageUrl.value = URL.createObjectURL(image);
    } catch (error) {
      if (drawingId !== lastDrawingId) return;
      showError(error);
      openModel.value = false;
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  lastDrawingId++;
  forgetImage();
});

const shareData = computed<ShareData | null>(() => {
  if (imageFile.value === null) return null;
  const files = [imageFile.value];
  return props.publicLink === null ? { files } : { files, text: props.publicLink };
});

// Tous les navigateurs n'envoient pas un fichier : il reste le téléchargement.
const deviceCanSendImage = computed(
  () =>
    shareData.value !== null &&
    "canShare" in navigator &&
    navigator.canShare(shareData.value),
);

async function sendImage() {
  if (shareData.value === null) return;
  try {
    await navigator.share(shareData.value);
  } catch (error) {
    const wasCancelledByUser =
      error instanceof DOMException && error.name === "AbortError";
    if (!wasCancelledByUser) showError(error);
  }
}
</script>

<template>
  <UModal v-model:open="openModel" title="Partager le podium">
    <template #body>
      <div class="space-y-3 text-center">
        <img
          v-if="imageUrl"
          :src="imageUrl"
          alt="Image du podium à partager"
          class="mx-auto aspect-4/5 max-h-[55dvh] rounded-(--pk-r-md)"
        >
        <USkeleton
          v-else
          class="mx-auto aspect-4/5 h-[55dvh] max-w-full rounded-(--pk-r-md)"
        />
        <p class="font-sans text-sm text-(--pk-subtle)">
          Les noms des joueurs sont sur l'image. Une fois envoyée, elle ne peut
          plus être reprise.
        </p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2">
        <UButton
          v-if="deviceCanSendImage"
          color="primary"
          icon="i-lucide-send"
          block
          class="min-h-11"
          @click="sendImage"
        >
          Envoyer l'image
        </UButton>
        <UButton
          v-if="imageUrl"
          :href="imageUrl"
          :download="IMAGE_FILE_NAME"
          external
          :color="deviceCanSendImage ? 'neutral' : 'primary'"
          :variant="deviceCanSendImage ? 'outline' : 'solid'"
          icon="i-lucide-download"
          block
          class="min-h-11"
        >
          Télécharger l'image
        </UButton>
      </div>
    </template>
  </UModal>
</template>
