#!/usr/bin/env node
// ATIS local launcher: `atis [--port N] [--no-open]`
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
if (args.includes('-h') || args.includes('--help')) {
  console.log('Usage: atis [--port N] [--no-open]\n  --port N     Port to serve on (default: 3000, or $PORT)\n  --no-open    Don\'t auto-open the browser');
  process.exit(0);
}

let port = Number(process.env.PORT) || 3000;
const portIdx = args.indexOf('--port');
if (portIdx !== -1) {
  port = Number(args[portIdx + 1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`Invalid --port value: ${args[portIdx + 1] ?? ''}`);
    process.exit(1);
  }
}

process.env.NODE_ENV = 'production';
process.env.PORT = String(port);

if (!args.includes('--no-open')) {
  const url = `http://localhost:${port}`;
  (async () => {
    for (let i = 0; i < 50; i++) {
      try {
        const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(500) });
        if (r.ok) break;
      } catch { /* server not up yet */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    const cmd = process.platform === 'darwin' ? 'open'
      : process.platform === 'win32' ? 'cmd' : 'xdg-open';
    const cmdArgs = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
    spawn(cmd, cmdArgs, { detached: true, stdio: 'ignore' }).unref();
  })();
}

await import('../dist-server/server.js');
