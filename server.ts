import 'dotenv/config';
import express from 'express';
import type {Request, Response} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';

const ALLOWED_OUTPUT_FORMATS = new Set([
  'mp3_44100_128',
  'mp3_44100_192',
  'mp3_22050_32',
]);

function getApiKey(): string {
  return (process.env.ELEVENLABS_API_KEY || '').trim();
}

function getDefaultVoiceId(): string | null {
  const raw = (process.env.ELEVENLABS_VOICE_ID || '').trim();
  return raw && isValidId(raw) ? raw : null;
}

function isValidId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(value);
}

function isValidModelId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_.-]{3,64}$/.test(value);
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function sanitizeHttpsUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface RawVoice {
  voice_id: string;
  name: string;
  category?: string;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string>;
  settings?: {
    stability?: number;
    similarity_boost?: number;
    style?: number;
    use_speaker_boost?: boolean;
  } | null;
}

function normalizeVoice(v: RawVoice) {
  return {
    voice_id: v.voice_id,
    name: v.name,
    category: v.category || 'premade',
    description: v.description || null,
    preview_url: sanitizeHttpsUrl(v.preview_url),
    labels: v.labels && typeof v.labels === 'object' ? v.labels : {},
    settings: v.settings
      ? {
          stability: clamp(v.settings.stability, 0, 1, 0.5),
          similarity_boost: clamp(v.settings.similarity_boost, 0, 1, 0.75),
          style: clamp(v.settings.style, 0, 1, 0),
          use_speaker_boost:
            typeof v.settings.use_speaker_boost === 'boolean'
              ? v.settings.use_speaker_boost
              : true,
        }
      : null,
  };
}

async function parseElevenLabsError(response: globalThis.Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `ElevenLabs API returned status ${response.status}`;
    const parsed = JSON.parse(text) as {
      detail?: string | {message?: string; status?: string};
      message?: string;
    };
    if (typeof parsed.detail === 'string') return parsed.detail;
    if (parsed.detail && typeof parsed.detail === 'object' && parsed.detail.message) {
      return parsed.detail.message;
    }
    if (parsed.message) return parsed.message;
    return `ElevenLabs API returned status ${response.status}`;
  } catch {
    return `ElevenLabs API returned status ${response.status}`;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '1mb'}));

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getApiKey()),
      defaultVoiceId: getDefaultVoiceId(),
    });
  });

  app.get('/api/voices', async (_req: Request, res: Response) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(401).json({
        error: 'MISSING_API_KEY',
        message: 'ELEVENLABS_API_KEY is not configured in Secrets.',
      });
      return;
    }

    try {
      const headers = {'xi-api-key': apiKey};
      const [voicesRes, modelsRes, subRes] = await Promise.allSettled([
        fetch(`${ELEVENLABS_BASE}/voices?show_legacy=true`, {headers}),
        fetch(`${ELEVENLABS_BASE}/models`, {headers}),
        fetch(`${ELEVENLABS_BASE}/user/subscription`, {headers}),
      ]);

      if (voicesRes.status === 'rejected') {
        res.status(502).json({
          error: 'UPSTREAM_ERROR',
          message: 'Unable to reach ElevenLabs API.',
        });
        return;
      }

      if (!voicesRes.value.ok) {
        const message = await parseElevenLabsError(voicesRes.value);
        res.status(voicesRes.value.status).json({
          error: 'ELEVENLABS_ERROR',
          message,
        });
        return;
      }

      const voicesJson = (await voicesRes.value.json()) as {voices?: RawVoice[]};
      const rawVoices = Array.isArray(voicesJson.voices) ? voicesJson.voices : [];

      const categoryRank = (category?: string): number => {
        if (category === 'cloned') return 0;
        if (category === 'professional') return 1;
        if (category === 'generated') return 2;
        if (category === 'high_quality') return 3;
        return 4;
      };

      const voices = rawVoices
        .map(normalizeVoice)
        .sort((a, b) => {
          const rankDiff = categoryRank(a.category) - categoryRank(b.category);
          if (rankDiff !== 0) return rankDiff;
          return a.name.localeCompare(b.name);
        });

      let models: Array<{
        model_id: string;
        name: string;
        description: string;
        can_do_text_to_speech: boolean;
      }> = [];

      if (modelsRes.status === 'fulfilled' && modelsRes.value.ok) {
        const rawModels = (await modelsRes.value.json()) as Array<{
          model_id: string;
          name: string;
          description?: string;
          can_do_text_to_speech?: boolean;
        }>;
        if (Array.isArray(rawModels)) {
          models = rawModels
            .filter((m) => m.can_do_text_to_speech !== false)
            .map((m) => ({
              model_id: m.model_id,
              name: m.name,
              description: m.description || '',
              can_do_text_to_speech: true,
            }));
        }
      }

      let subscription: {
        tier: string;
        character_count: number;
        character_limit: number;
      } | null = null;

      if (subRes.status === 'fulfilled' && subRes.value.ok) {
        const subJson = (await subRes.value.json()) as {
          tier?: string;
          character_count?: number;
          character_limit?: number;
        };
        if (
          typeof subJson.character_count === 'number' &&
          typeof subJson.character_limit === 'number'
        ) {
          subscription = {
            tier: subJson.tier || 'active',
            character_count: subJson.character_count,
            character_limit: subJson.character_limit,
          };
        }
      }

      res.json({
        voices,
        models,
        subscription,
        defaultVoiceId: getDefaultVoiceId(),
      });
    } catch (error) {
      console.error('Error loading ElevenLabs voices:', error);
      res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Failed to load voices from ElevenLabs.',
      });
    }
  });

  app.get('/api/voices/:voiceId', async (req: Request, res: Response) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(401).json({
        error: 'MISSING_API_KEY',
        message: 'ELEVENLABS_API_KEY is not configured in Secrets.',
      });
      return;
    }

    const {voiceId} = req.params;
    if (!isValidId(voiceId)) {
      res.status(400).json({
        error: 'INVALID_VOICE_ID',
        message: 'Voice ID must be 4-80 alphanumeric, underscore, or hyphen characters.',
      });
      return;
    }

    try {
      const response = await fetch(
        `${ELEVENLABS_BASE}/voices/${encodeURIComponent(voiceId)}`,
        {headers: {'xi-api-key': apiKey}},
      );
      if (!response.ok) {
        const message = await parseElevenLabsError(response);
        res.status(response.status).json({error: 'ELEVENLABS_ERROR', message});
        return;
      }
      const rawVoice = (await response.json()) as RawVoice;
      res.json({voice: normalizeVoice(rawVoice)});
    } catch (error) {
      console.error('Error fetching voice by ID:', error);
      res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Failed to look up voice ID.',
      });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(401).json({
        error: 'MISSING_API_KEY',
        message: 'ELEVENLABS_API_KEY is not configured in Secrets.',
      });
      return;
    }

    const body = req.body as {
      voiceId?: unknown;
      text?: unknown;
      modelId?: unknown;
      outputFormat?: unknown;
      voiceSettings?: {
        stability?: unknown;
        similarity_boost?: unknown;
        style?: unknown;
        use_speaker_boost?: unknown;
        speed?: unknown;
      };
    };

    if (!isValidId(body.voiceId)) {
      res.status(400).json({error: 'INVALID_VOICE_ID', message: 'Please select a valid voice.'});
      return;
    }

    if (typeof body.text !== 'string' || body.text.trim().length === 0) {
      res.status(400).json({error: 'INVALID_TEXT', message: 'Please enter text to synthesize.'});
      return;
    }

    const trimmedText = body.text.trim();
    if (trimmedText.length > 5000) {
      res.status(400).json({
        error: 'TEXT_TOO_LONG',
        message: 'Text must be 5,000 characters or fewer per generation.',
      });
      return;
    }

    const modelId = isValidModelId(body.modelId) ? body.modelId : 'eleven_multilingual_v2';
    const outputFormat =
      typeof body.outputFormat === 'string' && ALLOWED_OUTPUT_FORMATS.has(body.outputFormat)
        ? body.outputFormat
        : 'mp3_44100_128';

    const vs = body.voiceSettings || {};
    const speed = clamp(vs.speed, 0.7, 1.2, 1.0);
    const voiceSettingsPayload: Record<string, number | boolean> = {
      stability: clamp(vs.stability, 0, 1, 0.5),
      similarity_boost: clamp(vs.similarity_boost, 0, 1, 0.75),
      style: clamp(vs.style, 0, 1, 0),
      use_speaker_boost:
        typeof vs.use_speaker_boost === 'boolean' ? vs.use_speaker_boost : true,
    };

    if (Math.abs(speed - 1.0) > 0.005) {
      voiceSettingsPayload.speed = Number(speed.toFixed(2));
    }

    const endpoint = `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(body.voiceId)}?output_format=${encodeURIComponent(outputFormat)}`;

    try {
      let ttsResponse = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: trimmedText,
          model_id: modelId,
          voice_settings: voiceSettingsPayload,
        }),
      });

      // Fallback if selected model rejects the optional speed parameter
      if (!ttsResponse.ok && 'speed' in voiceSettingsPayload && ttsResponse.status === 422) {
        const {speed: _omitted, ...withoutSpeed} = voiceSettingsPayload;
        ttsResponse = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: trimmedText,
            model_id: modelId,
            voice_settings: withoutSpeed,
          }),
        });
      }

      if (!ttsResponse.ok) {
        const message = await parseElevenLabsError(ttsResponse);
        res.status(ttsResponse.status).json({error: 'ELEVENLABS_ERROR', message});
        return;
      }

      const audioBuffer = Buffer.from(await ttsResponse.arrayBuffer());
      const historyItemId = ttsResponse.headers.get('history-item-id');
      const characterCost = ttsResponse.headers.get('character-cost');

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audioBuffer.byteLength));
      res.setHeader('Cache-Control', 'no-store');
      if (historyItemId) {
        res.setHeader('X-History-Item-Id', historyItemId);
      }
      if (characterCost) {
        res.setHeader('X-Character-Cost', characterCost);
      }
      res.send(audioBuffer);
    } catch (error) {
      console.error('TTS generation error:', error);
      res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Speech synthesis failed unexpectedly.',
      });
    }
  });

  app.get('/api/history', async (_req: Request, res: Response) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(401).json({
        error: 'MISSING_API_KEY',
        message: 'ELEVENLABS_API_KEY is not configured in Secrets.',
      });
      return;
    }

    try {
      const response = await fetch(`${ELEVENLABS_BASE}/history?page_size=25`, {
        headers: {'xi-api-key': apiKey},
      });

      if (response.status === 401 || response.status === 403) {
        res.json({items: [], permissionMissing: true});
        return;
      }

      if (!response.ok) {
        const message = await parseElevenLabsError(response);
        res.status(response.status).json({error: 'ELEVENLABS_ERROR', message});
        return;
      }

      const data = (await response.json()) as {
        history?: Array<{
          history_item_id: string;
          voice_id: string;
          voice_name: string;
          model_id?: string;
          text: string;
          date_unix: number;
          character_count_change_from?: number;
          character_count_change_to?: number;
          state?: string;
        }>;
      };

      const items = Array.isArray(data.history)
        ? data.history.map((item) => ({
            history_item_id: item.history_item_id,
            voice_id: item.voice_id,
            voice_name: item.voice_name,
            model_id: item.model_id || 'eleven_multilingual_v2',
            text: item.text || '',
            date_unix: item.date_unix,
            character_count:
              typeof item.character_count_change_to === 'number' &&
              typeof item.character_count_change_from === 'number'
                ? Math.max(0, item.character_count_change_to - item.character_count_change_from)
                : (item.text || '').length,
          }))
        : [];

      res.json({items, permissionMissing: false});
    } catch (error) {
      console.error('Error fetching ElevenLabs history:', error);
      res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Failed to load account history.',
      });
    }
  });

  app.get('/api/history/:historyItemId/audio', async (req: Request, res: Response) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(401).json({error: 'MISSING_API_KEY', message: 'Missing API key.'});
      return;
    }
    const {historyItemId} = req.params;
    if (!isValidId(historyItemId)) {
      res.status(400).json({error: 'INVALID_ID', message: 'Invalid history item ID.'});
      return;
    }

    try {
      const response = await fetch(
        `${ELEVENLABS_BASE}/history/${encodeURIComponent(historyItemId)}/audio`,
        {headers: {'xi-api-key': apiKey}},
      );
      if (!response.ok) {
        const message = await parseElevenLabsError(response);
        res.status(response.status).json({error: 'ELEVENLABS_ERROR', message});
        return;
      }
      const audioBuffer = Buffer.from(await response.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audioBuffer.byteLength));
      res.send(audioBuffer);
    } catch (error) {
      console.error('Error streaming history audio:', error);
      res.status(500).json({error: 'INTERNAL_ERROR', message: 'Failed to fetch audio.'});
    }
  });

  app.delete('/api/history/:historyItemId', async (req: Request, res: Response) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(401).json({error: 'MISSING_API_KEY', message: 'Missing API key.'});
      return;
    }
    const {historyItemId} = req.params;
    if (!isValidId(historyItemId)) {
      res.status(400).json({error: 'INVALID_ID', message: 'Invalid history item ID.'});
      return;
    }

    try {
      const response = await fetch(
        `${ELEVENLABS_BASE}/history/${encodeURIComponent(historyItemId)}`,
        {
          method: 'DELETE',
          headers: {'xi-api-key': apiKey},
        },
      );
      if (!response.ok) {
        const message = await parseElevenLabsError(response);
        res.status(response.status).json({error: 'ELEVENLABS_ERROR', message});
        return;
      }
      res.json({ok: true});
    } catch (error) {
      console.error('Error deleting history item:', error);
      res.status(500).json({error: 'INTERNAL_ERROR', message: 'Failed to delete history item.'});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VocalStudio server listening on http://localhost:${PORT}`);
  });
}

startServer();
