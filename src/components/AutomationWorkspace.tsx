import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, Clock, FileText, Play, Workflow } from 'lucide-react';
import { listAutomationRuns, listDocuments, startAutomationRun, type AutomationRun, type StoredDocument } from '../services/api';

function isActive(run: AutomationRun) {
  return run.status === 'pending' || run.status === 'running';
}

function formattedTime(value: string) {
  return new Date(value).toLocaleString();
}

export function AutomationWorkspace() {
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [documentId, setDocumentId] = useState('');
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [pollError, setPollError] = useState('');
  const [reload, setReload] = useState(0);
  const retry = useRef<{ documentId: string; requestId: string } | null>(null);
  const active = runs.some(isActive);
  const selected = runs.find((run) => run.id === selectedId) ?? runs[0];
  const selectedDocumentActive = runs.some((run) => run.document_id === documentId && isActive(run));

  useEffect(() => {
    let mounted = true;
    Promise.all([listDocuments(), listAutomationRuns()])
      .then(([files, history]) => {
        if (!mounted) return;
        setDocuments(files);
        setDocumentId((current) => files.some((file) => file.id === current) ? current : (files[0]?.id ?? ''));
        setRuns(history);
      })
      .catch((failure: Error) => { if (mounted) setLoadError(failure.message); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [reload]);

  useEffect(() => {
    if (!active || loading) return;
    let mounted = true;
    let timer: number;
    async function refresh() {
      try {
        const history = await listAutomationRuns();
        if (mounted) {
          // A POST might complete while this poll is in flight. Keep local runs the poll could not see.
          setRuns((current) => [...current.filter((run) => !history.some((item) => item.id === run.id)), ...history]);
          setPollError('');
        }
      } catch (failure) {
        if (mounted) setPollError((failure as Error).message);
      } finally {
        if (mounted) timer = window.setTimeout(refresh, 1500);
      }
    }
    timer = window.setTimeout(refresh, 800);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [active, loading]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!documentId || selectedDocumentActive || starting || loading) return;
    if (retry.current?.documentId !== documentId) {
      retry.current = { documentId, requestId: crypto.randomUUID() };
    }
    setStarting(true);
    setError('');
    try {
      const run = await startAutomationRun(documentId, retry.current.requestId);
      setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
      setSelectedId(run.id);
      retry.current = null;
    } catch (failure) {
      setError((failure as Error).message);
      // Retain the ID so a retry after a lost response returns the original run.
    } finally {
      setStarting(false);
    }
  }

  function refreshWorkspace() {
    setLoadError('');
    setPollError('');
    setLoading(true);
    setReload((count) => count + 1);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-6 p-6 sm:p-7 rounded-2xl bg-[#292725] text-[#F5F2ED] border border-[#3A3632] shadow-md space-y-5">
        <div>
          <span className="text-xs font-semibold text-[#E87543]">Workflow Canvas</span>
          <h2 className="font-display text-xl font-bold mt-0.5">Summarize a Document</h2>
          <p className="text-xs text-[#D9C6B2] mt-1">Get a structured summary, key points, and suggested actions.</p>
        </div>
        <form onSubmit={start} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-medium text-[#D9C6B2]">
            <span>Uploaded document</span>
            <select value={documentId} onChange={(event) => { setDocumentId(event.target.value); setError(''); }}
              disabled={loading || starting || documents.length === 0}
              className="block w-full px-3.5 py-2.5 rounded-xl bg-[#35312D] border border-[#4A453F] text-[#F5F2ED] text-sm">
              {documents.length === 0 && <option value="">No documents available</option>}
              {documents.map((document) => <option key={document.id} value={document.id}>{document.filename}</option>)}
            </select>
          </label>
          <div className="rounded-xl bg-[#35312D] border border-[#4A453F] p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2"><FileText className="w-4 h-4 text-[#E87543]" /> Read the uploaded document</div>
            <ArrowDown className="ml-0.5 w-3 h-3 text-[#D9C6B2]" />
            <div className="flex items-center gap-2"><Workflow className="w-4 h-4 text-[#EAAE92]" /> Generate and save the summary</div>
          </div>
          <button type="submit" disabled={!documentId || loading || starting || selectedDocumentActive}
            className="px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-2">
            <Play className="w-4 h-4" /> {starting ? 'Starting…' : selectedDocumentActive ? 'Run in progress…' : 'Run Workflow'}
          </button>
        </form>
        {loading && <p role="status" className="text-xs text-[#D9C6B2]">Loading documents and runs…</p>}
        {!loading && !loadError && documents.length === 0 && <p className="text-xs text-[#D9C6B2]">Upload a file in Knowledge Hub to run this workflow.</p>}
        {error && <p role="alert" className="text-sm text-[#FFA98C]">{error}</p>}
        {loadError && <div className="space-y-2 text-xs">
          <p role="alert" className="text-[#FFA98C]">{loadError}</p>
          <button type="button" className="underline cursor-pointer" onClick={refreshWorkspace}>Retry loading workflow</button>
        </div>}
      </section>

      <section className="lg:col-span-6 space-y-5">
        <div className="p-6 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] space-y-3">
          <h2 className="font-display text-lg font-semibold flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#B96C57]" /> Execution History
          </h2>
          {!loading && !loadError && runs.length === 0 && <p className="text-xs text-[#777068]">Run the workflow to see its result here.</p>}
          {pollError && <p role="alert" className="text-xs text-[#9E442D]">Could not refresh run status. {pollError}</p>}
          {runs.map((run) => (
            <button type="button" key={run.id} onClick={() => setSelectedId(run.id)} aria-pressed={selected?.id === run.id}
              className={`w-full text-left p-3 rounded-xl border border-[#D7CEC3] cursor-pointer ${selected?.id === run.id ? 'bg-[#F8F5F0] ring-1 ring-[#B96C57]' : 'bg-[#F8F5F0]/70'}`}>
              <span className="block text-sm font-semibold truncate">{run.filename}</span>
              <span className="block text-xs text-[#777068]"><span className="capitalize">{run.status}</span> · {formattedTime(run.created_at)}</span>
            </button>
          ))}
        </div>

        {selected && <article className="p-6 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] space-y-3 break-words">
          <h2 className="font-display text-lg font-semibold">Run Details</h2>
          <p role="status" className="text-sm font-medium">{selected.filename} · <span className="capitalize">{selected.status}</span></p>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs text-[#777068]">
            <dt>Queued</dt><dd>{formattedTime(selected.created_at)}</dd>
            {selected.started_at && <><dt>Started</dt><dd>{formattedTime(selected.started_at)}</dd></>}
            {selected.finished_at && <><dt>Finished</dt><dd>{formattedTime(selected.finished_at)}</dd></>}
          </dl>
          {selected.error && <p role="alert" className="text-sm text-[#9E442D]">{selected.error}</p>}
          {selected.result && <div className="space-y-3 text-sm">
            {selected.partial_context && <p className="text-xs font-semibold text-[#9E442D]">This run summarized selected passages from a long document.</p>}
            <div><h3 className="font-semibold">Summary</h3><p className="whitespace-pre-wrap">{selected.result.summary}</p></div>
            <div><h3 className="font-semibold">Key points</h3><ul className="list-disc pl-5">
              {selected.result.key_points.map((point, index) => <li key={index}>{point}</li>)}
            </ul></div>
            <div><h3 className="font-semibold">Suggested action items</h3>
              {selected.result.action_items.length > 0 ? <ul className="list-disc pl-5">
                {selected.result.action_items.map((item, index) => <li key={index}>{item}</li>)}
              </ul> : <p>No action items suggested.</p>}
            </div>
          </div>}
        </article>}
      </section>
    </div>
  );
}
