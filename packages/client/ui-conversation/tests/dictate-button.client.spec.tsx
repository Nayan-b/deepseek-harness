// @vitest-environment jsdom
// DictateButton (composer trailing control): the Web Speech API gate, the
// listening toggle over a stubbed recognizer lifecycle, finalized segments
// appending to the draft through inputActions.setDraft, and error surfacing.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/index.ts'
import type { InputActions } from '../src/client/index.ts'
import type { ComposerBarProps } from '../src/client/contract/slots.ts'
import { DictateButton } from '../src/client/skeleton/DictateButton.tsx'
import css from '../src/client/skeleton/InputBar.module.css'
import { zh } from '../src/client/locales.ts'

afterEach(cleanup)

// Mirrors the real lookup chain (conversation namespace, then common).
const t = makeTranslate(zh, commonZh) as ComposerBarProps['t']

/** Structural stub of one engine recognition result row. */
interface StubResultRow {
  readonly isFinal: boolean
  readonly 0: { transcript: string }
}

/** Structural stub of the engine's result list. */
interface StubResultList {
  length: number
  [index: number]: StubResultRow
}

/** Build one final or interim row for a stubbed `onresult` event. */
function resultRow(transcript: string, isFinal: boolean): StubResultRow {
  return { isFinal, 0: { transcript } }
}

/** Captured recognizer instance; tests drive its event handlers directly. */
class StubRecognizer {
  static instances: StubRecognizer[] = []
  continuous = false
  interimResults = false
  lang = ''
  onresult: ((event: { resultIndex: number; results: StubResultList }) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  started = 0
  stopped = 0

  constructor() {
    StubRecognizer.instances.push(this)
  }

  start(): void {
    this.started += 1
  }

  stop(): void {
    this.stopped += 1
    // The real engine fires onend after stop.
    this.onend?.()
  }
}

const actions = (): InputActions & { setDraft: (text: string) => void } => ({
  setDraft: vi.fn(),
  addImages: () => false,
  removeImage: () => {},
  pruneImages: () => {},
  submit: () => {},
})

beforeEach(() => {
  StubRecognizer.instances = []
  vi.stubGlobal('SpeechRecognition', StubRecognizer)
  vi.stubGlobal('webkitSpeechRecognition', undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DictateButton', () => {
  it('renders nothing when the engine exposes no recognizer', () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    const view = render(<DictateButton inputActions={actions()} draft="" t={t} />)
    expect(view.container.querySelector('button')).toBeNull()
  })

  it('renders idle with the dictate label and starts on click', () => {
    const view = render(<DictateButton inputActions={actions()} draft="" t={t} />)
    const button = view.getByRole('button', { name: '语音输入' })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(button)
    expect(StubRecognizer.instances[0]?.started).toBe(1)
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('appends finalized segments to the existing draft and stops on second click', () => {
    const acts = actions()
    const view = render(<DictateButton inputActions={acts} draft="已输入" t={t} />)
    const button = view.getByRole('button', { name: '语音输入' })
    fireEvent.click(button)
    const recognizer = StubRecognizer.instances[0]!
    recognizer.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: resultRow(' 你好世界 ', true) },
    })
    expect(acts.setDraft).toHaveBeenCalledWith('已输入 你好世界 ')
    fireEvent.click(view.getByRole('button', { name: /语音输入|正在聆听/u }))
    expect(recognizer.stopped).toBe(1)
  })

  it('shows interim hypotheses in the tooltip while listening', () => {
    const view = render(<DictateButton inputActions={actions()} draft="" t={t} />)
    fireEvent.click(view.getByRole('button', { name: '语音输入' }))
    const recognizer = StubRecognizer.instances[0]!
    act(() => {
      recognizer.onresult?.({
        resultIndex: 0,
        results: { length: 1, 0: resultRow('partial words', false) },
      })
    })
    const label = view.getByRole('button').getAttribute('aria-label')
    expect(label).toContain('partial words')
    expect(label).toContain(t('input.dictate.interim', { text: '' }).slice(0, 4))
  })

  it('restarts after an engine silence end and reports sticky errors once', () => {
    const view = render(<DictateButton inputActions={actions()} draft="" t={t} />)
    fireEvent.click(view.getByRole('button', { name: '语音输入' }))
    const recognizer = StubRecognizer.instances[0]!
    // Engine ends after silence while the user still wants dictation.
    recognizer.onend?.()
    expect(StubRecognizer.instances.at(-1)?.started).toBeGreaterThanOrEqual(2)
    // A permission denial is terminal and surfaces in the tooltip.
    const active = StubRecognizer.instances.at(-1)!
    act(() => {
      active.onerror?.({ error: 'not-allowed' })
    })
    expect(view.getByRole('button').getAttribute('aria-label')).toContain(
      t('input.dictate.error', { reason: 'microphone permission denied' }),
    )
    expect(view.container.querySelector(`.${css.dictateListening}`)).toBeNull()
  })

  it('keeps the draft untouched for non-final results only', () => {
    const acts = actions()
    const view = render(<DictateButton inputActions={acts} draft="" t={t} />)
    fireEvent.click(view.getByRole('button', { name: '语音输入' }))
    StubRecognizer.instances[0]!.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: resultRow('not final yet', false) },
    })
    expect(acts.setDraft).not.toHaveBeenCalled()
  })
})
