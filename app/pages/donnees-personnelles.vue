<script setup lang="ts">
definePageMeta({ layout: false });

useHead({ title: "Vos données personnelles — Pétankup" });

type StoredData = {
  name: string;
  purpose: string;
  legalBasis: string;
};

const STORED_DATA: StoredData[] = [
  {
    name: "Adresse e-mail, et le nom et la photo transmis par Google si vous passez par lui",
    purpose:
      "Vous connecter. L’adresse et la photo ne sont jamais montrées aux autres joueurs.",
    legalBasis: "le contrat, pour faire fonctionner votre compte",
  },
  {
    name: "Pseudo et réglage public ou privé du profil",
    purpose: "Vous reconnaître dans les parties.",
    legalBasis: "le contrat",
  },
  {
    name: "Tournois, équipes, matchs, scores et statistiques",
    purpose: "Tenir les classements et votre journal.",
    legalBasis: "le contrat",
  },
  {
    name: "Amis, invitations et joueurs bloqués",
    purpose: "Gérer vos relations dans l’application.",
    legalBasis: "le contrat",
  },
  {
    name: "Nom d’un joueur sans compte, écrit par un organisateur",
    purpose: "Composer les équipes et afficher les résultats.",
    legalBasis: "l’intérêt légitime des participants à garder leurs résultats",
  },
  {
    name: "Journaux techniques, dont l’adresse IP",
    purpose: "Sécurité et dépannage.",
    legalBasis: "l’intérêt légitime à protéger l’application",
  },
];
</script>

<template>
  <PageLegale title="Vos données personnelles" last-update="27 décembre 2026">
    <p>
      <strong>En bref.</strong> Pétankup garde ce qu’il faut pour jouer, et rien
      pour la publicité. Vos données ne sont ni vendues ni louées. Vous pouvez les
      faire corriger ou effacer.
    </p>

    <h2>Qui est responsable</h2>
    <p>
      Clément Bilger, qui édite Pétankup à titre personnel. Pour toute question ou
      demande&nbsp;:
      <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>
    </p>

    <h2>Ce qui est gardé</h2>
    <dl class="space-y-2.5">
      <div
        v-for="data in STORED_DATA"
        :key="data.name"
        class="rounded-(--pk-r-md) border border-(--pk-line) bg-(--pk-card) px-3.5 py-3"
      >
        <dt class="font-semibold">{{ data.name }}</dt>
        <dd class="mt-1">{{ data.purpose }}</dd>
        <dd class="mt-1 text-sm text-(--pk-subtle)">
          Base légale&nbsp;: {{ data.legalBasis }}.
        </dd>
      </div>
    </dl>
    <p>
      L’adresse e-mail et le pseudo sont nécessaires pour avoir un compte. Un
      tournoi public se consulte sans compte.
    </p>

    <h2>Qui voit quoi</h2>
    <ul>
      <li>
        <strong>Votre pseudo</strong>&nbsp;: les joueurs connectés, et toute personne
        qui a le lien d’un tournoi public où vous jouez.
      </li>
      <li>
        <strong>Vos statistiques et votre journal</strong>&nbsp;: vous et vos amis, ou
        tous les joueurs connectés si votre profil est public.
      </li>
      <li>
        <strong>L’image du podium</strong>&nbsp;: elle porte les noms des équipes et
        des joueurs du podium. Elle est créée sur l’appareil de la personne qui la
        partage, et Pétankup n’en garde pas de copie. Une image déjà envoyée garde
        ces noms, même si vous vous retirez ou supprimez votre compte.
      </li>
      <li><strong>Votre adresse e-mail</strong>&nbsp;: aucun joueur.</li>
    </ul>

    <h2>Qui traite les données pour Pétankup</h2>
    <ul>
      <li>
        <strong>Supabase</strong> garde la base de données et gère la connexion.
        La base est à Paris&nbsp;; certains journaux techniques peuvent être traités
        ailleurs.
      </li>
      <li>
        <strong>Vercel</strong> diffuse le site, depuis les États-Unis et d’autres
        pays.
      </li>
      <li>
        <strong>Google</strong> intervient seulement si vous choisissez
        «&nbsp;Continuer avec Google&nbsp;».
      </li>
      <li>
        <strong>Resend</strong> envoie le lien de connexion si vous vous connectez
        par e-mail.
      </li>
    </ul>
    <p>
      Ces entreprises sont établies hors d’Europe, aux États-Unis ou à Singapour.
      Les transferts s’appuient sur les garanties prévues par le règlement
      européen&nbsp;: les clauses contractuelles types pour Supabase et Resend, le cadre
      de protection des données entre l’Europe et les États-Unis pour Vercel et
      Resend.
    </p>

    <h2>Combien de temps</h2>
    <ul>
      <li>Les données de votre compte&nbsp;: tant que le compte existe.</li>
      <li>
        Après suppression du compte&nbsp;: votre adresse, votre profil et vos
        statistiques sont effacés aussitôt. Dans les parties où votre compte était
        relié, votre nom devient «&nbsp;Joueur supprimé&nbsp;». Les scores restent.
      </li>
      <li>
        Un nom écrit sans compte&nbsp;: tant que la partie existe, ou jusqu’à une
        demande d’effacement.
      </li>
      <li>
        Les journaux techniques de nos prestataires&nbsp;: un an au plus chez Supabase.
      </li>
    </ul>
    <p>
      Si vous vous étiez retiré d’une partie avant de supprimer votre compte, votre
      pseudo peut y rester écrit. Demandez son effacement à l’adresse de contact.
    </p>

    <h2>Vos droits</h2>
    <p>
      Vous pouvez demander à voir vos données, à les recevoir, à les corriger, à
      les effacer, à limiter leur usage ou à vous y opposer. Cela vaut aussi sans
      compte, si un organisateur a écrit votre nom.
    </p>
    <p>
      Écrivez à <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>, avec
      le lien de la partie concernée. La réponse arrive en un mois au plus. Si elle
      ne vous convient pas, vous pouvez saisir la CNIL, sur
      <a href="https://www.cnil.fr" target="_blank" rel="noopener">cnil.fr</a>.
    </p>

    <h2>Sur votre appareil</h2>
    <p>
      Pétankup enregistre seulement ce qui sert à rester connecté et à naviguer. Il
      n’y a ni publicité ni mesure d’audience.
    </p>

    <p>
      Voir aussi&nbsp;:
      <NuxtLink to="/conditions">les conditions d’utilisation</NuxtLink>.
    </p>
  </PageLegale>
</template>
