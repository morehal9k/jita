'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Send,
  X,
  RotateCcw,
  Bot,
  User,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Paperclip,
  Zap,
  Activity,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { GeminiModelStats, formatTokenCount } from '@/lib/gemini/types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  stats?: GeminiModelStats;
}

interface GeminiChatProps {
  isOpen: boolean;
  onClose: () => void;
  contextSummary?: string;
}

export function GeminiChat({ isOpen, onClose, contextSummary }: GeminiChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string>('');
  const [cliAvailable, setCliAvailable] = useState<boolean | null>(null);
  const [cliVersion, setCliVersion] = useState<string>('');
  const [includeContext, setIncludeContext] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [latestStats, setLatestStats] = useState<GeminiModelStats | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Check availability on mount
  useEffect(() => {
    fetch('/api/chat')
      .then((res) => res.json())
      .then((data) => {
        setCliAvailable(Boolean(data.available));
        if (data.version) setCliVersion(data.version);
      })
      .catch(() => {
        setCliAvailable(false);
      });
  }, []);

  // Auto-scroll on new message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text,
          sessionId: sessionId || undefined,
          contextSummary: includeContext ? contextSummary : undefined,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || `Error ${res.status}: Failed to get response`);
      }

      if (json.sessionId) {
        setSessionId(json.sessionId);
      }

      if (json.stats) {
        setLatestStats(json.stats);
      }

      const assistantMsg: ChatMessage = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        content: json.response || 'No response returned.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        stats: json.stats,
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setError(err.message || 'Failed to connect with local Gemini CLI');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClear = () => {
    setMessages([]);
    setSessionId('');
    setLatestStats(null);
    setError(null);
  };

  const quickPrompts = [
    'What needs my immediate attention today?',
    'Summarize my active Jira tasks and open PRs',
    'Which local repos have uncommitted or unpushed changes?',
    'Draft a quick standup update from my dashboard',
  ];

  if (!isOpen) return null;

  return (
    <aside
      className="w-full md:w-96 h-[calc(100vh-61px)] sticky top-[61px] shrink-0 border-l border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col z-20 shadow-xl md:shadow-none transition-all duration-200"
      aria-label="Local Gemini Chat Window"
    >
      {/* Header */}
      <div className="p-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/50 dark:bg-neutral-900/50">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                Local Gemini
              </h2>
              <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.2 rounded-full border border-emerald-200/50 dark:border-emerald-900/50">
                <CheckCircle2 className="w-2.5 h-2.5" />
                {cliVersion ? `v${cliVersion}` : 'CLI'}
              </span>
            </div>
            <p className="text-[10px] text-neutral-400">Auth passthrough via local ambient login</p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              title="Reset conversation session"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            title="Collapse chat window"
            aria-label="Collapse chat window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Context Badge Toggle */}
      {contextSummary && (
        <div className="px-3.5 py-1.5 bg-neutral-100/70 dark:bg-neutral-800/40 border-b border-neutral-200/60 dark:border-neutral-800/60 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
            <Paperclip className="w-3 h-3 text-neutral-400" />
            Dashboard context
          </span>
          <button
            type="button"
            onClick={() => setIncludeContext(!includeContext)}
            className={`text-[10px] px-2 py-0.5 rounded-full font-medium transition-colors ${
              includeContext
                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
            }`}
          >
            {includeContext ? 'Included' : 'Off'}
          </button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {cliAvailable === false && (
          <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-4 h-4" />
              Gemini CLI not detected on PATH
            </div>
            <p className="text-[11px]">
              Run <code className="font-mono bg-amber-100 dark:bg-amber-900/60 px-1 py-0.5 rounded">npm i -g @google/gemini-cli</code> and execute <code className="font-mono bg-amber-100 dark:bg-amber-900/60 px-1 py-0.5 rounded">gemini</code> once in your terminal to authenticate.
            </p>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-4 my-auto">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-500/10 to-indigo-500/10 dark:from-blue-500/20 dark:to-indigo-500/20 border border-blue-200 dark:border-blue-900/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-semibold text-xs text-neutral-900 dark:text-neutral-100">
                Ask your Local Gemini
              </h3>
              <p className="text-[11px] text-neutral-500 max-w-xs mt-1">
                Connected to your local Gemini CLI. Ask about your assigned tickets, pending reviews, or local git repositories.
              </p>
            </div>

            <div className="w-full space-y-1.5 pt-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block text-left">
                Suggested Prompts
              </span>
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  className="w-full text-left p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 text-[11px] text-neutral-700 dark:text-neutral-300 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'assistant' && (
                <div className="w-6 h-6 rounded-md bg-blue-600 flex items-center justify-center text-white shrink-0 mt-0.5">
                  <Bot className="w-3.5 h-3.5" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white rounded-br-xs'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-bl-xs border border-neutral-200/50 dark:border-neutral-700/50 whitespace-pre-wrap'
                }`}
              >
                {/* Pi Harness-style Expandable Agent Activity */}
                {m.stats && (
                  <details className="mb-2 text-[11px] rounded-xl bg-neutral-200/60 dark:bg-neutral-900/60 p-2.5 border border-neutral-300/40 dark:border-neutral-700/40 group">
                    <summary className="cursor-pointer font-medium text-neutral-700 dark:text-neutral-300 flex items-center justify-between list-none">
                      <span className="flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-amber-500" />
                        <span>
                          Agent Activity: {formatTokenCount(m.stats.thoughtTokens)} thoughts • {m.stats.totalTools} tools
                        </span>
                      </span>
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold group-open:hidden">
                        Expand
                      </span>
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold hidden group-open:inline">
                        Collapse
                      </span>
                    </summary>

                    <div className="mt-2 pt-2 border-t border-neutral-300/40 dark:border-neutral-700/40 space-y-1.5 text-[10px]">
                      <div className="flex items-center justify-between text-neutral-500">
                        <span>Reasoning Tokens:</span>
                        <span className="font-mono text-neutral-800 dark:text-neutral-200 font-semibold">
                          {m.stats.thoughtTokens.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-neutral-500">
                        <span>Model Latency:</span>
                        <span className="font-mono text-neutral-800 dark:text-neutral-200 font-semibold">
                          {(m.stats.totalLatencyMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-neutral-500">
                        <span>User Feedback Loop:</span>
                        <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-medium">
                          Auto-approved (YOLO)
                        </span>
                      </div>

                      {Object.keys(m.stats.toolsBreakdown).length > 0 && (
                        <div className="pt-1">
                          <span className="text-neutral-400 font-semibold block mb-1">
                            Tools Executed:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(m.stats.toolsBreakdown).map(([tName, tInfo]) => (
                              <span
                                key={tName}
                                className="px-1.5 py-0.5 rounded bg-neutral-300/60 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 font-mono text-[9px]"
                              >
                                {tName} ({tInfo.count})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </details>
                )}

                {m.content}

                <div
                  className={`text-[9px] mt-1 text-right ${
                    m.role === 'user' ? 'text-blue-200' : 'text-neutral-400'
                  }`}
                >
                  {m.timestamp}
                </div>
              </div>

              {m.role === 'user' && (
                <div className="w-6 h-6 rounded-md bg-neutral-800 text-neutral-200 dark:bg-neutral-700 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 p-3 bg-neutral-100 dark:bg-neutral-800/60 rounded-xl text-xs text-neutral-500 w-fit">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            Thinking with local Gemini...
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quota & Token Counter Bar (Bottom Right Status Style) */}
      {latestStats && (
        <div className="px-3.5 py-1.5 bg-neutral-100/90 dark:bg-neutral-900/90 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-[10px] text-neutral-500 font-mono">
          <span className="flex items-center gap-1 text-neutral-600 dark:text-neutral-400">
            <Activity className="w-3 h-3 text-blue-500" />
            {latestStats.modelName}
          </span>
          <span
            className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300"
            title={`Prompt: ${latestStats.promptTokens.toLocaleString()} • Candidates: ${latestStats.candidateTokens.toLocaleString()} • Cached: ${latestStats.cachedTokens.toLocaleString()}`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Quota: {formatTokenCount(latestStats.totalTokens)} tok • {latestStats.totalRequests} req
          </span>
        </div>
      )}

      {/* Input Box */}
      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="relative flex items-center"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Gemini about your tasks or code..."
            disabled={loading}
            className="w-full resize-none text-xs pl-3 pr-10 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder:text-neutral-400 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="absolute right-2 p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors"
            title="Send prompt (Enter)"
            aria-label="Send prompt"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
        <div className="flex items-center justify-between mt-1 px-1 text-[10px] text-neutral-400">
          <span>Press Enter to send, Shift+Enter for new line</span>
        </div>
      </div>
    </aside>
  );
}
