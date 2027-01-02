import { stepDisplayOf } from '../utils/step-by-step'
import type { StepByStepState, StepDisplay } from '../utils/step-by-step'

type StepByStepOptions<Step extends string> = {
  steps: readonly Step[]
  // Les questions dont la réponse est remplie d'avance : le joueur ne les
  // modifie que s'il le veut.
  prefilledSteps?: readonly Step[]
  // Dit si la réponse donnée tient toujours. Une réponse effacée, ou rendue
  // incomplète par un changement de format, est redemandée.
  answerIsStillValid: (step: Step) => boolean
}

// État d'un parcours « une question à la fois » (règles dans
// utils/step-by-step).
export function useStepByStep<Step extends string>(
  options: StepByStepOptions<Step>,
) {
  const state = shallowRef<StepByStepState<Step>>({
    steps: options.steps,
    answeredSteps: new Set(options.prefilledSteps),
    editedStep: null,
  })

  function displayOf(step: Step): StepDisplay {
    return stepDisplayOf(step, state.value)
  }

  function stillValidSteps(answeredSteps: Iterable<Step>): Set<Step> {
    return new Set([...answeredSteps].filter(options.answerIsStillValid))
  }

  function markAnswered(step: Step) {
    state.value = {
      ...state.value,
      answeredSteps: stillValidSteps([...state.value.answeredSteps, step]),
      editedStep: null,
    }
  }

  function edit(step: Step) {
    state.value = {
      ...state.value,
      answeredSteps: stillValidSteps(state.value.answeredSteps),
      editedStep: step,
    }
  }

  return { displayOf, markAnswered, edit }
}
