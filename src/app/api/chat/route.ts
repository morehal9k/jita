import { NextRequest, NextResponse } from 'next/server';
import {
  askLocalGemini,
  checkGeminiCliAvailability,
} from '@/lib/gemini/client';

export async function GET() {
  const status = await checkGeminiCliAvailability();
  return NextResponse.json(status);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prompt, sessionId, contextSummary } = body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return NextResponse.json(
        { error: 'A valid prompt string is required' },
        { status: 400 }
      );
    }

    const result = await askLocalGemini({
      prompt: prompt.trim(),
      sessionId: typeof sessionId === 'string' ? sessionId : undefined,
      contextSummary: typeof contextSummary === 'string' ? contextSummary : undefined,
    });

    if (result.error && !result.response) {
      return NextResponse.json(
        { error: result.error, sessionId: result.sessionId },
        { status: 502 }
      );
    }

    return NextResponse.json({
      response: result.response,
      sessionId: result.sessionId,
      stats: result.stats,
      error: result.error,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Internal server error while processing chat' },
      { status: 500 }
    );
  }
}
