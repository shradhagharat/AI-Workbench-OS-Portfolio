/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Workflow,
  Bot,
  Mic,
  PenTool,
  Search,
  Plus,
  FileText,
  Upload,
  FolderOpen,
  Check,
  Trash2,
  Sliders,
} from 'lucide-react';
import { deleteDocument, listDocuments, uploadDocument, type StoredDocument } from '../services/api';
import { ProviderSettings } from './ProviderSettings';
import { KnowledgeQuestions } from './KnowledgeQuestions';
import { CreatorWorkspace } from './CreatorWorkspace';
import { AutomationWorkspace } from './AutomationWorkspace';
import { AgentWorkspace } from './AgentWorkspace';
import { VoiceWorkspace } from './VoiceWorkspace';

interface HubViewProps {
  onSendToPromptBar: (promptText: string) => void;
}

/* ============================================================================
   1. KNOWLEDGE HUB VIEW
   - Warm beige workspace
   - Dark question-and-answer feature panel (#292725)
   - Document upload area with a dashed border
   - Source/document cards with clear visual separation
   ============================================================================ */
export function KnowledgeHubView() {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [actionError, setActionError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const busy = loading || uploading || deletingId !== null;

  useEffect(() => {
    let active = true;
    listDocuments()
      .then((items) => { if (active) setDocuments(items); })
      .catch((error: Error) => { if (active) setListError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadCount]);

  function refreshLibrary() {
    setLoading(true);
    setListError('');
    setReloadCount((count) => count + 1);
  }

  function toggleUploadForm() {
    setFile(null);
    setActionError('');
    setShowAddForm((shown) => !shown);
  }

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setUploading(true);
    setActionError('');
    try {
      const document = await uploadDocument(file);
      setDocuments((items) => [document, ...items]);
      setFile(null);
      setShowAddForm(false);
      if (listError) refreshLibrary();
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(document: StoredDocument) {
    if (busy || !window.confirm(`Delete "${document.filename}" from the library?`)) return;
    setDeletingId(document.id);
    setActionError('');
    try {
      await deleteDocument(document.id);
      setDocuments((items) => items.filter((item) => item.id !== document.id));
    } catch (error) {
      setActionError((error as Error).message);
      refreshLibrary();
    } finally {
      setDeletingId(null);
    }
  }

  const query = searchQuery.trim().toLowerCase();
  const filteredDocs = documents.filter((doc) =>
    doc.filename.toLowerCase().includes(query) || doc.file_type.toLowerCase().includes(query)
  );

  return (
    <div className="space-y-8">
      {/* Warm Beige Header Surface */}
      <section className="p-6 sm:p-8 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#E87543]">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Knowledge Hub</span>
            <span className="text-[#B96C57]" aria-hidden="true">·</span>
            <span className="text-[#777068]">Document & Note Retrieval</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#302D29] tracking-tight">
            Search and query your saved knowledge
          </h1>
          <p className="text-sm sm:text-base text-[#777068] leading-relaxed">
            Keep text-based PDFs and TXT notes in one library and find them by filename or file type.
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={uploading}
            onClick={toggleUploadForm}
            className="px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] font-semibold text-xs sm:text-sm transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Document or Note</span>
          </button>
        </div>
      </section>

      {/* Main Two-Column Knowledge Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Dashed Document Upload Area + Search & Saved Source Cards */}
        <div className="lg:col-span-7 space-y-6">
          {/* Dashed Upload & Source Entry Area */}
          <section className="p-6 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] shadow-xs space-y-4">
            <div className="p-5 rounded-xl bg-[#EAE2D8]/75 border-2 border-dashed border-[#B96C57]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#E87543]/15 text-[#E87543] flex items-center justify-center shrink-0 mt-0.5">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-sm font-semibold text-[#302D29]">
                    Upload Documents or Notes
                  </h2>
                  <p className="text-xs text-[#777068] leading-relaxed">
                    Choose a text-based PDF or UTF-8 TXT file up to 10 MiB.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={toggleUploadForm}
                className="px-4 py-2 rounded-xl bg-[#292725] hover:bg-[#35312D] text-[#F5F2ED] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
              >
                {showAddForm ? 'Close Form' : 'Choose a File'}
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleUpload}
                className="p-4 rounded-xl bg-[#EAE2D8] border border-[#D7CEC3] flex flex-wrap items-end gap-3"
              >
                <label className="min-w-0 flex-1 space-y-1 text-xs font-medium text-[#302D29]">
                  <span>Document file</span>
                  <input
                    type="file"
                    accept=".pdf,.txt"
                    required
                    disabled={uploading}
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F5F0] border border-[#D7CEC3] text-sm"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy || !file}
                  className="px-4 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {uploading ? 'Uploading…' : 'Upload'}
                </button>
              </form>
            )}
            {actionError && <p role="alert" className="text-sm text-[#9E442D]">{actionError}</p>}
          </section>

          {/* Saved Sources List with Clear Visual Card Separation */}
          <section className="p-6 rounded-2xl bg-[#E5DED4] border border-[#D7CEC3] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#302D29]">
                  Saved Knowledge Library
                </h2>
                <p className="text-xs text-[#777068] mt-0.5">
                  Filter your uploaded documents and notes.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#777068] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search saved sources"
                  placeholder="Search saved sources..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#F8F5F0] border border-[#D7CEC3] text-xs sm:text-sm text-[#302D29] placeholder:text-[#777068] focus:outline-none focus:border-[#E87543]"
                />
              </div>
            </div>

            {loading ? (
              <p role="status" className="text-sm text-[#777068]">Loading the library…</p>
            ) : listError ? (
              <div className="space-y-2 text-sm">
                <p role="alert" className="text-[#9E442D]">{listError}</p>
                <button type="button" onClick={refreshLibrary} className="text-[#302D29] underline cursor-pointer">
                  Retry loading documents
                </button>
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="py-10 px-6 rounded-xl bg-[#F8F5F0] border border-[#D7CEC3] text-center space-y-3">
                <div className="w-11 h-11 rounded-xl bg-[#EAE2D8] text-[#B96C57] flex items-center justify-center mx-auto">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="font-display text-sm font-semibold text-[#302D29]">
                    {documents.length === 0
                      ? 'Your knowledge library is empty'
                      : 'No sources match your search'}
                  </h3>
                  <p className="text-xs text-[#777068] leading-relaxed">
                    {documents.length === 0
                      ? 'Upload a PDF or TXT file to start your library.'
                      : 'Try a different keyword or clear the search filter.'}
                  </p>
                </div>
                {documents.length === 0 && (
                  <div className="pt-2 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(true)}
                      className="px-3.5 py-2 rounded-lg bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add First Source</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredDocs.map((doc, idx) => (
                  <div
                    key={doc.id}
                    className={`p-4 rounded-xl border border-[#D7CEC3] shadow-2xs flex items-start justify-between gap-4 ${
                      idx % 2 === 0 ? 'bg-[#F8F5F0]' : 'bg-[#EAE2D8]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-[#777068]">
                        <FileText className="w-3.5 h-3.5 text-[#E87543] shrink-0" />
                        <span className="font-medium text-[#B96C57]">{doc.file_type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                      </div>
                      <h3 className="font-display text-sm font-semibold text-[#302D29] truncate">
                        {doc.filename}
                      </h3>
                      <p className="text-xs text-[#777068] leading-relaxed">
                        {new Intl.NumberFormat(undefined, { style: 'unit', unit: 'byte' }).format(doc.size_bytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(doc)}
                      className="p-1.5 text-[#777068] hover:text-[#B96C57] rounded-lg shrink-0 cursor-pointer disabled:opacity-50"
                      aria-label={`${deletingId === doc.id ? 'Deleting' : 'Delete'} ${doc.filename}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <KnowledgeQuestions />
      </div>
    </div>
  );
}

/* ============================================================================
   2. AUTOMATION HUB VIEW
   - Dark workflow canvas / dark workflow preview panel (#292725)
   - Orange (#E87543) for triggers and terracotta (#B96C57) for actions
   - Show workflow steps with connected visual elements
   - Keep saved routines (#F8F5F0) and activity sections (#EAE2D8) visually distinct
   ============================================================================ */
export function AutomationHubView() {
  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="p-6 sm:p-8 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#B96C57]">
            <Workflow className="w-4 h-4 shrink-0" />
            <span>Automation Hub</span>
            <span className="text-[#D7CEC3]" aria-hidden="true">·</span>
            <span className="text-[#777068]">Workflows & Connected Tasks</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#302D29] tracking-tight">
            Automate document summaries
          </h1>
          <p className="text-sm sm:text-base text-[#777068] leading-relaxed">
            Run a summary on an uploaded document and review its output and execution history.
          </p>
        </div>

      </section>

      <AutomationWorkspace />
    </div>
  );
}

/* ============================================================================
   3. AGENT HUB VIEW
   - Prominent dark agent-creation panel (#292725)
   - Warm cards (#F8F5F0 & #EAE2D8) for agent profiles
   - Clearly distinguish agent name, role, objective and execution plan
   ============================================================================ */
export function AgentHubView() {
  return (
    <div className="space-y-8">
      <section className="p-6 sm:p-8 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#E87543]">
            <Bot className="w-4 h-4 shrink-0" />
            <span>Agent Hub</span>
            <span className="text-[#D7CEC3]" aria-hidden="true">·</span>
            <span className="text-[#777068]">Specialized AI Assistants</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#302D29] tracking-tight">
            Research your saved documents
          </h1>
          <p className="text-sm sm:text-base text-[#777068] leading-relaxed">
            Ask a research assistant to find evidence, cite sources, and prepare a brief for your approval.
          </p>
        </div>
      </section>

      <AgentWorkspace />
    </div>
  );
}

/* ============================================================================
   4. VOICE HUB VIEW
   - Dark central voice interaction panel (#292725)
   - Orange microphone control (#E87543)
   - Warm transcript/history area (#F8F5F0 & #EAE2D8)
   ============================================================================ */
export function VoiceHubView() {
  return (
    <div className="space-y-8">
      <section className="p-6 sm:p-8 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#B96C57]">
            <Mic className="w-4 h-4 shrink-0" />
            <span>Voice Hub</span>
            <span className="text-[#D7CEC3]" aria-hidden="true">·</span>
            <span className="text-[#777068]">Spoken Commands & Conversation Log</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#302D29] tracking-tight">
            Talk with your AI assistant
          </h1>
          <p className="text-sm sm:text-base text-[#777068] leading-relaxed">
            Speak or type a message, review the transcript, and hear the reply.
          </p>
        </div>
      </section>

      <VoiceWorkspace />
    </div>
  );
}

/* ============================================================================
   5. CREATOR HUB VIEW
   - Dark content-generation / script editor panel (#292725)
   - Warm cards (#F8F5F0 & #EAE2D8) for content ideas and formats
   - Terracotta (#B96C57) and orange (#E87543) for important actions
   ============================================================================ */
export function CreatorHubView({ onSendToPromptBar }: HubViewProps) {
  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="p-6 sm:p-8 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#E87543]">
            <PenTool className="w-4 h-4 shrink-0" />
            <span>Creator Hub</span>
            <span className="text-[#D7CEC3]" aria-hidden="true">·</span>
            <span className="text-[#777068]">Research, Scripts & Content Planning</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#302D29] tracking-tight">
            Develop ideas, scripts, and content plans
          </h1>
          <p className="text-sm sm:text-base text-[#777068] leading-relaxed">
            Collect research angles, shape scripts and outlines, and organize upcoming articles or presentations in one studio.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onSendToPromptBar('Brainstorm 5 content ideas and a script outline for my next post')
          }
          className="px-4 py-2.5 rounded-xl bg-[#B96C57] hover:bg-[#a65d49] text-[#F5F2ED] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          Brainstorm in Command Bar
        </button>
      </section>

      <CreatorWorkspace />
    </div>
  );
}

/* ============================================================================
   6. SETTINGS VIEW
   - Warm neutral panels (#F8F5F0 and #EAE2D8) with clearly separated setting groups
   ============================================================================ */
interface SettingsViewProps {
  defaultStartHub: string;
  setDefaultStartHub: (val: string) => void;
  beginnerHintsEnabled: boolean;
  setBeginnerHintsEnabled: (val: boolean) => void;
  compactCards: boolean;
  setCompactCards: (val: boolean) => void;
}

export function SettingsView({
  defaultStartHub,
  setDefaultStartHub,
  beginnerHintsEnabled,
  setBeginnerHintsEnabled,
  compactCards,
  setCompactCards,
}: SettingsViewProps) {
  const [defaultTone, setDefaultTone] = useState('Clear & Concise');
  const [autoTranscribeVoice, setAutoTranscribeVoice] = useState(true);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = () => {
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  return (
    <div className="space-y-8 max-w-4xl">
      {/* Header */}
      <section className="p-6 sm:p-8 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#E87543]">
          <Sliders className="w-4 h-4" />
          <span>Workspace Configuration</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#302D29] tracking-tight">
          Settings
        </h1>
        <p className="text-sm sm:text-base text-[#777068] leading-relaxed">
          Manage your workspace layout, command bar defaults, and hub preferences. Changes apply immediately to this prototype session.
        </p>
      </section>

      {/* Section 1: General & Navigation */}
      <section className="p-6 sm:p-7 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] shadow-xs space-y-6">
        <div className="border-b border-[#D7CEC3] pb-4">
          <h2 className="font-display text-lg font-semibold text-[#302D29]">
            1. Workspace & Navigation
          </h2>
          <p className="text-xs text-[#777068] mt-0.5">
            Control which screen opens first and how your workspace hubs are displayed.
          </p>
        </div>

        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <label
                htmlFor="settings-start-hub"
                className="block text-sm font-medium text-[#302D29]"
              >
                Default Startup Screen
              </label>
              <p className="text-xs text-[#777068]">
                Choose the primary view shown when launching AI Workbench OS.
              </p>
            </div>
            <select
              id="settings-start-hub"
              value={defaultStartHub}
              onChange={(e) => setDefaultStartHub(e.target.value)}
              className="px-4 py-2.5 rounded-xl bg-[#EAE2D8] border border-[#D7CEC3] text-sm text-[#302D29] focus:outline-none focus:border-[#E87543]"
            >
              <option value="Dashboard">Dashboard (Command Centre)</option>
              <option value="Knowledge Hub">Knowledge Hub</option>
              <option value="Automation Hub">Automation Hub</option>
              <option value="Agent Hub">Agent Hub</option>
              <option value="Voice Hub">Voice Hub</option>
              <option value="Creator Hub">Creator Hub</option>
            </select>
          </div>

          <div className="pt-5 border-t border-[#D7CEC3] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[#302D29]">
                Hub Card Density
              </p>
              <p className="text-xs text-[#777068]">
                Switch between spacious cards or a more compact dashboard grid.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EAE2D8] border border-[#D7CEC3] self-start sm:self-center">
              <button
                type="button"
                onClick={() => setCompactCards(false)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  !compactCards
                    ? 'bg-[#E87543] text-[#F5F2ED]'
                    : 'text-[#777068] hover:text-[#302D29]'
                }`}
              >
                Spacious
              </button>
              <button
                type="button"
                onClick={() => setCompactCards(true)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  compactCards
                    ? 'bg-[#E87543] text-[#F5F2ED]'
                    : 'text-[#777068] hover:text-[#302D29]'
                }`}
              >
                Compact
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Command Centre & Prompt Bar */}
      <section className="p-6 sm:p-7 rounded-2xl bg-[#EAE2D8] border border-[#D7CEC3] shadow-xs space-y-6">
        <div className="border-b border-[#D7CEC3] pb-4">
          <h2 className="font-display text-lg font-semibold text-[#302D29]">
            2. Command Bar & Assistant Defaults
          </h2>
          <p className="text-xs text-[#777068] mt-0.5">
            Adjust starter prompt suggestions and default writing style across hubs.
          </p>
        </div>

        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[#302D29]">
                Example Prompt Suggestions
              </p>
              <p className="text-xs text-[#777068]">
                Show quick-start example prompts below the main Dashboard command input.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={beginnerHintsEnabled}
              onClick={() => setBeginnerHintsEnabled(!beginnerHintsEnabled)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors self-start sm:self-center cursor-pointer ${
                beginnerHintsEnabled
                  ? 'bg-[#E87543] text-[#F5F2ED]'
                  : 'bg-[#F8F5F0] text-[#777068] border border-[#D7CEC3]'
              }`}
            >
              {beginnerHintsEnabled ? 'Shown on Dashboard' : 'Hidden'}
            </button>
          </div>

          <div className="pt-5 border-t border-[#D7CEC3] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <label
                htmlFor="settings-default-tone"
                className="block text-sm font-medium text-[#302D29]"
              >
                Default Response & Drafting Style
              </label>
              <p className="text-xs text-[#777068]">
                Preferred tone for Creator Hub outlines and Knowledge Hub summaries.
              </p>
            </div>
            <select
              id="settings-default-tone"
              value={defaultTone}
              onChange={(e) => setDefaultTone(e.target.value)}
              className="px-4 py-2.5 rounded-xl bg-[#F8F5F0] border border-[#D7CEC3] text-sm text-[#302D29] focus:outline-none focus:border-[#E87543]"
            >
              <option value="Clear & Concise">Clear & Concise</option>
              <option value="Step-by-Step Beginner Friendly">
                Step-by-Step Beginner Friendly
              </option>
              <option value="Executive Bullet Summary">
                Executive Bullet Summary
              </option>
            </select>
          </div>
        </div>
      </section>

      {/* Section 3: Voice & Audio Preferences */}
      <section className="p-6 sm:p-7 rounded-2xl bg-[#F8F5F0] border border-[#D7CEC3] shadow-xs space-y-6">
        <div className="border-b border-[#D7CEC3] pb-4">
          <h2 className="font-display text-lg font-semibold text-[#302D29]">
            3. Voice & Transcripts
          </h2>
          <p className="text-xs text-[#777068] mt-0.5">
            Configure how spoken notes are handled in Voice Hub.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-[#302D29]">
              Automatic Transcript Formatting
            </p>
            <p className="text-xs text-[#777068]">
              Automatically organize spoken memos into clean paragraphs and action items.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoTranscribeVoice}
            onClick={() => setAutoTranscribeVoice(!autoTranscribeVoice)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors self-start sm:self-center cursor-pointer ${
              autoTranscribeVoice
                ? 'bg-[#E87543] text-[#F5F2ED]'
                : 'bg-[#EAE2D8] text-[#777068] border border-[#D7CEC3]'
            }`}
          >
            {autoTranscribeVoice ? 'Enabled' : 'Disabled'}
          </button>
        </div>
      </section>

      <ProviderSettings />

      {/* Save Action Footer */}
      <div className="flex items-center justify-between pt-2">
        <p className="text-xs text-[#777068]">
          Workspace layout preferences apply to the current session.
        </p>
        <button
          type="button"
          onClick={handleSave}
          className="px-5 py-2.5 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
        >
          {savedBanner ? (
            <>
              <Check className="w-4 h-4" />
              <span>Preferences Saved</span>
            </>
          ) : (
            <span>Save Preferences</span>
          )}
        </button>
      </div>
    </div>
  );
}
