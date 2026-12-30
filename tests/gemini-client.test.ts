import { describe, it, expect } from 'vitest';
import {
  getSanitizedEnv,
  buildPromptWithContext,
  checkGeminiCliAvailability,
  formatTokenCount,
  extractGeminiStats,
} from '../src/lib/gemini/client';

describe('Gemini Client', () => {
  describe('formatTokenCount', () => {
    it('formats numbers into k and M suffixes', () => {
      expect(formatTokenCount(500)).toBe('500');
      expect(formatTokenCount(7424)).toBe('7.4k');
      expect(formatTokenCount(354828)).toBe('354.8k');
      expect(formatTokenCount(1401397)).toBe('1.4M');
    });
  });

  describe('extractGeminiStats', () => {
    it('extracts token, latency, and tool breakdown stats from raw json payload', () => {
      const raw = {
        models: {
          'gemini-3.8-flash': {
            api: {
              totalRequests: 13,
              totalErrors: 0,
              totalLatencyMs: 45289,
            },
            tokens: {
              input: 39429,
              prompt: 351374,
              candidates: 1298,
              total: 354828,
              cached: 311945,
              thoughts: 2156,
            },
          },
        },
        tools: {
          totalCalls: 3,
          byName: {
            read_file: { count: 2, success: 2, fail: 0 },
            glob: { count: 1, success: 1, fail: 0 },
          },
        },
      };

      const stats = extractGeminiStats(raw);
      expect(stats).toBeDefined();
      expect(stats?.modelName).toBe('gemini-3.8-flash');
      expect(stats?.totalTokens).toBe(354828);
      expect(stats?.promptTokens).toBe(351374);
      expect(stats?.candidateTokens).toBe(1298);
      expect(stats?.thoughtTokens).toBe(2156);
      expect(stats?.cachedTokens).toBe(311945);
      expect(stats?.totalRequests).toBe(13);
      expect(stats?.totalLatencyMs).toBe(45289);
      expect(stats?.totalTools).toBe(3);
      expect(stats?.toolsBreakdown).toEqual({
        read_file: { count: 2, success: 2, fail: 0 },
        glob: { count: 1, success: 1, fail: 0 },
      });
    });

    it('returns undefined for invalid or missing stats', () => {
      expect(extractGeminiStats(null)).toBeUndefined();
      expect(extractGeminiStats(undefined)).toBeUndefined();
    });
  });
  describe('getSanitizedEnv', () => {
    it('strips GEMINI_CLI prefixed environment variables', () => {
      const input = {
        PATH: '/usr/bin',
        HOME: '/Users/test',
        GEMINI_CLI: '1',
        GEMINI_CLI_IN_SHELL: 'true',
        GEMINI_CLI_NO_RELAUNCH: '1',
        CUSTOM_VAR: 'hello',
      };

      const sanitized = getSanitizedEnv(input);
      expect(sanitized).toEqual({
        PATH: '/usr/bin',
        HOME: '/Users/test',
        CUSTOM_VAR: 'hello',
      });
      expect(sanitized.GEMINI_CLI).toBeUndefined();
      expect(sanitized.GEMINI_CLI_IN_SHELL).toBeUndefined();
      expect(sanitized.GEMINI_CLI_NO_RELAUNCH).toBeUndefined();
    });
  });

  describe('buildPromptWithContext', () => {
    it('returns raw prompt when no context is provided', () => {
      expect(buildPromptWithContext('Hello')).toBe('Hello');
      expect(buildPromptWithContext('Hello', '')).toBe('Hello');
      expect(buildPromptWithContext('Hello', '   ')).toBe('Hello');
    });

    it('prepends dashboard context when provided', () => {
      const context = '- Jira: 2 in progress\n- GitHub: 1 review request';
      const prompt = 'What should I do first?';
      const result = buildPromptWithContext(prompt, context);

      expect(result).toContain("You are Jita's embedded AI assistant");
      expect(result).toContain(context);
      expect(result).toContain('User question:\nWhat should I do first?');
    });
  });

  describe('checkGeminiCliAvailability', () => {
    it('detects gemini CLI availability on path or handles absence gracefully', async () => {
      const res = await checkGeminiCliAvailability();
      expect(typeof res.available).toBe('boolean');
      if (res.available) {
        expect(res.version).toBeDefined();
      }
    });
  });
});
