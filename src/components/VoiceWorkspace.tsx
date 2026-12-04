import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Mic, Square, Volume2 } from 'lucide-react';
import { clearVoiceHistory, listVoiceTurns, sendVoiceTurn, type VoiceTurn } from '../services/api';
import { attachRecognition, type BrowserRecognition, type RecognitionPhase } from '../services/voiceRecognition';

type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserRecognition;
  webkitSpeechRecognition?: new () => BrowserRecognition;
};

const recognitionErrors: Record<string, string> = {
  'not-allowed': 'Microphone permission was denied. Allow it in browser settings or type your message.',
  'service-not-allowed': 'The browser blocked speech recognition. Check site permissions or type your message.',
  'audio-capture': 'No microphone was detected. Connect one or type your message.',
  'no-speech': 'No speech was detected. Try again or type your message.',
  network: 'The browser speech service could not connect. You can still type your message.',
};

export function VoiceWorkspace() {
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [transcript, setTranscript] = useState('');
  const [phase, setPhase] = useState<RecognitionPhase>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const recognition = useRef<ReturnType<typeof attachRecognition> | null>(null);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const mounted = useRef(true);
  const speechWindow = window as SpeechWindow;
  const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  const synthesis = window.speechSynthesis;
  const canSpeak = Boolean(synthesis && window.SpeechSynthesisUtterance);
  const capturing = phase === 'requesting' || phase === 'listening';

  useEffect(() => {
    let active = true;
    listVoiceTurns()
      .then((items) => { if (active) setTurns(items); })
      .catch((failure: Error) => { if (active) setHistoryError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recognition.current?.close();
      if (utterance.current) {
        utterance.current = null;
        window.speechSynthesis?.cancel();
      }
    };
  }, []);

  function stopSpeaking() {
    utterance.current = null;
    synthesis?.cancel();
    setSpeaking(false);
  }

  function speak(text: string) {
    if (!canSpeak || recognition.current || !mounted.current) return;
    stopSpeaking();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = navigator.language || 'en-US';
    utterance.current = speech;
    speech.onstart = () => { if (utterance.current === speech) setSpeaking(true); };
    speech.onend = () => { if (utterance.current === speech) { utterance.current = null; setSpeaking(false); } };
    speech.onerror = () => {
      if (utterance.current !== speech) return;
      utterance.current = null;
      setSpeaking(false);
      setError('Playback could not start. Use Replay Latest to try again.');
    };
    try {
      setSpeaking(true);
      synthesis.speak(speech);
    } catch {
      utterance.current = null;
      setSpeaking(false);
      setError('Playback could not start. Use Replay Latest to try again.');
    }
  }

  function toggleMicrophone() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    if (!Recognition || processing || clearing) return;
    stopSpeaking();
    setError('');
    setPhase('requesting');
    try {
      const listener = new Recognition();
      listener.lang = navigator.language || 'en-US';
      listener.continuous = false;
      listener.interimResults = true;
      const initial = transcript.trimEnd();
      recognition.current = attachRecognition(listener, {
        onPhase(next) {
          if (next === 'idle') recognition.current = null;
          if (mounted.current) setPhase(next);
        },
        onTranscript: (detected) => setTranscript([initial, detected].filter(Boolean).join(' ').slice(0, 3000)),
        onError: (code) => setError(recognitionErrors[code] ?? 'Speech recognition failed. Try again or type your message.'),
      });
      listener.start();
    } catch {
      recognition.current?.close();
      setPhase('idle');
      setError('Could not start the microphone. Check browser permissions or type your message.');
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = transcript.trim();
    if (!message || capturing || processing || clearing || loading) return;
    recognition.current?.close();
    stopSpeaking();
    setProcessing(true);
    setError('');
    try {
      const item = await sendVoiceTurn(message);
      if (!mounted.current) return;
      setTurns((current) => [item, ...current]);
      setTranscript('');
      speak(item.reply);
    } catch (failure) {
      if (mounted.current) setError((failure as Error).message);
    } finally {
      if (mounted.current) setProcessing(false);
    }
  }

  async function clear() {
    if (clearing || processing || !window.confirm('Clear all saved Voice Hub conversations?')) return;
    stopSpeaking();
    setClearing(true);
    setError('');
    try {
      await clearVoiceHistory();
      setTurns([]);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setClearing(false);
    }
  }

  const micStatus = phase === 'requesting' ? 'Waiting for microphone permission…'
    : phase === 'listening' ? 'Listening…' : phase === 'stopping' ? 'Review or edit your transcript.'
      : processing ? 'Generating a reply…' : speaking ? 'Speaking…' : 'Ready';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 p-6 sm:p-7 rounded-2xl bg-[#292725] text-[#F5F2ED] border border-[#3A3632] shadow-md space-y-5">
        <div className="p-6 rounded-xl bg-[#35312D] border border-[#4A453F] text-center space-y-3">
          <button type="button" onClick={toggleMicrophone} disabled={!Recognition || processing || clearing || phase === 'stopping'}
            aria-label={phase === 'idle' ? 'Start listening' : 'Stop listening'}
            className="w-20 h-20 rounded-2xl mx-auto grid place-items-center bg-[#E87543] hover:bg-[#d66535] cursor-pointer disabled:opacity-50">
            {phase === 'idle' ? <Mic className="w-8 h-8" /> : <Square className="w-7 h-7" />}
          </button>
          <h2 className="font-display text-lg font-bold">Push-to-Talk Studio</h2>
          <p role="status" className="text-xs text-[#D9C6B2]">{micStatus}</p>
          {!Recognition && <p className="text-xs text-[#D9C6B2]">Speech recognition is unavailable in this browser. Type your message below.</p>}
          {!canSpeak && <p className="text-xs text-[#D9C6B2]">Speech playback is unavailable in this browser.</p>}
        </div>
        <form onSubmit={send} className="space-y-3">
          <label className="block space-y-1 text-xs font-medium">
            <span>Transcript or typed message</span>
            <textarea rows={4} maxLength={3000} required value={transcript}
              disabled={processing || clearing || capturing} onChange={(event) => {
                recognition.current?.markEdited();
                setTranscript(event.target.value);
              }}
              placeholder="Speak or type, then review your message before sending."
              className="block w-full rounded-xl bg-[#35312D] border border-[#4A453F] p-3 text-sm resize-y" />
          </label>
          <button type="submit" disabled={!transcript.trim() || capturing || processing || loading || clearing}
            className="px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-xs font-semibold cursor-pointer disabled:opacity-50">
            {processing ? 'Sending…' : 'Send Message'}
          </button>
        </form>
        {error && <p role="alert" className="text-sm text-[#FFA98C]">{error}</p>}
      </section>

      <section className="lg:col-span-7 p-6 sm:p-7 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] shadow-xs space-y-4">
        <h2 className="font-display text-lg font-semibold flex items-center gap-2"><MessageSquare className="w-4 h-4 text-[#E87543]" /> Conversation & Transcript History</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!turns.length || !canSpeak || processing || clearing || phase !== 'idle'}
            className="px-3 py-2 rounded-xl bg-[#292725] text-[#F5F2ED] text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            onClick={() => { setError(''); speak(turns[0].reply); }}><Volume2 className="w-3.5 h-3.5" /> Replay Latest</button>
          <button type="button" disabled={!speaking} onClick={stopSpeaking}
            className="px-3 py-2 rounded-xl border border-[#D7CEC3] text-xs font-semibold cursor-pointer disabled:opacity-50">Stop Playback</button>
          <button type="button" disabled={!turns.length || processing || clearing || phase !== 'idle'} onClick={() => void clear()}
            className="px-3 py-2 rounded-xl border border-[#D7CEC3] text-xs font-semibold cursor-pointer disabled:opacity-50">{clearing ? 'Clearing…' : 'Clear History'}</button>
        </div>
        {loading && <p role="status" className="text-xs text-[#777068]">Loading conversation…</p>}
        {historyError && <div className="space-y-2 text-xs">
          <p role="alert" className="text-[#9E442D]">{historyError}</p>
          <button type="button" className="underline cursor-pointer" disabled={processing || clearing} onClick={() => {
            setHistoryError('');
            setLoading(true);
            setReload((count) => count + 1);
          }}>Retry loading conversation</button>
        </div>}
        {!loading && !historyError && !turns.length && <p className="text-xs text-[#777068]">Send a message to start a conversation.</p>}
        <div className="space-y-3" aria-live="polite">
          {turns.map((turn) => <article key={turn.id} className="rounded-xl border border-[#D7CEC3] bg-[#EAE2D8] p-4 space-y-2 text-sm break-words">
            <time dateTime={turn.created_at} className="text-xs text-[#777068]">{new Date(turn.created_at).toLocaleString()}</time>
            <p className="whitespace-pre-wrap"><strong>You</strong> · {turn.transcript}</p>
            <p className="whitespace-pre-wrap"><strong>Assistant</strong> · {turn.reply}</p>
          </article>)}
        </div>
      </section>
    </div>
  );
}
