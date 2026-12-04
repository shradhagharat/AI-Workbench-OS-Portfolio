async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error('Could not reach the backend. Check that FastAPI is running and try again.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = response.status >= 500 && !body
      ? 'The backend is unavailable. Check that FastAPI is running and try again.'
      : `Backend request failed (${response.status}). Please try again.`;
    throw new Error(typeof body?.detail === 'string' ? body.detail : message);
  }

  if (response.status === 204) return undefined as T;
  try {
    return await response.json() as T;
  } catch {
    throw new Error('The backend returned an unexpected response. Check the API configuration.');
  }
}

export interface HealthResponse {
  status: string;
  service: string;
}

export interface StoredDocument {
  id: string;
  filename: string;
  file_type: string;
  size_bytes: number;
  created_at: string;
}

export function checkBackendHealth() {
  return request<HealthResponse>('/health');
}

export function listDocuments() {
  return request<StoredDocument[]>('/documents');
}

export function uploadDocument(file: File) {
  const body = new FormData();
  body.set('file', file);
  return request<StoredDocument>('/documents', { method: 'POST', body });
}

export function deleteDocument(id: string) {
  return request<void>(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface ProviderPreferences {
  provider: 'gemini';
  model: string;
}

export interface ProviderStatus extends ProviderPreferences {
  key_configured: boolean;
}

export function getProviderSettings() {
  return request<ProviderStatus>('/settings/provider');
}

export function saveProviderSettings(preferences: ProviderPreferences) {
  return request<ProviderStatus>('/settings/provider', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preferences),
  });
}


export interface KnowledgeCitation {
  document_id: string;
  filename: string;
  page_number: number | null;
  section: number;
  quote: string;
}

export interface KnowledgeAnswer {
  id: string;
  question: string;
  answer: string;
  sufficient: boolean;
  citations: KnowledgeCitation[];
  created_at: string;
}

function jsonRequest<T>(path: string, method: 'POST' | 'PUT', body: unknown) {
  return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export function askKnowledge(question: string) {
  return jsonRequest<KnowledgeAnswer>('/knowledge/questions', 'POST', { question });
}

export function listKnowledgeAnswers() {
  return request<KnowledgeAnswer[]>('/knowledge/questions');
}


export const contentTypes = [
  'YouTube video script', 'Social media caption', 'Educational lesson plan', 'Blog article', 'Custom content',
] as const;
export type ContentType = typeof contentTypes[number];

export interface DraftRequest {
  topic: string;
  content_type: ContentType;
  instructions: string;
}

export interface DraftSummary extends DraftRequest {
  id: string;
  created_at: string;
  updated_at: string;
}

export interface CreatorDraft extends DraftSummary {
  content: string;
}

export function generateDraft(input: DraftRequest) {
  return jsonRequest<CreatorDraft>('/creator/drafts', 'POST', input);
}

export function listDrafts() {
  return request<DraftSummary[]>('/creator/drafts');
}

export function getDraft(id: string) {
  return request<CreatorDraft>(`/creator/drafts/${encodeURIComponent(id)}`);
}

export function saveDraft(id: string, content: string) {
  return jsonRequest<CreatorDraft>(`/creator/drafts/${encodeURIComponent(id)}`, 'PUT', { content });
}


export interface AutomationRun {
  id: string;
  document_id: string;
  filename: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  result: { summary: string; key_points: string[]; action_items: string[] } | null;
  partial_context: boolean;
  error: string | null;
}

export function listAutomationRuns() {
  return request<AutomationRun[]>('/automation/runs');
}

export function startAutomationRun(documentId: string, requestId: string) {
  return jsonRequest<AutomationRun>('/automation/runs', 'POST', {
    document_id: documentId, request_id: requestId,
  });
}

export function testProviderConnection(preferences: ProviderPreferences) {
  return request<{ connected: boolean }>('/settings/provider/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preferences),
  });
}

export interface AgentApproval {
  id: string;
  title: string;
  content: string;
  status: 'pending' | 'approved' | 'rejected';
  draft_id: string | null;
}

export interface AgentRunSummary {
  id: string;
  task: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  created_at: string;
  approval_status: AgentApproval['status'] | null;
}

export interface AgentRun extends Omit<AgentRunSummary, 'approval_status'> {
  activity: { tool: string; status: string; result: string; created_at: string }[];
  answer: string | null;
  citations: KnowledgeCitation[];
  approval: AgentApproval | null;
  error: string | null;
  finished_at: string | null;
}

export function listAgentRuns() {
  return request<AgentRunSummary[]>('/agent/runs');
}

export function getAgentRun(id: string) {
  return request<AgentRun>(`/agent/runs/${encodeURIComponent(id)}`);
}

export function startAgentRun(task: string) {
  return jsonRequest<AgentRun>('/agent/runs', 'POST', { task });
}

export function decideAgentApproval(id: string, decision: 'approve' | 'reject') {
  return jsonRequest<AgentApproval>(`/agent/approvals/${encodeURIComponent(id)}/decision`, 'POST', { decision });
}

export interface VoiceTurn {
  id: string;
  transcript: string;
  reply: string;
  created_at: string;
}

export function listVoiceTurns() {
  return request<VoiceTurn[]>('/voice/turns');
}

export function sendVoiceTurn(transcript: string) {
  return jsonRequest<VoiceTurn>('/voice/turns', 'POST', { transcript });
}

export function clearVoiceHistory() {
  return request<void>('/voice/turns', { method: 'DELETE' });
}
