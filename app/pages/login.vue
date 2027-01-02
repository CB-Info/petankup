<script setup lang="ts">
// Pattern d'erreurs : signInWithOtp peut échouer (réseau, email invalide
// côté Supabase, rate limit). On attrape ici et on affiche un toast via
// useErrorToast. Voir app/composables/useErrorToast.ts.
import { z } from "zod";
import loginImage from "~/assets/illustrations/connexion.webp";

definePageMeta({ layout: false });

const client = useSupabaseClient();
// On observe la session plutôt que useSupabaseUser pour la même raison
// que dans le layout : le ref user n'est pas hydraté au premier mount
// (refresh sur /login avec session valide en localStorage) à cause d'un
// bug du hook page:start du module @nuxtjs/supabase. La session est en
// revanche peuplée de façon déterministe par le plugin du module.
const session = useSupabaseSession();
const { showError } = useErrorToast();

const loginSchema = z.object({
  email: z.string().email("Adresse e-mail invalide"),
});

const state = reactive({ email: "" });
const isSubmitting = ref(false);
const linkSent = ref(false);

const { takePathAfterLogin } = usePathAfterLogin();

// Si l'utilisateur est déjà authentifié (ex : il revient sur /login après
// connexion), redirection automatique vers la page qu'il voulait ouvrir,
// ou vers l'accueil.
watch(
  session,
  (currentSession) => {
    if (currentSession) navigateTo(takePathAfterLogin());
  },
  { immediate: true },
);

async function onSubmit() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    const { error } = await client.auth.signInWithOtp({
      email: state.email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/confirm`,
      },
    });
    if (error) throw new Error(error.message);
    linkSent.value = true;
  } catch (error) {
    showError(error);
  } finally {
    isSubmitting.value = false;
  }
}

async function onGoogleLogin() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/confirm`,
        queryParams: {
          prompt: "select_account",
        },
      },
    });
    if (error) throw new Error(error.message);
    // Pas de finally ici : signInWithOAuth redirige immédiatement la
    // fenêtre vers Google en cas de succès, on ne revient pas dans ce
    // callback. On ne reset isSubmitting que dans la branche d'erreur
    // synchrone (réseau coupé, config Supabase invalide, etc.).
  } catch (error) {
    showError(error);
    isSubmitting.value = false;
  }
}

useHead({ title: "Connexion — Pétankup" });
</script>

<template>
  <div
    class="mx-auto flex min-h-svh max-w-lg flex-col overflow-x-clip pt-[calc(env(safe-area-inset-top)+2rem)]"
  >
    <p
      class="relative z-10 px-6 text-2xl font-bold tracking-[-0.03em] text-(--pk-ink)"
    >
      Pétankup
    </p>

    <!-- L'image prend la place que le bloc blanc laisse : tout tient sans
         défiler, même sur un petit téléphone. Son haut, vide, passe sous le nom ;
         ses bords sont fondus, car elle peut être plus étroite que l'écran. -->
    <div class="relative -mb-9 flex min-h-36 flex-1 items-end justify-center">
      <img
        :src="loginImage"
        alt=""
        class="absolute -bottom-5 h-[calc(100%+3.75rem)] w-auto max-w-[107%] object-contain object-bottom mask-x-from-88% mask-x-to-100%"
      >
    </div>

    <main
      class="relative rounded-t-[36px] bg-(--pk-card) px-5 pt-6.5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
    >
      <template v-if="!linkSent">
        <h1
          class="text-[38px] leading-[0.98] font-bold tracking-[-0.035em] text-balance text-(--pk-ink)"
        >
          Du premier lancer au podium
        </h1>
        <p class="mt-2.5 text-base leading-snug text-(--pk-subtle)">
          Ajoutez les équipes, Pétankup prépare les matchs et tient le
          classement.
        </p>

        <UButton
          color="neutral"
          block
          :loading="isSubmitting"
          size="xl"
          class="mt-4.5"
          @click="onGoogleLogin"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-full bg-white"
          >
            <GoogleLogo class="h-4.5 w-auto" />
          </span>
          Continuer avec Google
        </UButton>

        <p class="mt-4 mb-2 text-[15px] text-(--pk-subtle)">
          Ou recevez un lien de connexion par e-mail
        </p>
        <UForm
          :schema="loginSchema"
          :state="state"
          class="flex items-start gap-2"
          @submit="onSubmit"
        >
          <UFormField name="email" class="min-w-0 flex-1">
            <UInput
              v-model="state.email"
              type="email"
              autocomplete="email"
              aria-label="Adresse e-mail"
              placeholder="votre.email@exemple.com"
              variant="soft"
              class="w-full"
            />
          </UFormField>
          <UButton
            type="submit"
            color="primary"
            square
            :loading="isSubmitting"
            icon="i-lucide-arrow-right"
            size="xl"
            class="w-14 shrink-0 justify-center"
            aria-label="Recevoir le lien de connexion"
          />
        </UForm>

        <!-- Nouvel onglet : la page demandée avant la connexion reste retenue. -->
        <p class="mt-3.5 text-sm leading-normal text-(--pk-subtle)">
          En continuant, vous acceptez nos
          <NuxtLink to="/conditions" target="_blank" class="underline"
            >conditions d’utilisation</NuxtLink
          >. Aucune publicité, aucune revente de
          <NuxtLink to="/donnees-personnelles" target="_blank" class="underline"
            >vos données</NuxtLink
          >.
        </p>
      </template>

      <template v-else>
        <h1
          class="text-[38px] leading-[0.98] font-bold tracking-[-0.035em] text-balance text-(--pk-ink)"
        >
          Consultez vos e-mails
        </h1>
        <p class="mt-2.5 text-base leading-snug text-(--pk-subtle)">
          Un lien de connexion a été envoyé à
          <span class="font-semibold text-(--pk-ink) wrap-anywhere">{{
            state.email
          }}</span
          >. Il expire après quelques minutes.
        </p>
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          block
          class="mt-4.5"
          @click="linkSent = false"
        >
          Changer d’adresse
        </UButton>
      </template>
    </main>
  </div>
</template>
