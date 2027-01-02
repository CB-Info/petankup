// Parcours « une question à la fois » (créer un tournoi, noter un match libre).
//
// Une seule question est ouverte. Les réponses déjà données restent au-dessus,
// repliées, et se touchent pour être modifiées. On avance jusqu'à la première
// question sans réponse ; modifier une réponse l'ouvre à sa place, puis on
// revient là où on en était.

export type StepDisplay = 'open' | 'answered' | 'upcoming'

export type StepByStepState<Step extends string> = {
  steps: readonly Step[]
  answeredSteps: ReadonlySet<Step>
  // La réponse en cours de modification, s'il y en a une.
  editedStep: Step | null
}

function firstUnansweredStepOf<Step extends string>(
  state: StepByStepState<Step>,
): Step | null {
  return state.steps.find(step => !state.answeredSteps.has(step)) ?? null
}

// null : toutes les questions ont leur réponse.
export function openStepOf<Step extends string>(
  state: StepByStepState<Step>,
): Step | null {
  return state.editedStep ?? firstUnansweredStepOf(state)
}

// Une question qui suit la première sans réponse reste cachée, même si sa
// réponse est remplie d'avance (le jour d'un match libre).
export function stepDisplayOf<Step extends string>(
  step: Step,
  state: StepByStepState<Step>,
): StepDisplay {
  if (step === openStepOf(state)) return 'open'
  const firstUnansweredStep = firstUnansweredStepOf(state)
  if (firstUnansweredStep === null) return 'answered'
  const comesBeforeFirstUnanswered
    = state.steps.indexOf(step) < state.steps.indexOf(firstUnansweredStep)
  return comesBeforeFirstUnanswered ? 'answered' : 'upcoming'
}
