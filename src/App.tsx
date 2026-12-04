/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Workflow,
  Bot,
  Mic,
  PenTool,
  Settings,
  Send,
  ArrowRight,
  Menu,
  X,
  ArrowLeft,
  Layers,
  Terminal,
  Upload,
  Plus,
  FileEdit,
  Sliders,
} from 'lucide-react';
import {
  KnowledgeHubView,
  AutomationHubView,
  AgentHubView,
  VoiceHubView,
  CreatorHubView,
  SettingsView,
} from './components/HubViews';
import { checkBackendHealth } from './services/api';

export type NavSectionId =
  | 'dashboard'
  | 'knowledge'
  | 'automation'
  | 'agent'
  | 'voice'
  | 'creator'
  | 'settings';

type CardSurfaceVariant = 'standard' | 'alternate' | 'dark';

interface HubCardDefinition {
  id: Exclude<NavSectionId, 'dashboard' | 'settings'>;
  title: string;
  category: string;
  description: string;
  focusLabel: string;
  surfaceVariant: CardSurfaceVariant;
  icon: React.ComponentType<{ className?: string }>;
  iconContainerClass: string;
  iconColorClass: string;
  categoryColorClass: string;
}

const HUB_CARDS: HubCardDefinition[] = [
  {
    id: 'knowledge',
    title: 'Knowledge Hub',
    category: 'Documents & Retrieval',
    description:
      'Upload text-based PDFs and TXT notes to a persistent, searchable library.',
    focusLabel: 'Document library',
    surfaceVariant: 'standard', // #F8F5F0
    icon: BookOpen,
    iconContainerClass: 'bg-[#E87543]/15 border border-[#E87543]/30',
    iconColorClass: 'text-[#E87543]',
    categoryColorClass: 'text-[#E87543]',
  },
  {
    id: 'automation',
    title: 'Automation Hub',
    category: 'Workflows & Routines',
    description:
      'Run a document-summary workflow and review its output and execution history.',
    focusLabel: 'Document summaries & logs',
    surfaceVariant: 'dark', // #292725 Dark graphite feature card
    icon: Workflow,
    iconContainerClass: 'bg-[#35312D] border border-[#E87543]/40',
    iconColorClass: 'text-[#E87543]',
    categoryColorClass: 'text-[#D9C6B2]',
  },
  {
    id: 'agent',
    title: 'Agent Hub',
    category: 'Specialized Assistants',
    description:
      'Research saved documents, review tool activity, and approve a brief for Creator Hub.',
    focusLabel: 'Document research & approvals',
    surfaceVariant: 'alternate', // #EAE2D8 Beige card
    icon: Bot,
    iconContainerClass: 'bg-[#B96C57]/15 border border-[#B96C57]/30',
    iconColorClass: 'text-[#B96C57]',
    categoryColorClass: 'text-[#B96C57]',
  },
  {
    id: 'voice',
    title: 'Voice Hub',
    category: 'Spoken Interface',
    description:
      'Speak or type to an AI assistant and browse your saved conversation history.',
    focusLabel: 'Speech & conversation history',
    surfaceVariant: 'alternate', // #EAE2D8 Beige card
    icon: Mic,
    iconContainerClass: 'bg-[#292725] border border-[#35312D]',
    iconColorClass: 'text-[#E87543]',
    categoryColorClass: 'text-[#777068]',
  },
  {
    id: 'creator',
    title: 'Creator Hub',
    category: 'Content Studio',
    description:
      'Organize topic research, capture content ideas, write scripts and outlines, and manage your publishing plan in one place.',
    focusLabel: 'Ideas, scripts & planning',
    surfaceVariant: 'dark', // #292725 Dark graphite feature card
    icon: PenTool,
    iconContainerClass: 'bg-[#35312D] border border-[#B96C57]/45',
    iconColorClass: 'text-[#B96C57]',
    categoryColorClass: 'text-[#E87543]',
  },
];

const NAV_ITEMS: {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'knowledge', label: 'Knowledge Hub', icon: BookOpen },
  { id: 'automation', label: 'Automation Hub', icon: Workflow },
  { id: 'agent', label: 'Agent Hub', icon: Bot },
  { id: 'voice', label: 'Voice Hub', icon: Mic },
  { id: 'creator', label: 'Creator Hub', icon: PenTool },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const QUICK_SUGGESTIONS = [
  {
    label: 'Search saved notes for key decisions',
    prompt: 'Find the key decisions and action items across my saved project notes.',
    recommendedHub: 'knowledge' as NavSectionId,
    recommendedHubTitle: 'Knowledge Hub',
  },
  {
    label: 'Build a morning briefing workflow',
    prompt: 'Create a daily morning workflow that summarizes my top priorities.',
    recommendedHub: 'automation' as NavSectionId,
    recommendedHubTitle: 'Automation Hub',
  },
  {
    label: 'Outline a script for my next presentation',
    prompt: 'Draft a structured 3-part script and outline for an upcoming presentation.',
    recommendedHub: 'creator' as NavSectionId,
    recommendedHubTitle: 'Creator Hub',
  },
];

const QUICK_ACCESS_SHORTCUTS: {
  label: string;
  subtitle: string;
  targetHub: NavSectionId;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    label: 'Upload Document or Note',
    subtitle: 'Knowledge Hub',
    targetHub: 'knowledge',
    icon: Upload,
  },
  {
    label: 'Create Trigger Routine',
    subtitle: 'Automation Hub',
    targetHub: 'automation',
    icon: Plus,
  },
  {
    label: 'Open Script Editor',
    subtitle: 'Creator Hub',
    targetHub: 'creator',
    icon: FileEdit,
  },
  {
    label: 'Workspace Preferences',
    subtitle: 'Settings',
    targetHub: 'settings',
    icon: Sliders,
  },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [promptInput, setPromptInput] = useState('');
  const [submittedPrompt, setSubmittedPrompt] = useState<{
    text: string;
    hubId?: NavSectionId;
    hubTitle?: string;
  } | null>(null);

  // Shared Settings Prototype State
  const [defaultStartHub, setDefaultStartHub] = useState('Dashboard');
  const [beginnerHintsEnabled, setBeginnerHintsEnabled] = useState(true);
  const [compactCards, setCompactCards] = useState(false);

  // Backend health-check state
  const [backendStatus, setBackendStatus] = useState<
    'loading' | 'connected' | 'unavailable'
  >('loading');

  useEffect(() => {
    checkBackendHealth()
      .then(() => setBackendStatus('connected'))
      .catch(() => setBackendStatus('unavailable'));
  }, []);

  const handleSelectNav = (id: NavSectionId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim()) return;
    setSubmittedPrompt({
      text: promptInput.trim(),
    });
  };

  const handleSendToPromptBar = (promptText: string) => {
    setPromptInput(promptText);
    setSubmittedPrompt({ text: promptText });
    setActiveNav('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentNavLabel =
    NAV_ITEMS.find((item) => item.id === activeNav)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-[#EDE8E0] text-[#302D29] flex flex-col lg:flex-row">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation — Main Sidebar (#191817), Sidebar Text (#F5F2ED), Primary Orange (#E87543) */}
      <aside
        aria-label="Primary Sidebar"
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#191817] text-[#F5F2ED] border-r border-[#292725] flex flex-col transition-transform duration-200 ease-out lg:static lg:translate-x-0 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Identity Header */}
        <div className="h-20 px-6 flex items-center justify-between border-b border-[#292725]">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex items-center gap-3.5 text-left focus-visible:outline-2 focus-visible:outline-[#E87543] rounded-xl cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#E87543] flex items-center justify-center text-[#F5F2ED] shadow-xs shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <span className="block font-display text-base font-bold tracking-tight text-[#F5F2ED] whitespace-nowrap">
                AI Workbench OS
              </span>
              <span className="block text-xs text-[#9E968C]">
                Command Workspace
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-2 text-[#9E968C] hover:text-[#F5F2ED] rounded-lg"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto"
          aria-label="Workspace navigation"
        >
          <div className="px-3 pb-2">
            <span className="text-xs font-medium text-[#777068]">
              Workspace Hubs
            </span>
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#E87543] text-[#F5F2ED] shadow-xs'
                    : 'text-[#A69F95] hover:text-[#F5F2ED] hover:bg-[#292725]'
                }`}
              >
                <span className="flex items-center gap-3.5">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#F5F2ED]' : 'text-[#777068]'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span
                    className="text-xs text-[#F5F2ED] font-mono"
                    aria-hidden="true"
                  >
                    →
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Panel */}
        <div className="p-4 border-t border-[#292725]">
          <div className="p-4 rounded-xl bg-[#292725] border border-[#35312D] space-y-1">
            <p className="text-xs font-semibold text-[#F5F2ED]">
              Visual Workspace Prototype
            </p>
            <p className="text-xs text-[#D9C6B2]/80 leading-relaxed">
              Explore the Command Centre and all five Hubs to preview your unified AI workspace.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area — Warm Workspace Background (#EDE8E0) */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#EDE8E0]">
        {/* Top Bar Contract (3 zones: Breadcrumb left, single-line context, 1 primary action right) */}
        <header className="h-16 px-4 sm:px-8 lg:px-10 border-b border-[#D7CEC3] bg-[#E5DED4]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-8">
          {/* Zone 1: Mobile Menu Trigger + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#302D29] hover:bg-[#D9C6B2]/50 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 text-sm truncate">
              <span className="text-[#777068] hidden sm:inline whitespace-nowrap">
                AI Workbench OS
              </span>
              <span
                className="text-[#B96C57] hidden sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <span className="font-semibold text-[#302D29] truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {activeNav !== 'dashboard' ? (
              <button
                type="button"
                onClick={() => handleSelectNav('dashboard')}
                className="px-4 py-2 text-xs font-semibold text-[#302D29] bg-[#F8F5F0] hover:bg-[#D9C6B2]/60 border border-[#D7CEC3] rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#E87543]" />
                <span>Back to Dashboard</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const inputEl = document.getElementById(
                    'workbench-prompt-input'
                  );
                  inputEl?.focus();
                }}
                className="px-4 py-2 text-xs font-semibold text-[#F5F2ED] bg-[#292725] hover:bg-[#35312D] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
              >
                Focus Command Panel
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-8 lg:px-10 py-8 sm:py-10 max-w-6xl w-full mx-auto">
          {activeNav === 'dashboard' && (
            <div className="space-y-10">
              {/* Welcome Heading & Subtitle */}
              <section className="space-y-2 max-w-3xl">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#302D29] text-balance">
                  Welcome back.
                </h1>
                <p className="text-base sm:text-lg text-[#777068] leading-relaxed">
                  Your workspace is ready. What would you like to work on today?
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <span
                    className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                      backendStatus === 'connected'
                        ? 'bg-[#E87543]'
                        : backendStatus === 'unavailable'
                        ? 'bg-[#B96C57]'
                        : 'bg-[#777068] animate-pulse'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`text-xs font-medium ${
                      backendStatus === 'connected'
                        ? 'text-[#E87543]'
                        : backendStatus === 'unavailable'
                        ? 'text-[#B96C57]'
                        : 'text-[#777068]'
                    }`}
                  >
                    {backendStatus === 'connected'
                      ? 'Backend connected'
                      : backendStatus === 'unavailable'
                      ? 'Backend unavailable'
                      : 'Checking backend\u2026'}
                  </span>
                </div>
              </section>

              {/* A. COMMAND CENTRE — Large Dark Graphite Command Panel (#292725) */}
              <section
                aria-label="Command Centre"
                className="p-6 sm:p-8 rounded-2xl bg-[#292725] text-[#F5F2ED] border border-[#3A3632] shadow-lg space-y-6"
              >
                <form onSubmit={handlePromptSubmit} className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label
                      htmlFor="workbench-prompt-input"
                      className="flex items-center gap-2.5 font-display text-lg sm:text-xl font-bold text-[#F5F2ED]"
                    >
                      <Terminal className="w-5 h-5 text-[#E87543] shrink-0" />
                      <span>What would you like to accomplish?</span>
                    </label>
                    <span className="text-xs text-[#D9C6B2]/80">
                      Command Centre · Routes across all 5 Hubs
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <input
                      id="workbench-prompt-input"
                      type="text"
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      placeholder="What would you like your AI Workbench to help with?"
                      className="flex-1 h-14 px-5 rounded-xl bg-[#35312D] border border-[#4D4741] text-[#F5F2ED] placeholder:text-[#A8A096] text-base focus:outline-none focus:border-[#E87543] transition-colors"
                    />
                    <button
                      type="submit"
                      className="h-14 px-7 rounded-xl bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] text-sm font-semibold transition-colors flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
                    >
                      <span>Send</span>
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>

                {/* Example Commands displayed as warm beige interactive controls */}
                {beginnerHintsEnabled && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <span className="text-xs text-[#D9C6B2]/85 mr-1">
                      Example commands:
                    </span>
                    {QUICK_SUGGESTIONS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setPromptInput(item.prompt);
                          setSubmittedPrompt({
                            text: item.prompt,
                            hubId: item.recommendedHub,
                            hubTitle: item.recommendedHubTitle,
                          });
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#D9C6B2] hover:bg-[#E87543] text-[#302D29] hover:text-[#F5F2ED] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Prototype Prompt Response Preview */}
                {submittedPrompt && (
                  <div className="p-4 rounded-xl bg-[#35312D] border border-[#E87543]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#E87543]">
                        Command Preview (Prototype Mode)
                      </p>
                      <p className="text-sm font-medium text-[#F5F2ED]">
                        “{submittedPrompt.text}”
                      </p>
                      <p className="text-xs text-[#D9C6B2]/80">
                        AI services are not connected yet. Open the matching workspace hub below to explore its interface.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {submittedPrompt.hubId && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSelectNav(submittedPrompt.hubId!)
                          }
                          className="px-3.5 py-2 rounded-lg bg-[#E87543] hover:bg-[#d66535] text-xs font-semibold text-[#F5F2ED] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Open {submittedPrompt.hubTitle}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSubmittedPrompt(null)}
                        className="text-xs text-[#D9C6B2] hover:text-[#F5F2ED] whitespace-nowrap cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* B. WORKSPACE HUBS — Balanced mix of Standard (#F8F5F0), Beige (#EAE2D8), and Dark Graphite (#292725) cards */}
              <section
                aria-labelledby="workspace-hubs-heading"
                className="space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#D7CEC3] pb-4">
                  <div>
                    <h2
                      id="workspace-hubs-heading"
                      className="font-display text-xl sm:text-2xl font-bold text-[#302D29] tracking-tight"
                    >
                      Workspace Hubs
                    </h2>
                    <p className="text-sm text-[#777068] mt-0.5">
                      Explore your five specialized environments for knowledge, workflows, agents, voice, and content creation.
                    </p>
                  </div>
                  <span className="text-xs text-[#777068] font-mono tabular-nums">
                    5 Specialized Hubs
                  </span>
                </div>

                <div
                  className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 ${
                    compactCards ? 'gap-5' : 'gap-6'
                  }`}
                >
                  {HUB_CARDS.map((hub) => {
                    const Icon = hub.icon;
                    const isDark = hub.surfaceVariant === 'dark';
                    const isAlternate = hub.surfaceVariant === 'alternate';

                    const cardSurfaceClasses = isDark
                      ? 'bg-[#292725] text-[#F5F2ED] border-[#3A3632] hover:border-[#E87543]'
                      : isAlternate
                      ? 'bg-[#EAE2D8] text-[#302D29] border-[#D7CEC3] hover:border-[#B96C57]'
                      : 'bg-[#F8F5F0] text-[#302D29] border-[#D7CEC3] hover:border-[#E87543]';

                    const titleColorClass = isDark
                      ? 'text-[#F5F2ED]'
                      : 'text-[#302D29]';

                    const bodyColorClass = isDark
                      ? 'text-[#D9C6B2]/85'
                      : 'text-[#777068]';

                    const footerBorderClass = isDark
                      ? 'border-[#35312D]'
                      : 'border-[#D7CEC3]';

                    const buttonClasses = isDark
                      ? 'bg-[#E87543] hover:bg-[#d66535] text-[#F5F2ED] border-transparent'
                      : isAlternate
                      ? 'bg-[#292725] hover:bg-[#E87543] text-[#F5F2ED] border-transparent'
                      : 'bg-[#EAE2D8] hover:bg-[#E87543] text-[#302D29] hover:text-[#F5F2ED] border-[#D7CEC3] hover:border-[#E87543]';

                    return (
                      <article
                        key={hub.id}
                        className={`rounded-2xl border shadow-sm hover:shadow-md transition-all flex flex-col justify-between h-full ${cardSurfaceClasses} ${
                          compactCards ? 'p-6' : 'p-7'
                        }`}
                      >
                        <div className="space-y-5">
                          {/* Icon + Category Label */}
                          <div className="flex items-center justify-between gap-3">
                            <div
                              className={`w-12 h-12 rounded-xl ${hub.iconContainerClass} flex items-center justify-center shrink-0`}
                            >
                              <Icon
                                className={`w-6 h-6 ${hub.iconColorClass}`}
                              />
                            </div>
                            <span
                              className={`text-xs font-semibold ${hub.categoryColorClass}`}
                            >
                              {hub.category}
                            </span>
                          </div>

                          {/* Card Title & Description */}
                          <div className="space-y-2.5">
                            <h3
                              className={`font-display text-xl font-bold tracking-tight ${titleColorClass}`}
                            >
                              {hub.title}
                            </h3>
                            <p
                              className={`text-sm leading-relaxed ${bodyColorClass}`}
                            >
                              {hub.description}
                            </p>
                          </div>
                        </div>

                        {/* Card Footer with Explore Button */}
                        <div
                          className={`pt-6 mt-7 border-t ${footerBorderClass} flex items-center justify-between gap-4`}
                        >
                          <span className={`text-xs truncate ${bodyColorClass}`}>
                            {hub.focusLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSelectNav(hub.id)}
                            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${buttonClasses}`}
                          >
                            <span>Explore</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              {/* C. QUICK ACCESS — Compact Workspace Shortcuts Section */}
              <section
                aria-labelledby="quick-access-heading"
                className="p-6 rounded-2xl bg-[#E5DED4] border border-[#D7CEC3] space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2
                      id="quick-access-heading"
                      className="font-display text-base font-bold text-[#302D29]"
                    >
                      Quick Access Shortcuts
                    </h2>
                    <p className="text-xs text-[#777068]">
                      Jump directly to specific workspace tools across your hubs.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {QUICK_ACCESS_SHORTCUTS.map((shortcut, index) => {
                    const ShortcutIcon = shortcut.icon;
                    return (
                      <button
                        key={shortcut.label}
                        type="button"
                        onClick={() => handleSelectNav(shortcut.targetHub)}
                        className={`p-4 rounded-xl border border-[#D7CEC3] hover:border-[#E87543] text-left transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                          index % 2 === 0 ? 'bg-[#F8F5F0]' : 'bg-[#EAE2D8]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-[#292725] text-[#E87543] flex items-center justify-center shrink-0">
                            <ShortcutIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#302D29] truncate">
                              {shortcut.label}
                            </p>
                            <p className="text-xs text-[#777068] truncate">
                              {shortcut.subtitle}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#B96C57] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* Distinct Hub Preview Pages */}
          {activeNav === 'knowledge' && (
            <KnowledgeHubView />
          )}
          {activeNav === 'automation' && (
            <AutomationHubView />
          )}
          {activeNav === 'agent' && (
            <AgentHubView />
          )}
          {activeNav === 'voice' && (
            <VoiceHubView />
          )}
          {activeNav === 'creator' && (
            <CreatorHubView onSendToPromptBar={handleSendToPromptBar} />
          )}

          {/* Settings View */}
          {activeNav === 'settings' && (
            <SettingsView
              defaultStartHub={defaultStartHub}
              setDefaultStartHub={setDefaultStartHub}
              beginnerHintsEnabled={beginnerHintsEnabled}
              setBeginnerHintsEnabled={setBeginnerHintsEnabled}
              compactCards={compactCards}
              setCompactCards={setCompactCards}
            />
          )}
        </main>
      </div>
    </div>
  );
}
