import { describe, expect, it } from 'vitest'
import { nextStepOf, progressOf, reachableStepOf } from '../../app/utils/step-by-step'
import type { StepByStepPath } from '../../app/utils/step-by-step'

type Step = 'format' | 'players' | 'score' | 'day'

const path: StepByStepPath<Step> = {
  steps: ['format', 'players', 'score'],
  sideSteps: { day: 'score' },
}

function answered(...steps: Step[]) {
  return (step: Step) => steps.includes(step)
}

describe('reachableStepOf', () => {
  it('opens the requested question once the ones before it are answered', () => {
    expect(reachableStepOf('format', path, answered())).toBe('format')
    expect(reachableStepOf('score', path, answered('format', 'players'))).toBe('score')
  })

  it('falls back to the first unanswered question', () => {
    expect(reachableStepOf('score', path, answered())).toBe('format')
    expect(reachableStepOf('score', path, answered('format'))).toBe('players')
  })

  it('opens a side question only from a reachable main question', () => {
    expect(reachableStepOf('day', path, answered('format', 'players'))).toBe('day')
    expect(reachableStepOf('day', path, answered('format'))).toBe('players')
  })
})

describe('nextStepOf', () => {
  it('follows the order, and ends after the last question', () => {
    expect(nextStepOf('format', path)).toBe('players')
    expect(nextStepOf('score', path)).toBeNull()
  })
})

describe('progressOf', () => {
  it('counts the main questions only', () => {
    expect(progressOf('players', path)).toEqual({ current: 2, total: 3 })
    expect(progressOf('day', path)).toBeNull()
  })
})
