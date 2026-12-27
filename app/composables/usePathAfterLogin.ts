// Retour, après la connexion, à la page qu'un visiteur non connecté voulait
// ouvrir (ex. le lien d'un tournoi reçu par message). Le module
// @nuxtjs/supabase retient cette adresse dans un cookie avant de rediriger
// vers /login (option `saveRedirectToCookie`, cf. nuxt.config.ts).
export function usePathAfterLogin() {
  const rememberedRedirect = useSupabaseCookieRedirect();

  // Lecture unique : l'adresse est oubliée dès qu'elle est rendue, pour ne
  // pas resservir à une connexion suivante.
  function takePathAfterLogin(): string {
    return resolvePathAfterLogin(rememberedRedirect.pluck());
  }

  // « Se connecter » depuis une page ouverte sans compte : le module ne retient
  // l'adresse que lorsqu'il redirige lui-même.
  async function goToLoginThenComeBack(): Promise<void> {
    rememberedRedirect.path.value = useRouter().currentRoute.value.fullPath;
    await navigateTo("/login");
  }

  return { takePathAfterLogin, goToLoginThenComeBack };
}
