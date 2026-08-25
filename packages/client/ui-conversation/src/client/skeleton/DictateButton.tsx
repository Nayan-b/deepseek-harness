/**
 * The composer's voice-dictation control: a mic button beside the send
 * button that streams finalized speech segments into the draft through the
 * machine's public write path. Pure presentation — the recognizer lifecycle
 * lives in the dictation hook, and draft ownership stays with InputBar.
 */

import { useCallback } from 'react'
import type { ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InputActions } from '../index.ts'
import type { ComposerBarProps } from '../contract/slots.ts'
import { isSpeechDictationSupported, useSpeechDictation } from './speech-dictation.ts'
import css from './InputBar.module.css'

/** Props of the dictate button. */
export interface DictateButtonProps {
  /** The session's public input face; finalized speech appends to its draft. */
  readonly inputActions: InputActions | undefined
  /** The current draft at dictation start (append base). */
  readonly draft: string
  /** Locale seat for the button's copy. */
  readonly t: ComposerBarProps['t']
}

/** Human-readable text for an engine error code (tooltip detail). */
const ERROR_TEXT: Readonly<Record<string, string>> = {
  'not-allowed': 'microphone permission denied',
  'service-not-allowed': 'speech service blocked',
  network: 'network error',
  'audio-capture': 'no microphone',
  unavailable: 'engine unavailable',
  'start-failed': 'could not start',
}

/**
 * Map one engine error code to tooltip copy.
 * @param code - the Web Speech API `error` value.
 * @returns display text; unknown codes pass through.
 */
function errorText(code: string): string {
  return ERROR_TEXT[code] ?? code
}

/**
 * Render the dictate control, or nothing on engines without the Web Speech API.
 * @param props - input actions, the append-base draft, and the locale seat.
 * @returns the button element, or null when unsupported.
 */
export function DictateButton({ inputActions, draft, t }: DictateButtonProps): ReactNode {
  const append = useCallback((text: string) => {
    if (inputActions === undefined) return
    // One append per finalized segment: keep whatever the user typed, join
    // with a single space, and leave one trailing space so the next segment
    // (or continued typing) starts clean.
    const gap = draft !== '' && !/\s$/.test(draft) ? ' ' : ''
    inputActions.setDraft(`${draft}${gap}${text} `)
  }, [draft, inputActions])

  const dictation = useSpeechDictation(append)

  if (!isSpeechDictationSupported()) return null

  const listening = dictation.listening && dictation.error === ''
  const label = dictation.error !== ''
    ? t('input.dictate.error', { reason: errorText(dictation.error) })
    : listening && dictation.interim !== ''
      ? t('input.dictate.interim', { text: dictation.interim })
      : listening
        ? t('input.dictate.listening')
        : t('input.dictate')

  const icon = (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill={listening ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {/* Mic capsule: filled while listening so the state reads without color alone. */}
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" fill="none" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  )

  return (
    <Tooltip label={label} side="top" delayMs={200}>
      <button
        type="button"
        className={listening ? `${css.dictate} ${css.dictateListening}` : css.dictate}
        aria-label={label}
        aria-pressed={listening}
        onMouseDown={(event) => {
          event.preventDefault()
        }}
        onClick={dictation.toggle}
      >
        {icon}
        {listening && <span className={css.dictateRing} />}
      </button>
    </Tooltip>
  )
}
