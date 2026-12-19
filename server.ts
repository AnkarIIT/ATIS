import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ALLOWED_VOICES = new Set(['Charon', 'Fenrir', 'Kore', 'Puck', 'Zephyr']);
const ALLOWED_LANGUAGES = new Set(['en-IN', 'en-GB', 'en-US']);
const ALLOWED_STYLES: Record<string, string> = {
  atc: 'Calm, authoritative, crisp air traffic controller reading an official ATIS aviation broadcast. Clear diction, steady measured cadence, neutral professional tone.',
  radio: 'Clear, natural aviation radio announcer with warm human pacing and crisp articulation of numbers and callsigns.',
  training: 'Patient, articulate aviation instructor speaking slightly slower with clear pauses between clauses for pilot readback training.',
};

// Audio TTS requires v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true });
});

app.post('/api/tts', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Voice API key is not configured on the server. Check Settings > Secrets.',
    });
    return;
  }

  const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const rawVoice = typeof req.body?.voice === 'string' ? req.body.voice : 'Charon';
  const rawLang = typeof req.body?.language === 'string' ? req.body.language : 'en-IN';
  const rawStyleKey = typeof req.body?.style === 'string' ? req.body.style : 'atc';

  if (!rawText) {
    res.status(400).json({ error: 'Spoken script text is required.' });
    return;
  }
  if (rawText.length > 4000) {
    res.status(400).json({ error: 'Spoken script must be 4000 characters or fewer.' });
    return;
  }

  const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Charon';
  const language = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : 'en-IN';
  const style = ALLOWED_STYLES[rawStyleKey] ?? ALLOWED_STYLES.atc;

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: rawText,
          annotations: [
            {
              type: 'speech_metadata',
              style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language,
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No audio data returned by the voice service.' });
      return;
    }

    const wavBuffer = Buffer.from(audio.data, 'base64');
    res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
    res.setHeader('Content-Length', String(wavBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(wavBuffer);
  } catch (err: unknown) {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : 'Failed to synthesize natural voice audio.';

    if (status === 429) {
      res.status(429).json({
        error: 'Voice quota exceeded. Please wait a moment or check your billing key in Settings > Secrets.',
      });
      return;
    }
    if (status === 401 || status === 403) {
      res.status(status).json({
        error: 'Voice API key rejected. Please verify your key in Settings > Secrets.',
      });
      return;
    }

    console.error('TTS synthesis error:', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  let viteClose: (() => Promise<void>) | null = null;

  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    viteClose = () => vite.close();

    // Prevent Vite's client script from attempting unreachable ws://host:24678
    // connections when HMR is intentionally disabled behind the preview proxy.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled: skipped WebSocket connect */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.status(200).send(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ATIS & GRF Studio server running on http://localhost:${PORT}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error('Server listen error:', err.message);
    process.exit(1);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down server...`);
    server.close(async () => {
      if (viteClose) {
        try {
          await viteClose();
        } catch {
          // Ignore close errors during shutdown
        }
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
