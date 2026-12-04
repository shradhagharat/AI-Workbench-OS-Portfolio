import { useEffect, useState, type FormEvent } from 'react';
import { Bot, ListChecks } from 'lucide-react';
import { decideAgentApproval, getAgentRun, listAgentRuns, startAgentRun, type AgentRun, type AgentRunSummary } from '../services/api';

const active = (status: AgentRun['status']) => status === 'pending' || status === 'running';
const actionClass = 'px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] text-xs font-semibold cursor-pointer disabled:opacity-50';

export function AgentWorkspace() {
  const [task, setTask] = useState('');
  const [runs, setRuns] = useState<AgentRunSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [run, setRun] = useState<AgentRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [reload, setReload] = useState(0);
  const [pollError, setPollError] = useState('');
  const isActive = Boolean(run && active(run.status));
  const showing = run?.id === selectedId ? run : null;

  useEffect(() => {
    let mounted = true;
    listAgentRuns()
      .then((rows) => {
        if (!mounted) return;
        setRuns(rows);
        setSelectedId((current) => current || rows[0]?.id || '');
      })
      .catch((failure: Error) => { if (mounted) setHistoryError(failure.message); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [reload]);

  useEffect(() => {
    if (!selectedId) return;
    let mounted = true;
    let timer: number;
    async function refresh() {
      try {
        const current = await getAgentRun(selectedId);
        if (!mounted) return;
        setRun(current);
        setPollError('');
        setRuns((history) => history.map((item) => item.id === current.id
          ? { ...item, status: current.status, approval_status: current.approval?.status ?? null } : item));
        if (active(current.status)) timer = window.setTimeout(refresh, 1500);
      } catch (failure) {
        if (!mounted) return;
        setPollError((failure as Error).message);
        timer = window.setTimeout(refresh, 3000);
      }
    }
    void refresh();
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [selectedId]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!task.trim() || starting || loading || deciding || isActive) return;
    setStarting(true);
    setError('');
    try {
      const created = await startAgentRun(task.trim());
      setRuns((history) => [{ ...created, approval_status: null }, ...history]);
      setRun(created);
      setSelectedId(created.id);
      setTask('');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setStarting(false);
    }
  }

  async function decide(decision: 'approve' | 'reject') {
    if (!showing?.approval || showing.approval.status !== 'pending' || deciding) return;
    setDeciding(true);
    setError('');
    try {
      const approval = await decideAgentApproval(showing.approval.id, decision);
      setRun({ ...showing, approval });
      setRuns((history) => history.map((item) =>
        item.id === showing.id ? { ...item, approval_status: approval.status } : item));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setDeciding(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 p-6 sm:p-7 rounded-2xl bg-[#292725] text-[#F5F2ED] border border-[#3A3632] shadow-md space-y-4">
        <h2 className="font-display text-xl font-bold flex items-center gap-2"><Bot className="w-5 h-5 text-[#E87543]" /> Document Research Assistant</h2>
        <p className="text-xs text-[#D9C6B2]">Role: Research and synthesize evidence from your Knowledge Hub.</p>
        <form onSubmit={start} className="space-y-3">
          <label className="block space-y-1 text-xs font-medium">
            <span>Research task</span>
            <textarea rows={4} required maxLength={1500} value={task} disabled={starting} onChange={(event) => setTask(event.target.value)}
              placeholder="Find the workshop date in my notes and propose saving a brief."
              className="block w-full rounded-xl bg-[#35312D] border border-[#4A453F] p-3 text-sm resize-y" />
          </label>
          <button type="submit" disabled={!task.trim() || starting || loading || deciding || isActive} className={actionClass}>
            {starting ? 'Starting…' : isActive ? 'Research in progress…' : 'Run Research'}
          </button>
        </form>
        <div className="rounded-xl bg-[#35312D] border border-[#4A453F] p-3 text-xs space-y-1.5">
          <h3 className="font-semibold text-[#D9C6B2]">Available tools</h3>
          <p>Search documents · Read-only</p>
          <p>Get document information · Read-only</p>
          <p>Propose saving a brief · Requires approval</p>
        </div>
        {error && <p role="alert" className="text-sm text-[#FFA98C]">{error}</p>}
      </section>

      <section className="lg:col-span-7 space-y-5">
        <div className="p-6 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] space-y-3">
          <h2 className="font-display text-lg font-semibold">Previous Runs</h2>
          {loading && <p role="status" className="text-xs">Loading runs…</p>}
          {historyError && <div className="space-y-2 text-xs">
            <p role="alert" className="text-[#9E442D]">{historyError}</p>
            <button type="button" className="underline cursor-pointer" onClick={() => {
              setHistoryError('');
              setLoading(true);
              setReload((count) => count + 1);
            }}>Retry loading runs</button>
          </div>}
          {!loading && !historyError && !runs.length && <p className="text-xs text-[#777068]">Start a task to see its research and activity here.</p>}
          {runs.map((item) => (
            <button key={item.id} type="button" disabled={deciding || starting} aria-pressed={item.id === selectedId}
              onClick={() => { setSelectedId(item.id); setPollError(''); setError(''); }}
              className={`block w-full text-left rounded-xl p-3 border border-[#D7CEC3] cursor-pointer ${item.id === selectedId ? 'bg-[#F8F5F0] ring-1 ring-[#B96C57]' : 'bg-[#F8F5F0]/60'}`}>
              <span className="block text-sm font-semibold truncate">{item.task}</span>
              <span className="block text-xs text-[#777068] capitalize">{item.status}{item.approval_status ? ` · Approval ${item.approval_status}` : ''}</span>
            </button>
          ))}
        </div>

        {pollError && <p role="alert" className="text-sm text-[#9E442D]">{pollError}</p>}
        {selectedId && !showing && !pollError && <p role="status" className="text-xs">Loading run details…</p>}
        {showing && <article className="p-6 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] space-y-4 break-words">
          <h2 className="font-display text-lg font-semibold flex items-center gap-2"><ListChecks className="w-4 h-4 text-[#E87543]" /> Research Run</h2>
          <p role="status" className="text-sm capitalize">{showing.status}</p>
          {showing.error && <p role="alert" className="text-sm text-[#9E442D]">{showing.error}</p>}
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold">Tool Activity</h3>
            {showing.activity.length === 0 && <p className="text-xs text-[#777068]">No tool calls recorded.</p>}
            <ol className="space-y-1 text-xs text-[#777068]">
              {showing.activity.map((entry, index) => <li key={index}>
                <span className="font-semibold text-[#302D29]">{entry.tool}</span> · {entry.status} · {entry.result}
              </li>)}
            </ol>
          </div>
          {showing.answer && <div className="space-y-2">
            <h3 className="text-sm font-semibold">Research Brief</h3>
            <p className="text-sm whitespace-pre-wrap">{showing.answer}</p>
            {showing.citations.length > 0 && <ul className="space-y-1 text-xs text-[#777068]">
              {showing.citations.map((cite) => <li key={`${cite.document_id}-${cite.page_number}-${cite.section}`}>
                <strong>{cite.filename} · {cite.page_number === null ? `Section ${cite.section}` : `Page ${cite.page_number}`}</strong> — “{cite.quote}”
              </li>)}
            </ul>}
          </div>}
          {showing.approval && <div className="rounded-xl bg-[#EAE2D8] border border-[#D7CEC3] p-4 space-y-3">
            <h3 className="text-sm font-semibold">Save a Creator Hub Draft</h3>
            <p className="text-xs capitalize">Approval {showing.approval.status}</p>
            <p className="text-sm font-medium">{showing.approval.title}</p>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-xs font-sans">{showing.approval.content}</pre>
            {showing.approval.status === 'pending' && <div className="flex gap-2">
              <button type="button" disabled={deciding} className={actionClass} onClick={() => void decide('approve')}>Approve and Save</button>
              <button type="button" disabled={deciding} className="px-4 py-2.5 rounded-xl border border-[#B96C57] text-xs font-semibold cursor-pointer disabled:opacity-50" onClick={() => void decide('reject')}>Reject</button>
            </div>}
            {showing.approval.status === 'approved' && <p className="text-xs">Saved in Creator Hub → Saved Drafts.</p>}
          </div>}
        </article>}
      </section>
    </div>
  );
}
