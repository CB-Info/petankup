import type { TournamentFormat } from '../types'

export type TournamentFormatOption = {
  value: TournamentFormat
  label: string
  description: string
  image: string
}

// Les formats proposés à la création et à la modification d'un tournoi.
export function useTournamentFormatOptions(): TournamentFormatOption[] {
  const { illustrationUrl } = useTournamentIllustration()
  return [
    {
      value: 'round_robin',
      label: 'Championnat',
      description: 'Chaque équipe rencontre toutes les autres.',
      image: illustrationUrl({ format: 'round_robin', status: 'draft' }),
    },
    {
      value: 'pools',
      label: 'Poules',
      description: 'Des petits groupes, puis des matchs jusqu’à la finale.',
      image: illustrationUrl({ format: 'pools', status: 'draft' }),
    },
  ]
}
