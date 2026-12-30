import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import {
  GeminiMessage,
  GeminiModelStats,
  GeminiChatOptions,
  GeminiChatResponse,
  formatTokenCount,
} from './types';

export * from './types';

const execFileAsync = promisify(execFile);

export function extractGeminiStats(rawStats: any): GeminiModelStats | undefined {
  if (!rawStats || typeof rawStats !== 'object') return undefined;

  const modelKeys = Object.keys(rawStats.models || {});
  const modelName = modelKeys[0] || 'gemini-3.8-flash';
  const modelData = rawStats.models?.[modelName] || {};
  const tokens = modelData.tokens || {};
  const api = modelData.api || {};
  const tools = rawStats.tools || {};

  const toolsBreakdown: Record<string, { count: number; success: number; fail: number }> = {};
  if (tools.byName && typeof tools.byName === 'object') {
    for (const [tName, tInfo] of Object.entries(tools.byName) as [string, any][]) {
      toolsBreakdown[tName] = {
        count: tInfo.count || 0,
        success: tInfo.success || 0,
        fail: tInfo.fail || 0,
      };
    }
  }

  return {
    modelName,
    totalTokens: tokens.total || 0,
    promptTokens: tokens.prompt || 0,
    candidateTokens: tokens.candidates || 0,
    cachedTokens: tokens.cached || 0,
    thoughtTokens: tokens.thoughts || 0,
    totalRequests: api.totalRequests || 1,
    totalLatencyMs: api.totalLatencyMs || 0,
    totalTools: tools.totalCalls || 0,
    toolsBreakdown,
  };
}

/**
 * Sanitizes the environment variables when launching the local Gemini CLI child process.
 * Strips GEMINI_CLI* flags to avoid nested session detection warnings.
 */
export function getSanitizedEnv(baseEnv: Record<string, string | undefined> = process.env): NodeJS.ProcessEnv {
  const blockedPrefixes = ['GEMINI_CLI'];
  const out: Record<string, string> = {};

  for (const [key, value] of Object.entries(baseEnv)) {
    if (blockedPrefixes.some((prefix) => key.startsWith(prefix))) {
      continue;
    }
    if (value !== undefined) {
      out[key] = value;
    }
  }

  return out as NodeJS.ProcessEnv;
}

/**
 * Verifies if local Gemini CLI is available on PATH.
 */
export async function checkGeminiCliAvailability(): Promise<{ available: boolean; version?: string }> {
  try {
    const env = getSanitizedEnv();
    const { stdout } = await execFileAsync('gemini', ['--version'], { env, timeout: 5000 });
    return { available: true, version: stdout.trim() };
  } catch {
    return { available: false };
  }
}

/**
 * Builds the full prompt including dashboard context if provided.
 */
export function buildPromptWithContext(prompt: string, contextSummary?: string): string {
  if (!contextSummary || !contextSummary.trim()) {
    return prompt;
  }

  return `You are Jita's embedded AI assistant in the developer dashboard.
Here is the developer's current dashboard context:
${contextSummary.trim()}

User question:
${prompt}`;
}

/**
 * Sends a prompt to the local Gemini CLI using non-interactive mode.
 * Uses auth passthrough from the user's ambient local Gemini CLI session.
 */
export async function askLocalGemini(options: GeminiChatOptions): Promise<GeminiChatResponse> {
  const { prompt, sessionId, contextSummary, timeoutMs = 60000 } = options;
  const fullPrompt = buildPromptWithContext(prompt, contextSummary);
  const env = getSanitizedEnv();

  const args: string[] = [
    '-p',
    fullPrompt,
    '--output-format',
    'json',
    '--approval-mode',
    'yolo',
    '--model',
    'auto',
  ];

  if (sessionId) {
    args.push('--resume', sessionId);
  }

  return new Promise<GeminiChatResponse>((resolve) => {
    let stdoutData = '';
    let stderrData = '';

    const child = spawn('gemini', args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {}
      resolve({
        sessionId: sessionId || '',
        response: '',
        error: `Gemini request timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdoutData += chunk.toString();
    });

    child.stderr?.on('data', (chunk) => {
      stderrData += chunk.toString();
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        sessionId: sessionId || '',
        response: '',
        error: `Failed to spawn Gemini CLI: ${err.message}. Make sure 'gemini' is installed and logged in.`,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);

      // Parse JSON from stdout if available
      // gemini CLI may output some banner lines before the JSON object
      const jsonStart = stdoutData.indexOf('{');
      if (jsonStart !== -1) {
        try {
          const rawJson = stdoutData.slice(jsonStart);
          const parsed = JSON.parse(rawJson);
          const stats = extractGeminiStats(parsed.stats);
          return resolve({
            sessionId: parsed.session_id || sessionId || '',
            response: parsed.response || '',
            stats,
          });
        } catch {
          // If JSON parse fails, fall through
        }
      }

      if (code === 0 && stdoutData.trim()) {
        return resolve({
          sessionId: sessionId || '',
          response: stdoutData.trim(),
        });
      }

      resolve({
        sessionId: sessionId || '',
        response: '',
        error: stderrData.trim() || `Gemini exited with code ${code}`,
      });
    });
  });
}
