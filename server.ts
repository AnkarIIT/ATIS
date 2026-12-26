import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '100kb' }));

// Cross-origin isolation enables SharedArrayBuffer → multi-threaded WASM
// inference in the Kokoro worker (without it, synthesis runs on 1 thread).
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true });
});

interface MetarCacheEntry {
  expiresAt: number;
  payload: Record<string, unknown>;
}

const METAR_CACHE_TTL_MS = 60_000;
const METAR_CACHE_MAX = 64;
const metarCache = new Map<string, MetarCacheEntry>();

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function isRateLimited(key: string, maxPerMinute: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (rateBuckets.size > 500) {
      for (const [k, v] of rateBuckets.entries()) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
    }
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > maxPerMinute;
}

app.get('/api/metar', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(`metar:${ip}`, 30)) {
    res.status(429).json({
      error: 'Too many METAR requests. Please wait a moment and retry.',
    });
    return;
  }

  const rawIcao = typeof req.query.icao === 'string' ? req.query.icao.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9]{3}$/.test(rawIcao)) {
    res.status(400).json({
      error: 'Enter a valid 4-character ICAO aerodrome indicator (e.g. VOHS, VIDP, EGLL).',
    });
    return;
  }

  const cached = metarCache.get(rawIcao);
  if (cached && cached.expiresAt > Date.now()) {
    res.status(200).json({ ...cached.payload, cached: true });
    return;
  }

  try {
    const targetUrl = new URL('https://aviationweather.gov/api/data/metar');
    targetUrl.searchParams.set('ids', rawIcao);
    targetUrl.searchParams.set('format', 'json');

    const response = await fetch(targetUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ATIS-GRF-Studio/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (response.status === 204) {
      res.status(404).json({
        error: `No recent METAR report found for ${rawIcao}.`,
      });
      return;
    }

    if (!response.ok) {
      res.status(502).json({
        error: `Weather service returned HTTP ${response.status} for ${rawIcao}.`,
      });
      return;
    }

    const data: unknown = await response.json();
    const list = Array.isArray(data) ? data : [];
    const first = list[0] as Record<string, unknown> | undefined;

    if (!first || typeof first !== 'object' || typeof first.rawOb !== 'string') {
      res.status(404).json({
        error: `No recent METAR report available for ${rawIcao}.`,
      });
      return;
    }

    const payload: Record<string, unknown> = {
      icaoId: typeof first.icaoId === 'string' ? first.icaoId : rawIcao,
      name: typeof first.name === 'string' ? first.name : null,
      rawOb: first.rawOb,
      obsTime: typeof first.obsTime === 'number' ? first.obsTime : null,
      reportTime: typeof first.reportTime === 'string' ? first.reportTime : null,
      wdir:
        typeof first.wdir === 'number' || first.wdir === 'VRB' ? first.wdir : null,
      wspd: typeof first.wspd === 'number' ? first.wspd : null,
      wgst: typeof first.wgst === 'number' ? first.wgst : null,
      visib:
        typeof first.visib === 'number' || typeof first.visib === 'string'
          ? first.visib
          : null,
      wxString: typeof first.wxString === 'string' ? first.wxString : null,
      clouds: Array.isArray(first.clouds)
        ? first.clouds
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c) => ({
              cover: typeof c.cover === 'string' ? c.cover : '',
              base: typeof c.base === 'number' ? c.base : null,
              type: typeof c.type === 'string' ? c.type : null,
            }))
        : [],
      temp: typeof first.temp === 'number' ? first.temp : null,
      dewp: typeof first.dewp === 'number' ? first.dewp : null,
      altim: typeof first.altim === 'number' ? first.altim : null,
    };

    if (metarCache.size >= METAR_CACHE_MAX) {
      const oldestKey = metarCache.keys().next().value;
      if (oldestKey) metarCache.delete(oldestKey);
    }
    metarCache.set(rawIcao, {
      expiresAt: Date.now() + METAR_CACHE_TTL_MS,
      payload,
    });

    res.status(200).json({ ...payload, cached: false });
  } catch (err: unknown) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    if (isTimeout) {
      res.status(504).json({
        error: `Timed out fetching live METAR for ${rawIcao}. Please try again.`,
      });
      return;
    }
    res.status(502).json({
      error: `Unable to reach the live METAR weather service right now.`,
    });
  }
});

// VATSIM network ATIS: the public datafeed is one large JSON refreshed
// ~every minute; cache it whole for 60s and answer per-station lookups.
const VATSIM_FEED_TTL_MS = 60_000;
let vatsimFeedCache: { expiresAt: number; payload: unknown } | null = null;

app.get('/api/vatsim-atis', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(`vatsim:${ip}`, 10)) {
    res.status(429).json({ error: 'Too many VATSIM ATIS requests. Please wait a moment.' });
    return;
  }

  const rawIcao = typeof req.query.icao === 'string' ? req.query.icao.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9]{3}$/.test(rawIcao)) {
    res.status(400).json({ error: 'Enter a valid 4-character ICAO code.' });
    return;
  }

  try {
    if (!vatsimFeedCache || vatsimFeedCache.expiresAt <= Date.now()) {
      const feedRes = await fetch('https://data.vatsim.net/v3/vatsim-data.json', {
        headers: { Accept: 'application/json', 'User-Agent': 'ATIS-GRF-Studio/1.0' },
        signal: AbortSignal.timeout(10000),
      });
      if (!feedRes.ok) {
        res.status(502).json({ error: `VATSIM datafeed returned HTTP ${feedRes.status}.` });
        return;
      }
      vatsimFeedCache = {
        expiresAt: Date.now() + VATSIM_FEED_TTL_MS,
        payload: await feedRes.json(),
      };
    }
    const feed = vatsimFeedCache.payload as { atis?: Array<Record<string, unknown>> };
    const list = Array.isArray(feed.atis) ? feed.atis : [];
    const station = list.find(
      (a) => typeof a.callsign === 'string' && (a.callsign as string).toUpperCase().startsWith(`${rawIcao}_`)
    );
    if (!station) {
      res.status(404).json({ error: `No ATIS station online for ${rawIcao} on VATSIM.` });
      return;
    }
    res.status(200).json({
      icaoId: rawIcao,
      callsign: typeof station.callsign === 'string' ? station.callsign : `${rawIcao}_ATIS`,
      frequency: typeof station.frequency === 'string' ? station.frequency : null,
      atisCode: typeof station.atis_code === 'string' ? station.atis_code : null,
      text: Array.isArray(station.text_atis)
        ? (station.text_atis as unknown[]).filter((l): l is string => typeof l === 'string')
        : [],
      lastUpdated: typeof station.last_updated === 'string' ? station.last_updated : null,
    });
  } catch {
    res.status(502).json({ error: 'Unable to reach the VATSIM datafeed right now.' });
  }
});

// Simulator weather ingest: a companion bridge on the sim machine (MSFS
// SimConnect, X-Plane plugin, or a script sending current conditions)
// POSTs observed weather here; the builder pulls it with "Fetch simulator WX".
interface SimWeather {
  icao: string;
  windDir: number | null;
  windSpeed: number;
  windGustKt?: number | null;
  visKm?: number | null;
  tempC?: number | null;
  dewPt?: number | null;
  qnhHpa?: number | null;
  receivedAt: number;
}
let simWeather: SimWeather | null = null;
const SIM_WEATHER_TTL_MS = 10 * 60_000;

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

app.post('/api/sim/weather', (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(`sim:${ip}`, 60)) {
    res.status(429).json({ error: 'Too many simulator weather posts.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const icao = typeof body.icao === 'string' ? body.icao.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9]{3}$/.test(icao)) {
    res.status(400).json({ error: 'icao must be a 4-character ICAO code.' });
    return;
  }
  const windSpeedRaw = numOrNull(body.windSpeedKt ?? body.windSpeed);
  simWeather = {
    icao,
    windDir: numOrNull(body.windDir),
    windSpeed: windSpeedRaw === null ? 0 : Math.max(0, Math.min(120, Math.round(windSpeedRaw))),
    windGustKt: numOrNull(body.windGustKt),
    visKm: numOrNull(body.visKm),
    tempC: numOrNull(body.tempC),
    dewPt: numOrNull(body.dewPt),
    qnhHpa: numOrNull(body.qnhHpa),
    receivedAt: Date.now(),
  };
  res.status(200).json({ ok: true, receivedAt: simWeather.receivedAt });
});

app.get('/api/sim/weather', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawIcao = typeof req.query.icao === 'string' ? req.query.icao.trim().toUpperCase() : '';
  if (!simWeather || simWeather.icao !== rawIcao || Date.now() - simWeather.receivedAt > SIM_WEATHER_TTL_MS) {
    res.status(404).json({ error: `No simulator weather received for ${rawIcao || '(none given)'} in the last 10 minutes.` });
    return;
  }
  const w = simWeather;
  const now = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  const obsTag = `${p2(now.getUTCDate())}${p2(now.getUTCHours())}${p2(now.getUTCMinutes())}Z`;
  const dirTok = w.windSpeed === 0 ? '000' : w.windDir === null ? 'VRB' : String(Math.round(w.windDir)).padStart(3, '0');
  const gustTok = w.windGustKt && w.windGustKt > w.windSpeed ? `G${String(Math.round(w.windGustKt)).padStart(2, '0')}` : '';
  const visTok =
    w.visKm === null || w.visKm === undefined
      ? ''
      : w.visKm >= 10
        ? ' 9999'
        : ` ${String(Math.round(w.visKm * 1000)).padStart(4, '0')}`;
  const tdTok =
    w.tempC !== null && w.tempC !== undefined && w.dewPt !== null && w.dewPt !== undefined
      ? ` ${w.tempC < 0 ? 'M' : ''}${String(Math.abs(Math.round(w.tempC))).padStart(2, '0')}/${w.dewPt < 0 ? 'M' : ''}${String(Math.abs(Math.round(w.dewPt))).padStart(2, '0')}`
      : '';
  const qTok = w.qnhHpa ? ` Q${String(Math.round(w.qnhHpa)).padStart(4, '0')}` : '';
  res.status(200).json({
    icaoId: w.icao,
    rawOb: `METAR ${w.icao} ${obsTag} ${dirTok}${String(w.windSpeed).padStart(2, '0')}${gustTok}KT${visTok}${tdTok}${qTok}`,
    obsTime: Math.floor(w.receivedAt / 1000),
  });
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
    const localDist = path.resolve(__dirname, 'dist');
    const parentDist = path.resolve(__dirname, '../dist');
    const distDir = fs.existsSync(localDist) ? localDist : parentDist;
    if (fs.existsSync(distDir)) {
      // SW/manifest/index must revalidate so new deploys take effect.
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (/\/(sw\.js|manifest\.webmanifest|index\.html)$/.test(filePath)) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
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
