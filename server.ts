import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const GROUNDING_MODEL = 'gemini-4-hydrogen';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface BriefingSource {
  title: string;
  uri: string;
  domain: string;
}

interface BriefingPayload {
  summary: string;
  sources: BriefingSource[];
  searchQueries: string[];
  targetLabel: string;
  topic: string;
  model: string;
  fetchedAt: string;
  cached?: boolean;
}

interface CacheEntry {
  expiresAt: number;
  payload: BriefingPayload;
}

const briefingCache = new Map<string, CacheEntry>();

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function extractSafeDomain(uri: string): string {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function extractGroundingSources(
  chunks: Array<{ web?: { uri?: string; title?: string } }> | undefined
): BriefingSource[] {
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: BriefingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri) continue;
    const domain = extractSafeDomain(uri);
    if (!domain || seen.has(uri)) continue;
    seen.add(uri);
    const title = sanitizeText(chunk?.web?.title, 140) || domain;
    sources.push({ title, uri, domain });
  }

  return sources.slice(0, 8);
}

function buildAstronomyPrompt(params: {
  systemName: string;
  bodyName: string;
  designation: string;
  spectralOrClass: string;
  topic: string;
  customQuestion: string;
}): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const subject = params.bodyName
    ? `${params.bodyName}${params.designation ? ` (${params.designation})` : ''} in the ${params.systemName} system`
    : `the ${params.systemName} planetary system`;

  const classNote = params.spectralOrClass ? ` Classification: ${params.spectralOrClass}.` : '';

  if (params.topic === 'custom' && params.customQuestion) {
    return (
      `Today's date is ${todayIso}. Answer the user's astronomy question with real-time Google Search grounding regarding ${subject}.${classNote}\n` +
      `Question: ${params.customQuestion}\n\n` +
      `Provide a concise, scientifically accurate briefing (3-5 bullet points plus a 1-sentence bottom-line takeaway) citing current observations, missions, or papers.`
    );
  }

  if (params.topic === 'events') {
    return (
      `Today's date is ${todayIso}. Using live Google Search results, summarize the most notable recent and upcoming real-world astronomical events, observing windows, eclipses, transits, or oppositions connected to ${subject}.${classNote}\n` +
      `Format cleanly with:\n` +
      `- A 2-sentence overview\n` +
      `- 3 to 4 concise bullet points with concrete dates, instruments/observatories, or visibility details.`
    );
  }

  if (params.topic === 'missions') {
    return (
      `Today's date is ${todayIso}. Using live Google Search results, provide an up-to-date mission and telescope observation briefing (e.g., JWST, Hubble, NASA/ESA spacecraft, ground-based observatories) for ${subject}.${classNote}\n` +
      `Format cleanly with:\n` +
      `- A 2-sentence overview of current exploration or observing status\n` +
      `- 3 to 4 concise bullet points highlighting recent findings or upcoming milestones.`
    );
  }

  return (
    `Today's date is ${todayIso}. Using live Google Search results, summarize the latest scientific discoveries, atmospheric/geological research, and real-time astronomy updates for ${subject}.${classNote}\n` +
    `Format cleanly with:\n` +
    `- A 2-sentence executive summary of the latest scientific understanding\n` +
    `- 3 to 4 concise bullet points covering recent discoveries, JWST/spacecraft findings, or open scientific questions.`
  );
}

async function generateGroundedWithRetry(
  ai: GoogleGenAI,
  prompt: string,
  maxAttempts = 2
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent({
        model: GROUNDING_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an astrophysics science communicator embedded in an interactive 3D Celestial Orrery. ' +
            'Use Google Search grounding to deliver crisp, factual, up-to-date scientific briefings for planetary bodies, exoplanet systems, and astronomical events. ' +
            'Keep responses compact (under 220 words), well-structured with short bullet points, and grounded strictly in verifiable scientific findings. ' +
            'Never invent dates, mission statuses, or spectral detections.',
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    } catch (err) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const isTransient = status === 0 || status >= 500 || status === 503;
      if (!isTransient || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;

  if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      status: status || 403,
      message:
        'Unable to authenticate with the Gemini API. Please verify your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please wait a moment and try again, or check your quota in Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    message: 'Could not retrieve live grounded astronomy updates right now. Please try again.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      groundingConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/astronomy/briefing', async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const systemName = sanitizeText(body.systemName, 80);
    const bodyName = sanitizeText(body.bodyName, 80);
    const designation = sanitizeText(body.designation, 80);
    const spectralOrClass = sanitizeText(body.spectralOrClass, 100);
    const customQuestion = sanitizeText(body.customQuestion, 240);
    const forceRefresh = Boolean(body.forceRefresh);
    const rawTopic = sanitizeText(body.topic, 32);
    const allowedTopics = new Set(['discoveries', 'events', 'missions', 'custom']);
    const topic = allowedTopics.has(rawTopic) ? rawTopic : 'discoveries';

    if (!systemName) {
      res.status(400).json({ error: 'systemName is required.' });
      return;
    }
    if (topic === 'custom' && !customQuestion) {
      res.status(400).json({ error: 'Please enter a question to search.' });
      return;
    }

    const cacheKey = JSON.stringify([
      systemName.toLowerCase(),
      bodyName.toLowerCase(),
      topic,
      customQuestion.toLowerCase(),
    ]);

    if (!forceRefresh) {
      const hit = briefingCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        res.json({ ...hit.payload, cached: true });
        return;
      }
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Live Google Search grounding requires a Gemini API key configured in Settings > Secrets.',
      });
      return;
    }

    const prompt = buildAstronomyPrompt({
      systemName,
      bodyName,
      designation,
      spectralOrClass,
      topic,
      customQuestion,
    });

    try {
      const response = await generateGroundedWithRetry(ai, prompt);
      const summary = (response.text ?? '').trim();
      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const sources = extractGroundingSources(groundingMetadata?.groundingChunks);
      const searchQueries = Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries
            .map((q) => sanitizeText(q, 140))
            .filter(Boolean)
            .slice(0, 6)
        : [];

      if (!summary) {
        res.status(502).json({
          error: 'Received an empty response from Gemini grounding service. Please retry.',
        });
        return;
      }

      const payload: BriefingPayload = {
        summary,
        sources,
        searchQueries,
        targetLabel: bodyName || systemName,
        topic,
        model: GROUNDING_MODEL,
        fetchedAt: new Date().toISOString(),
      };

      // Bound cache size cleanly
      if (briefingCache.size > 120) {
        const oldestKey = briefingCache.keys().next().value;
        if (oldestKey) briefingCache.delete(oldestKey);
      }
      briefingCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        payload,
      });

      res.json(payload);
    } catch (err) {
      console.error('[astronomy/briefing] Gemini grounding error:', err);
      const { status, message } = classifyGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Celestial Orrery server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Celestial Orrery server:', err);
  process.exit(1);
});
