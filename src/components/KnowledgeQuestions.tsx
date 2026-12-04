import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { askKnowledge, listKnowledgeAnswers, type KnowledgeAnswer } from '../services/api';

export function KnowledgeQuestions() {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<KnowledgeAnswer[]>([]);
  const [loading, setLoading] = useState(true);
  const [asking, setAsking] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [questionError, setQuestionError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    listKnowledgeAnswers()
      .then((items) => { if (active) setAnswers(items); })
      .catch((error: Error) => { if (active) setHistoryError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || asking || loading) return;
    setAsking(true);
    setQuestionError('');
    try {
      const entry = await askKnowledge(question.trim());
      setAnswers((history) => [entry, ...history]);
      setQuestion('');
    } catch (error) {
      setQuestionError((error as Error).message);
    } finally {
      setAsking(false);
    }
  }

  return (
    <section className="lg:col-span-5 p-6 sm:p-7 rounded-2xl bg-[#292725] text-[#F5F2ED] border border-[#3A3632] shadow-md space-y-5">
      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-[#E87543]">Knowledge Q&A Console</span>
        <h2 className="font-display text-xl font-bold">Ask Your Knowledge Base</h2>
        <p className="text-xs text-[#D9C6B2]/80">Answers include quotes from the documents used.</p>
      </div>
      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <textarea
          rows={3}
          aria-label="Question for your knowledge base"
          maxLength={1000}
          value={question}
          disabled={asking}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="e.g., What are the priorities in my saved project notes?"
          className="w-full p-3.5 rounded-xl bg-[#35312D] border border-[#4A453F] text-sm placeholder:text-[#A8A096] focus:outline-none focus:border-[#E87543] resize-y"
        />
        <div className="flex justify-end">
          <button type="submit" disabled={!question.trim() || asking || loading}
            className="px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {asking ? 'Finding an answer…' : 'Ask Question'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
      {questionError && <p role="alert" className="text-sm text-[#FFA98C]">{questionError}</p>}
      {loading && <p role="status" className="text-xs text-[#D9C6B2]">Loading previous answers…</p>}
      {historyError && (
        <div className="space-y-2 text-xs">
          <p role="alert" className="text-[#FFA98C]">{historyError}</p>
          <button type="button" className="underline cursor-pointer" disabled={asking} onClick={() => {
            setHistoryError('');
            setLoading(true);
            setReload((count) => count + 1);
          }}>Retry answer history</button>
        </div>
      )}
      {!loading && !historyError && answers.length === 0 && (
        <p className="text-xs text-[#D9C6B2]">Upload a source and ask a question to start your history.</p>
      )}
      <div className="space-y-3" aria-live="polite">
        {answers.map((entry) => (
          <article key={entry.id} className="rounded-xl bg-[#35312D] border border-[#4A453F] p-4 space-y-2.5 break-words">
            <div>
              <h3 className="text-sm font-semibold">{entry.question}</h3>
              <time dateTime={entry.created_at} className="text-xs text-[#D9C6B2]">{new Date(entry.created_at).toLocaleString()}</time>
            </div>
            {!entry.sufficient && <p className="text-xs font-semibold text-[#EAAE92]">Insufficient information</p>}
            <p className="text-sm whitespace-pre-wrap">{entry.answer}</p>
            {entry.citations.length > 0 && (
              <ul className="space-y-2 border-t border-[#4A453F] pt-2.5">
                {entry.citations.map((citation) => (
                  <li key={`${citation.document_id}-${citation.page_number}-${citation.section}`} className="text-xs text-[#D9C6B2]">
                    <p className="font-semibold text-[#EAAE92]">
                      {citation.filename} · {citation.page_number === null ? `Section ${citation.section}` : `Page ${citation.page_number}`}
                    </p>
                    <blockquote className="mt-0.5">“{citation.quote}”</blockquote>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
