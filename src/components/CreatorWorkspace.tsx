import { useEffect, useState, type FormEvent } from 'react';
import { FileEdit, Lightbulb } from 'lucide-react';
import {
  contentTypes, generateDraft, getDraft, listDrafts, saveDraft,
  type ContentType, type CreatorDraft, type DraftSummary,
} from '../services/api';
import { createMarkdownExport } from '../services/markdown';

const inputClass = 'w-full px-3.5 py-2.5 rounded-xl bg-[#EAE2D8] border border-[#D7CEC3] text-sm text-[#302D29] focus:outline-none focus:border-[#E87543]';
const primary = 'px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] text-xs font-semibold cursor-pointer disabled:opacity-50';

export function CreatorWorkspace() {
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<ContentType>(contentTypes[0]);
  const [instructions, setInstructions] = useState('');
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [draft, setDraft] = useState<CreatorDraft | null>(null);
  const [content, setContent] = useState('');
  const [pending, setPending] = useState<'generate' | 'save' | 'open' | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const dirty = draft !== null && content !== draft.content;

  useEffect(() => {
    let active = true;
    listDrafts()
      .then((items) => { if (active) setDrafts(items); })
      .catch((error: Error) => { if (active) setLoadError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  function showDraft(result: CreatorDraft) {
    setDraft(result);
    setContent(result.content);
  }

  function rememberDraft(result: CreatorDraft) {
    setDrafts((items) => [result, ...items.filter((item) => item.id !== result.id)]);
    showDraft(result);
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || loading || !topic.trim()) return;
    if (dirty && !window.confirm('Open the generated draft and discard unsaved edits to the current draft?')) return;
    setPending('generate');
    setNotice(null);
    try {
      rememberDraft(await generateDraft({ topic: topic.trim(), content_type: format, instructions: instructions.trim() }));
      setNotice({ text: 'Draft generated and saved.', error: false });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setPending(null);
    }
  }

  async function openDraft(id: string) {
    if (pending || id === draft?.id) return;
    if (dirty && !window.confirm('Switch drafts and discard unsaved edits?')) return;
    setPending('open');
    setNotice(null);
    try {
      showDraft(await getDraft(id));
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setPending(null);
    }
  }

  async function save() {
    if (!draft || !dirty || !content.trim() || pending) return;
    setPending('save');
    setNotice(null);
    try {
      rememberDraft(await saveDraft(draft.id, content));
      setNotice({ text: 'Changes saved.', error: false });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setPending(null);
    }
  }

  function exportMarkdown() {
    if (!draft || !content.trim()) return;
    const { filename, blob } = createMarkdownExport(draft.topic, content);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 p-6 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] shadow-xs space-y-5">
        <h2 className="font-display text-lg font-semibold text-[#302D29] flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-[#E87543]" /> Content Ideas & Formats
        </h2>
        <form onSubmit={generate} className="space-y-3">
          <label className="block space-y-1 text-xs font-medium">
            <span>Topic</span>
            <input required maxLength={300} value={topic} disabled={pending === 'generate'}
              onChange={(event) => setTopic(event.target.value)} placeholder="Enter a topic or research angle…" className={inputClass} />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Content type</span>
            <select value={format} disabled={pending === 'generate'} onChange={(event) => setFormat(event.target.value as ContentType)} className={inputClass}>
              {contentTypes.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Instructions (optional)</span>
            <textarea rows={3} maxLength={2000} value={instructions} disabled={pending === 'generate'}
              onChange={(event) => setInstructions(event.target.value)} placeholder="Audience, tone, length or structure…" className={inputClass} />
          </label>
          <button type="submit" disabled={!topic.trim() || pending !== null || loading} className={primary}>
            {pending === 'generate' ? 'Generating…' : 'Generate Draft'}
          </button>
        </form>

        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-semibold">Saved Drafts</h3>
          {loading && <p role="status" className="text-xs text-[#777068]">Loading drafts…</p>}
          {loadError && <div className="space-y-2 text-xs">
            <p role="alert" className="text-[#9E442D]">{loadError}</p>
            <button type="button" className="underline cursor-pointer" disabled={pending !== null} onClick={() => {
              setLoadError('');
              setLoading(true);
              setReload((count) => count + 1);
            }}>Retry loading drafts</button>
          </div>}
          {!loading && !loadError && drafts.length === 0 && (
            <p className="p-4 rounded-xl border border-dashed border-[#D7CEC3] bg-[#EAE2D8] text-xs text-[#777068]">
              Generate a draft to start your library.
            </p>
          )}
          {drafts.map((item) => (
            <div key={item.id} className="p-4 rounded-xl bg-[#EAE2D8] border border-[#D7CEC3] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#B96C57]">{item.content_type}</p>
                <p className="text-sm font-bold text-[#302D29] truncate">{item.topic}</p>
              </div>
              <button type="button" onClick={() => void openDraft(item.id)} disabled={pending !== null || draft?.id === item.id}
                aria-label={`Open draft: ${item.topic}`} className="px-3 py-1.5 rounded-lg bg-[#292725] text-[#F5F2ED] text-xs font-medium shrink-0 cursor-pointer disabled:opacity-50">
                {draft?.id === item.id ? 'Open' : 'Load in Editor'}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="lg:col-span-7 p-6 sm:p-7 rounded-2xl bg-[#292725] text-[#F5F2ED] border border-[#3A3632] shadow-md space-y-4">
        <div>
          <span className="text-xs font-semibold text-[#E87543]">Creative Drafting Canvas</span>
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-[#E87543]" /> Script & Outline Editor
          </h2>
        </div>
        {draft && <p className="text-sm text-[#D9C6B2] break-words">{draft.topic}</p>}
        <textarea rows={14} aria-label="Draft content" value={content} maxLength={60000}
          disabled={!draft || pending !== null}
          onChange={(event) => setContent(event.target.value)} placeholder="Generate or open a draft to edit it here."
          className="w-full p-4 rounded-xl bg-[#35312D] border border-[#4A453F] text-sm placeholder:text-[#A8A096] leading-relaxed resize-y" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void save()} disabled={!dirty || !content.trim() || pending !== null} className={primary}>
              {pending === 'save' ? 'Saving…' : 'Save Changes'}
            </button>
            <button type="button" onClick={exportMarkdown} disabled={!draft || !content.trim() || pending !== null}
              className="px-4 py-2.5 rounded-xl bg-[#B96C57] text-xs font-semibold cursor-pointer disabled:opacity-50">Export Markdown</button>
          </div>
          {dirty && <span className="text-xs text-[#D9C6B2]">Unsaved edits</span>}
        </div>
        {pending === 'open' && <p role="status" className="text-xs text-[#D9C6B2]">Opening draft…</p>}
        {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-[#FFA98C]' : 'text-sm text-[#D9C6B2]'}>{notice.text}</p>}
      </section>
    </div>
  );
}
