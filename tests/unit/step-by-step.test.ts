import { describe, expect, it } from 'vitest'
import { openStepOf, stepDisplayOf } from '../../app/utils/step-by-step'
import type { StepByStepState } from '../../app/utils/step-by-step'

type Step = 'format' | 'players' | 'day' | 'score'

function stateWith(
  answeredSteps: Step[],
  editedStep: Step | null = null,
): StepByStepState<Step> {
  return {
    steps: ['format', 'players', 'day', 'score'],
    answeredSteps: new Set(answeredSteps),
    editedStep,
  }
}

function displaysOf(state: StepByStepState<Step>) {
  return state.steps.map(step => stepDisplayOf(step, state))
}

describe('step by step', () => {
  it('opens the first question and hides the others, even a prefilled one', () => {
    const state = stateWith(['day'])
    expect(openStepOf(state)).toBe('format')
    expect(displaysOf(state)).toEqual(['open', 'upcoming', 'upcoming', 'upcoming'])
  })

  it('shows a prefilled answer once the questions before it are answered', () => {
    const state = stateWith(['format', 'players', 'day'])
    expect(displaysOf(state)).toEqual(['answered', 'answered', 'answered', 'open'])
  })

  it('opens an edited answer in place and folds the question in progress', () => {
    const state = stateWith(['format', 'players', 'day'], 'format')
    expect(openStepOf(state)).toBe('format')
    expect(displaysOf(state)).toEqual(['open', 'answered', 'answered', 'upcoming'])
  })

  it('has no open question once everything is answered', () => {
    const state = stateWith(['format', 'players', 'day', 'score'])
    expect(openStepOf(state)).toBeNull()
    expect(displaysOf(state)).toEqual(['answered', 'answered', 'answered', 'answered'])
  })
})
