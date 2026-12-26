const HOME_PATH = "/";
const AUTHENTICATION_PATHS = ["/login", "/confirm"];

// Page à ouvrir après la connexion, d'après l'adresse retenue avant elle.
//
// L'adresse vient d'un cookie : on n'accepte qu'un chemin interne. Un
// navigateur lit « //site » et « /\site » comme l'adresse d'un autre site,
// d'où leur refus. Les pages de connexion sont refusées pour ne pas tourner
// en rond. Tout le reste retombe sur l'accueil.
export function resolvePathAfterLogin(
  rememberedPath: string | null | undefined,
): string {
  if (typeof rememberedPath !== "string") return HOME_PATH;

  const isInternalPath = /^\/(?![/\\])/.test(rememberedPath);
  if (!isInternalPath) return HOME_PATH;

  const pathWithoutQueryOrHash = rememberedPath.split(/[?#]/)[0] ?? "";
  if (AUTHENTICATION_PATHS.includes(pathWithoutQueryOrHash)) return HOME_PATH;

  return rememberedPath;
}
