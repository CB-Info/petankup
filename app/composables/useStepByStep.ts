import { nextStepOf, progressOf, reachableStepOf } from '../utils/step-by-step'
import type { StepByStepPath } from '../utils/step-by-step'

type StepByStepOptions<Step extends string> = StepByStepPath<Step> & {
  firstStep: Step
  // Dit si la question a une réponse qui tient. Une question facultative est
  // toujours valide.
  answerIsValid: (step: Step) => boolean
  // Titre de la page, lu par les lecteurs d'écran et montré sur une question
  // annexe, qui n'a pas de barre d'avancement.
  title: string
}

// Parcours « une question par écran » (règles dans utils/step-by-step). La
// question ouverte est dans l'adresse (`?etape=`) : le geste de retour du
// téléphone revient ainsi à la question d'avant, comme la flèche de l'en-tête.
// Les réponses, elles, restent en mémoire dans la page.
export function useStepByStep<Step extends string>(
  options: StepByStepOptions<Step>,
) {
  const route = useRoute()
  const router = useRouter()
  const { set: setHeader } = useAppHeader()

  const knownSteps: string[] = [
    ...options.steps,
    ...Object.keys(options.sideSteps ?? {}),
  ]

  function isKnownStep(value: unknown): value is Step {
    return typeof value === 'string' && knownSteps.includes(value)
  }

  const requestedStep = computed<Step>(() =>
    isKnownStep(route.query.etape) ? route.query.etape : options.firstStep,
  )
  const currentStep = computed(() =>
    reachableStepOf(requestedStep.value, options, options.answerIsValid),
  )

  function addressOf(step: Step) {
    return { query: { etape: step === options.firstStep ? undefined : step } }
  }

  async function goTo(step: Step) {
    await router.push(addressOf(step))
  }

  async function goToNext() {
    const nextStep = nextStepOf(currentStep.value, options)
    if (nextStep !== null) await goTo(nextStep)
  }

  function goBack() {
    router.back()
  }

  // L'adresse suit la question montrée quand celle demandée n'est pas
  // accessible : page rechargée au milieu du parcours, ou geste « avancer » après
  // avoir effacé une réponse.
  onMounted(() => {
    watch(
      [currentStep, requestedStep],
      ([step, requested]) => {
        if (step !== requested) void router.replace(addressOf(step))
      },
      { immediate: true },
    )
  })

  watch(
    currentStep,
    (step) => {
      setHeader({
        mode: 'interne',
        title: options.title,
        back:
          step === options.firstStep
            ? { label: 'Accueil', to: '/' }
            : { label: 'question précédente', onSelect: goBack },
        progress: progressOf(step, options) ?? undefined,
      })
    },
    { immediate: true },
  )

  return { currentStep, goTo, goToNext, goBack }
}
