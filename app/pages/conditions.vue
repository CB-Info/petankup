<script setup lang="ts">
definePageMeta({ layout: false });

useHead({ title: "Conditions d’utilisation — Pétankup" });
</script>

<template>
  <PageLegale title="Conditions d’utilisation" last-update="27 décembre 2026">
    <p>
      <strong>En bref.</strong> Pétankup est gratuit et sert à noter des parties
      et des tournois de pétanque. Respectez les autres joueurs. Vous pouvez
      partir quand vous voulez.
    </p>

    <h2>Le service</h2>
    <p>
      Pétankup permet d’organiser des tournois de pétanque, d’enregistrer des
      matchs et de suivre ses résultats. Il est gratuit et sans publicité.
    </p>
    <p>
      L’application est tenue par un particulier. Elle peut s’interrompre,
      changer ou s’arrêter. Gardez une copie de ce qui compte pour vous&nbsp;: les
      résultats ne sont pas garantis.
    </p>

    <h2>Votre compte</h2>
    <ul>
      <li>
        Il faut avoir 15 ans pour créer un compte. Plus jeune, il faut l’accord
        d’un parent.
      </li>
      <li>
        Un parent peut demander la suppression du compte de son enfant à
        l’adresse de contact.
      </li>
      <li>
        Votre pseudo est visible des autres joueurs. Rien ne vous oblige à
        donner votre vrai nom.
      </li>
    </ul>

    <h2>Ce que vous écrivez</h2>
    <p>
      Vous êtes responsable des noms et des textes que vous saisissez. Il est
      interdit&nbsp;:
    </p>
    <ul>
      <li>d’écrire des propos injurieux, haineux ou contraires à la loi&nbsp;;</li>
      <li>de vous faire passer pour quelqu’un d’autre&nbsp;;</li>
      <li>d’écrire le nom d’une personne qui s’y oppose&nbsp;;</li>
      <li>d’enregistrer de faux résultats pour nuire à quelqu’un&nbsp;;</li>
      <li>de perturber l’application ou de contourner ses protections.</li>
    </ul>

    <h2>Si vous organisez un tournoi</h2>
    <p>
      Prévenez les joueurs que vous inscrivez, surtout si le tournoi est public&nbsp;:
      leurs noms sont alors lisibles par toute personne qui a le lien, même sans
      compte.
    </p>

    <h2>Signaler un problème</h2>
    <p>
      Le lien «&nbsp;Signaler&nbsp;», sur un profil ou un tournoi public, et
      l’adresse
      <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a> servent à
      signaler un contenu ou un comportement. Un contenu contraire à ces
      conditions peut être modifié ou supprimé, et un compte peut être fermé. La
      personne concernée en reçoit la raison quand il est possible de la joindre,
      et peut contester par la même adresse.
    </p>

    <h2>Partir</h2>
    <p>
      «&nbsp;Supprimer mon compte&nbsp;», dans «&nbsp;Mon compte&nbsp;», est immédiat et définitif.
    </p>

    <h2>Changements</h2>
    <p>
      Si ces conditions changent de façon importante, l’application le signale
      avant leur entrée en vigueur. Le droit français s’applique.
    </p>

    <h2>Qui édite et héberge Pétankup</h2>
    <ul>
      <li>
        Éditeur&nbsp;: Clément Bilger, particulier. Contact&nbsp;:
        <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>
      </li>
      <li>
        Hébergeur du site&nbsp;: Vercel Inc., 440 N Barranca Ave #4133, Covina, CA
        91723, États-Unis
      </li>
      <li>
        Hébergeur des données&nbsp;: Supabase Pte. Ltd., 65 Chulia Street #38-02/03,
        OCBC Centre, Singapour 049513
      </li>
    </ul>

    <p>
      Voir aussi&nbsp;:
      <NuxtLink to="/donnees-personnelles">vos données personnelles</NuxtLink>.
    </p>
  </PageLegale>
</template>
