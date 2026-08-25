# Agent Note: Composer voice dictation over the Web Speech API

Status: implemented

English | [中文](2026-08-25-composer-voice-dictation-web-speech.zh.md)

## Problem

The composer accepted typed input only. Users on the web surface who wanted to speak a prompt had to dictate into an external tool and paste the text, losing interim feedback, punctuation handling, and the draft-preserving append behavior a native control would have.

## Decision

The composer's trailing row gains one always-visible dictate button between the ContextMeter ring and the send/stop controls. The button lives in `ui-conversation`'s `skeleton` domain (`DictateButton.tsx`), driven by a package-owned recognizer hook (`speech-dictation.ts`) that wraps the Web Speech API's vendor-prefixed constructor pair.

The hook owns the recognizer lifecycle: continuous mode with interim results, automatic restart after engine-initiated silence ends (the user's wish outlives one recognition session), terminal state on error codes other than `no-speech` and `aborted`, and microphone release on unmount. Finalized segments stream to the button through a ref-stable callback; the component appends each segment to the current draft via `inputActions.setDraft` — the machine's single public write path — joining with a single space and leaving one trailing space for the next segment or continued typing.

Engines without the API (Firefox) render no button at all; the capability check is a module-level function, not a build-time flag. Engine failures surface in the button's tooltip through four new bilingual `conversation` locale keys (`input.dictate`, `.listening`, `.interim`, `.error`); permission denials are sticky until the next start attempt. While listening, the capsule glyph fills and a pulsing ring animates around the button so state reads without color alone.

The control renders only when the session machine is live (`live` gate in InputBar), so the inert hero/no-workspace bar shows nothing new. It sits inside the shipped trailing flex row rather than a new slot: this is product chrome owned by the same package that owns the row, not a third-party extension point, and a slot would add composition surface for a control with exactly one consumer.

## Alternatives considered

**A dynamic Cordis plugin registering `conversation.input.right`.** A dynamic prototype proved the interaction first, but as the shipped form it would keep dictation out of every static bundle, depend on CSS-module hash selectors (`uV2eYG_trailing`) that break across rebuilds to position itself between the context icon and send, and force a permanent host-side RPC surface for a purely client feature. In-source placement deletes all three costs.

**A separate `ui-dictation` client package.** The repo convention is one UI feature per package, but this control is two files inside the composer it extends, shares the composer's stylesheet and locale namespace, and has no service, store, or slot of its own. A package would add manifest, tsconfig, invariant, bundle-row, and README overhead for code that cannot exist outside InputBar.

**Recording audio and transcribing server-side.** Local browser transcription keeps audio off the machine entirely — no upload consent flow, no provider key, no latency. It loses accuracy on noisy input relative to a hosted model, which is acceptable for prompt drafting.

## Consequences

Dictation now works wherever the browser ships the Web Speech API (Chrome, Edge, Safari), with zero new dependencies and zero network calls from harness code — the browser's own speech service does the transcription under its existing permission model. The feature inherits the composer's own tests and styling conventions instead of defining parallel ones.

The restart loop means a muted microphone can hold the recognizer in start/end cycles while listening; the engine surfaces `audio-capture` in that case, which lands in the tooltip like any other failure. Coverage of the hook's restart branch depends on jsdom-friendly stubbing; the spec drives the recognizer handlers directly rather than relying on engine timing.
