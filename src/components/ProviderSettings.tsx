import { useEffect, useState, type FormEvent } from 'react';
import {
  getProviderSettings,
  saveProviderSettings,
  testProviderConnection,
  type ProviderStatus,
} from '../services/api';

const fieldClass =
  'mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F8F5F0] border border-[#D7CEC3] text-sm text-[#302D29]';
const buttonClass =
  'px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-default';

export function ProviderSettings() {
  const [settings, setSettings] = useState<ProviderStatus | null>(null);
  const [model, setModel] = useState('');
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [pending, setPending] = useState<'save' | 'test' | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    getProviderSettings()
      .then((current) => {
        if (!active) return;
        setSettings(current);
        setModel(current.model);
      })
      .catch((error: Error) => {
        if (active) setMessage({ text: error.message, error: true });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [retryCount]);

  async function runAction(action: 'save' | 'test') {
    if (!settings || !model.trim() || pending) return;
    setPending(action);
    setMessage(null);
    const preferences = { provider: settings.provider, model: model.trim() };
    try {
      if (action === 'save') {
        const saved = await saveProviderSettings(preferences);
        setSettings(saved);
        setModel(saved.model);
        setMessage({ text: 'Provider settings saved.', error: false });
      } else {
        await testProviderConnection(preferences);
        setMessage({ text: 'Connected. Gemini generated a test response.', error: false });
      }
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    } finally {
      setPending(null);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runAction('save');
  }

  return (
    <section className="p-6 sm:p-7 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] space-y-4">
      <div className="border-b border-[#D7CEC3] pb-4">
        <h2 className="font-display text-lg font-semibold text-[#302D29]">4. AI Provider</h2>
        <p className="text-xs text-[#777068] mt-0.5">Choose a model and test the backend connection.</p>
      </div>

      {loading && <p role="status" className="text-sm text-[#777068]">Loading provider settings…</p>}

      {settings && (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Provider
              <input className={fieldClass} value="Google Gemini" readOnly />
            </label>
            <label className="text-sm font-medium">
              Model ID
              <input
                className={fieldClass}
                value={model}
                maxLength={90}
                required
                disabled={pending !== null}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => {
                  setModel(event.target.value);
                  setMessage(null);
                }}
              />
            </label>
          </div>

          <p className="text-xs text-[#777068]">
            {settings.key_configured
              ? 'The backend has an API key configured.'
              : <>Set <code>GEMINI_API_KEY</code> in <code>backend/.env</code>, then restart FastAPI.</>}
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className={`${buttonClass} bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED]`}
              disabled={pending !== null || !model.trim() || model.trim() === settings.model}
            >
              {pending === 'save' ? 'Saving…' : 'Save Provider Settings'}
            </button>
            <button
              type="button"
              className={`${buttonClass} bg-[#292725] hover:bg-[#35312D] text-[#F5F2ED]`}
              disabled={pending !== null || !model.trim()}
              onClick={() => void runAction('test')}
            >
              {pending === 'test' ? 'Testing…' : 'Test Connection'}
            </button>
          </div>
        </form>
      )}

      {message && (
        <p role={message.error ? 'alert' : 'status'} className={`text-sm ${message.error ? 'text-[#9E442D]' : 'text-[#302D29]'}`}>
          {message.text}
        </p>
      )}
      {!loading && !settings && (
        <button
          type="button"
          className="text-sm text-[#302D29] underline cursor-pointer"
          onClick={() => {
            setLoading(true);
            setMessage(null);
            setRetryCount((count) => count + 1);
          }}
        >
          Retry loading provider settings
        </button>
      )}
    </section>
  );
}
