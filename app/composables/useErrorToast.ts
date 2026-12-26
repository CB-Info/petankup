// Helper UI pour afficher les erreurs jetées par le store ou les API
// externes (Supabase auth, etc.) sous forme de toast.
//
// Pattern d'erreurs adopté pour le projet :
//   - Les actions du store throw (pas de catch interne).
//   - Les composants/handlers attrapent et appellent showError(error).
//   - Un code technique n'est jamais affiché tel quel (errorDescription).
//   - Garde la séparation des responsabilités sans dupliquer le code
//     de toast à chaque catch.

import { errorDescription } from '../utils/error-description'

export function useErrorToast() {
  const toast = useToast()

  function showError(error: unknown): void {
    toast.add({
      title: 'Une erreur est survenue',
      description: errorDescription(error),
      color: 'error',
      icon: 'i-lucide-alert-triangle',
    })
  }

  return { showError }
}
