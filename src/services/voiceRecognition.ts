export interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onaudioend: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type RecognitionPhase = 'idle' | 'requesting' | 'listening' | 'stopping';

export function attachRecognition(listener: BrowserRecognition, callbacks: {
  onPhase: (phase: RecognitionPhase) => void;
  onTranscript: (text: string) => void;
  onError: (code: string) => void;
}) {
  let active = true;
  let started = false;
  let finishing = false;
  let edited = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function close(abort: boolean) {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    listener.onstart = listener.onaudioend = listener.onend = listener.onresult = listener.onerror = null;
    if (abort) {
      try {
        listener.abort();
      } catch {
        // The browser may already have closed the recognizer.
      }
    }
    callbacks.onPhase('idle');
  }

  function finish() {
    if (!active || finishing) return;
    finishing = true;
    callbacks.onPhase('stopping');
    // Some recognizers never report an end event after stop or audioend.
    timer = setTimeout(() => close(true), 2000);
  }

  listener.onstart = () => {
    if (!active || finishing) return;
    started = true;
    callbacks.onPhase('listening');
  };
  listener.onaudioend = finish;
  listener.onend = () => close(false);
  listener.onerror = ({ error }) => {
    if (!active) return;
    if (error !== 'aborted') callbacks.onError(error);
    close(true);
  };
  listener.onresult = ({ results }) => {
    if (!active) return;
    const segments = Array.from(results);
    if (!edited) callbacks.onTranscript(segments.map((result) => result[0].transcript).join(' ').trim());
    if (segments.length && segments.every((result) => result.isFinal)) finish();
  };

  return {
    stop() {
      if (!active || finishing) return;
      if (!started) {
        close(true);
        return;
      }
      finish();
      try {
        listener.stop();
      } catch {
        close(true);
      }
    },
    markEdited() { edited = true; },
    close() { close(true); },
  };
}
