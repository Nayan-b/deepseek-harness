/**
 * Browser speech dictation over the Web Speech API: one React hook owning the
 * recognizer lifecycle (start, silence restarts, stop) and surfacing listening
 * state, the unfinalized hypothesis, and sticky failures. Finalized segments
 * stream out through the `onSegment` callback; the caller owns where the text
 * goes (the composer appends into the draft).
 *
 * The API ships vendor-prefixed and is absent in engines without it (Firefox);
 * {@link isSpeechDictationSupported} gates any UI built on this hook.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

/** Minimal structural view of one recognition alternative (lib.dom may not declare the API). */
interface DictationAlternative {
  readonly transcript: string
}

/** Minimal structural view of one recognition result. */
interface DictationResult {
  readonly isFinal: boolean
  readonly length: number
  [index: number]: DictationAlternative
}

/** Minimal structural view of the recognizer surface this hook drives. */
interface DictationRecognizer {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: { resultIndex: number; results: { length: number; [index: number]: DictationResult } }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

/** Constructor shape shared by the prefixed and unprefixed globals. */
type DictationRecognizerCtor = new () => DictationRecognizer

/** The window members this feature reads (absent on unsupported engines). */
interface DictationWindow {
  SpeechRecognition?: DictationRecognizerCtor
  webkitSpeechRecognition?: DictationRecognizerCtor
}

/**
 * Whether the current engine exposes a usable speech recognizer.
 * @returns true when a constructor (either spelling) exists.
 */
export function isSpeechDictationSupported(): boolean {
  if (typeof window === 'undefined') return false
  const api = window as unknown as DictationWindow
  return api.SpeechRecognition !== undefined || api.webkitSpeechRecognition !== undefined
}

/** Error codes the composer surfaces verbatim; silence and aborts are ordinary turns, not failures. */
const SILENT_ERRORS = new Set(['no-speech', 'aborted'])

/** Public face of the hook: what a dictate button renders from. */
export interface SpeechDictation {
  /** True while the user asked for dictation and the session has not ended. */
  readonly listening: boolean
  /** Unfinalized hypothesis text from the engine (best-effort preview). */
  readonly interim: string
  /** Sticky failure reason for the last attempt; empty while healthy. */
  readonly error: string
  /** Start dictation, or request stop while listening. */
  readonly toggle: () => void
}

/**
 * Own one speech-recognition session at a time.
 * @param onSegment - called with each finalized transcript segment (trimmed; empty segments skipped).
 * @returns the dictation state plus the start/stop toggle.
 */
export function useSpeechDictation(onSegment: (text: string) => void): SpeechDictation {
  // The callback rides a ref so engine event handlers never need rewiring
  // (a restarted session keeps delivering through the freshest closure).
  const segmentRef = useRef(onSegment)
  useEffect(() => {
    segmentRef.current = onSegment
  }, [onSegment])

  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')

  const recognizerRef = useRef<DictationRecognizer | null>(null)
  // True between start() and the user's stop request; onend restarts while it holds.
  const wantedRef = useRef(false)

  useEffect(() => () => {
    // Unmount (or composer teardown) releases the microphone without restarts.
    wantedRef.current = false
    recognizerRef.current?.stop()
    recognizerRef.current = null
  }, [])

  const start = useCallback(() => {
    const api = window as unknown as DictationWindow
    const Ctor = api.SpeechRecognition ?? api.webkitSpeechRecognition
    if (Ctor === undefined) return
    setError('')
    setInterim('')
    let recognizer: DictationRecognizer
    try {
      recognizer = new Ctor()
    } catch {
      // Construction throws when the engine refuses the feature outright.
      setError('unavailable')
      return
    }
    recognizer.continuous = true
    recognizer.interimResults = true
    recognizer.lang =
      typeof navigator !== 'undefined' && navigator.language !== '' ? navigator.language : 'en-US'
    recognizer.onresult = (event) => {
      let hypothesis = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result === undefined) continue
        const alternative = result[0]
        if (alternative === undefined) continue
        if (result.isFinal) {
          const text = alternative.transcript.trim()
          if (text !== '') segmentRef.current(text)
        } else {
          hypothesis += alternative.transcript
        }
      }
      setInterim(hypothesis)
    }
    recognizer.onerror = (event) => {
      if (SILENT_ERRORS.has(event.error)) return
      // Permission denials end the wish; the engine cannot recover them.
      wantedRef.current = false
      setListening(false)
      setInterim('')
      setError(event.error)
    }
    recognizer.onend = () => {
      // Engines end the session after a silence pause; hold the microphone
      // while the user still wants it. A refused restart falls through to
      // the ordinary stop path.
      if (wantedRef.current) {
        try {
          recognizer.start()
          return
        } catch {
          wantedRef.current = false
        }
      }
      if (recognizerRef.current === recognizer) recognizerRef.current = null
      setListening(false)
      setInterim('')
    }
    recognizerRef.current = recognizer
    try {
      recognizer.start()
    } catch {
      recognizerRef.current = null
      setError('start-failed')
      return
    }
    wantedRef.current = true
    setListening(true)
  }, [])

  const toggle = useCallback(() => {
    if (wantedRef.current) {
      wantedRef.current = false
      recognizerRef.current?.stop()
      // State clears land in onend.
      return
    }
    start()
  }, [start])

  return { listening, interim, error, toggle }
}
