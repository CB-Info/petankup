<script setup lang="ts">
// Écran de première connexion : le joueur choisit son pseudo et ce que montre
// son profil. Le layout l'affiche à la place de la page tant que le profil n'est
// pas confirmé ; la page demandée apparaît ensuite, à la même adresse.
//
// « Privé » est déjà coché pour tous, anciens comptes compris : leur réglage
// public était un défaut, pas un choix.
import { ProfileError, type ProfileVisibility } from "../types";

const props = defineProps<{ initialDisplayName: string }>();

const profileStore = useProfileStore();
const { showError } = useErrorToast();

const displayName = ref(props.initialDisplayName);
const visibility = ref<ProfileVisibility>("private");
const isSubmitting = ref(false);
const displayNameError = ref<string | null>(null);

// Un refus de la base ne vaut que pour le pseudo refusé.
watch(displayName, () => {
  displayNameError.value = null;
});

const trimmedFormState = computed(() => ({
  displayName: displayName.value.trim(),
}));

function selectVisibility(tappedValue: string | undefined) {
  if (isProfileVisibility(tappedValue)) visibility.value = tappedValue;
}

async function onSubmit() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  displayNameError.value = null;
  try {
    await profileStore.confirmMyProfile(
      trimmedFormState.value.displayName,
      visibility.value,
    );
  } catch (error) {
    if (error instanceof ProfileError) {
      displayNameError.value = profileErrorMessage(error.code);
      return;
    }
    showError(error);
  } finally {
    isSubmitting.value = false;
  }
}

const FIELD_LABEL_CLASS =
  "font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)";
</script>

<template>
  <div>
    <!-- Validation à l'envoi seulement : pendant la saisie, l'erreur qui
         disparaît déplacerait « Continuer » sous le doigt et le clic se
         perdrait. -->
    <AppHeader mode="interne" kicker="Bienvenue" title="Votre profil" />

    <main class="px-4.5 pt-5.5 pb-10">
      <UForm
        :schema="profileSchema"
        :state="trimmedFormState"
        :validate-on="[]"
        class="space-y-6"
        @submit="onSubmit"
      >
        <UFormField
          label="Pseudo"
          name="displayName"
          :error="displayNameError ?? undefined"
          required
          :ui="{ label: FIELD_LABEL_CLASS }"
        >
          <UInput
            v-model="displayName"
            placeholder="Votre pseudo"
            icon="i-lucide-user"
            autocomplete="off"
            variant="none"
            class="w-full"
            :ui="{
              base: 'h-12.75 w-full rounded-(--pk-r-md) border-[1.5px] border-(--pk-line) bg-(--pk-card) px-3.5 ps-10.5 font-sans text-[15.5px] text-(--pk-ink) placeholder:text-(--pk-muted)',
              leadingIcon: 'size-4.5 text-(--pk-muted)',
            }"
          />
          <template #help>
            <span class="font-sans text-sm text-(--pk-subtle)">
              Les autres joueurs le voient. Dans un tournoi public, il est
              visible même sans compte : rien ne vous oblige à donner votre vrai
              nom.
            </span>
          </template>
        </UFormField>

        <section class="space-y-2.75">
          <h2 :class="FIELD_LABEL_CLASS">Confidentialité du profil</h2>
          <CarteSelection
            :model-value="visibility"
            :options="PROFILE_VISIBILITY_OPTIONS"
            :columns="2"
            name="profileVisibility"
            @update:model-value="selectVisibility"
          />
          <p class="font-sans text-sm text-(--pk-subtle)">
            Ces deux choix se modifient à tout moment depuis votre compte.
          </p>
        </section>

        <UButton
          type="submit"
          color="primary"
          block
          :loading="isSubmitting"
          class="h-13.5 rounded-[14px] font-disp text-[14.5px] font-extrabold tracking-[0.03em] uppercase text-(--pk-cream) shadow-(--pk-shadow-clay-lg)"
        >
          Continuer
        </UButton>

        <!-- Nouvel onglet : le pseudo en cours de saisie n'est pas perdu. -->
        <p class="font-sans text-sm text-(--pk-subtle)">
          En continuant, vous acceptez les
          <NuxtLink to="/conditions" target="_blank" class="underline"
            >conditions d’utilisation</NuxtLink
          >. Voir aussi
          <NuxtLink to="/donnees-personnelles" target="_blank" class="underline"
            >ce que deviennent vos données</NuxtLink
          >.
        </p>
      </UForm>
    </main>
  </div>
</template>
