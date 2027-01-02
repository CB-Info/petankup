// Parcours « une question par écran » (créer un tournoi, noter un match libre).
//
// Les questions se suivent dans l'ordre de `steps`. Une question annexe
// (`sideSteps`) est déjà répondue d'avance : on l'ouvre depuis une question
// principale, où l'on revient ensuite.

export type StepByStepPath<Step extends string> = {
  steps: readonly Step[]
  // Question annexe → question principale d'où elle s'ouvre.
  sideSteps?: Partial<Record<Step, Step>>
}

export type StepProgress = { current: number, total: number }

// La question à montrer quand `requestedStep` est demandée. On ne saute pas une
// question sans réponse : après un rechargement de la page, les réponses sont
// perdues et le parcours reprend à la première qui manque.
export function reachableStepOf<Step extends string>(
  requestedStep: Step,
  path: StepByStepPath<Step>,
  answerIsValid: (step: Step) => boolean,
): Step {
  const mainStep = path.sideSteps?.[requestedStep] ?? requestedStep
  const stepsBefore = path.steps.slice(0, path.steps.indexOf(mainStep))
  const missingStep = stepsBefore.find(step => !answerIsValid(step))
  return missingStep ?? requestedStep
}

// null après la dernière question.
export function nextStepOf<Step extends string>(
  step: Step,
  path: StepByStepPath<Step>,
): Step | null {
  return path.steps[path.steps.indexOf(step) + 1] ?? null
}

// null sur une question annexe, qui ne fait pas avancer le parcours.
export function progressOf<Step extends string>(
  step: Step,
  path: StepByStepPath<Step>,
): StepProgress | null {
  const stepIndex = path.steps.indexOf(step)
  if (stepIndex === -1) return null
  return { current: stepIndex + 1, total: path.steps.length }
}
