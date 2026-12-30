export interface GeminiMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface GeminiModelStats {
  modelName: string;
  totalTokens: number;
  promptTokens: number;
  candidateTokens: number;
  cachedTokens: number;
  thoughtTokens: number;
  totalRequests: number;
  totalLatencyMs: number;
  totalTools: number;
  toolsBreakdown: Record<string, { count: number; success: number; fail: number }>;
}

export interface GeminiChatOptions {
  prompt: string;
  sessionId?: string;
  contextSummary?: string;
  timeoutMs?: number;
}

export interface GeminiChatResponse {
  sessionId: string;
  response: string;
  stats?: GeminiModelStats;
  error?: string;
}

export function formatTokenCount(num: number): string {
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1)}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1)}k`;
  }
  return String(num);
}
