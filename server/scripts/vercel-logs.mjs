// `npm run logs` — live view of the deployed backend's logs on Vercel.
// The Vercel CLI has no follow mode, so this redraws every few seconds.
// Top: the latest requests. Bottom: console output and errors from the API.
// Hobby plan retention: requests for 12 h, runtime logs for about 30 min.
import { execFile } from 'node:child_process';

const PROJECT = 'chilljunction-api';
const EVERY_MS = 5000;
const ROWS = Math.max(10, Math.floor(((process.stdout.rows ?? 40) - 12) / 2));

const color = (code, s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const statusColor = (s) => (s >= 500 ? color(31, s) : s >= 400 ? color(33, s) : color(32, s));
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour12: false });

function query(args) {
  return new Promise((resolve) => {
    execFile('vercel', ['logs', ...args, '--project', PROJECT, '-e', 'production', '--json'],
      { maxBuffer: 20 * 1024 * 1024 },
      (_err, stdout) => {
        const lines = stdout.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } });
        const error = lines.find((l) => l?.status === 'error');
        resolve({ records: lines.filter((l) => l && l.data && l.type !== 'summary'), error });
      });
  });
}

async function draw() {
  const [req, run] = await Promise.all([
    query(['requests', '-n', String(ROWS), '--since', '1h']),
    query(['-n', String(ROWS)]),
  ]);
  const out = [];
  out.push(color(1, `${PROJECT} — production logs`) + color(90, `   refreshed ${time(new Date().toISOString())}, every ${EVERY_MS / 1000}s · Ctrl+C to quit`));
  out.push('', color(1, 'REQUESTS (newest first)'));
  if (req.error) out.push(color(31, req.error.message));
  else if (!req.records.length) out.push(color(90, '  none in the last hour'));
  for (const { data: d } of req.records) {
    out.push(`  ${color(90, time(d.timestamp))}  ${statusColor(d.httpStatus)}  ${d.requestMethod.padEnd(6)} ${d.requestPath}  ${color(90, d.clientIpCountry ?? '')}`);
  }
  out.push('', color(1, 'API OUTPUT & ERRORS (last 30 min)'));
  if (run.error) out.push(color(31, run.error.message));
  else if (!run.records.length) out.push(color(90, '  nothing logged (the API only logs errors)'));
  for (const { data: d } of run.records) {
    const msg = String(d.message ?? '').trim().split('\n').slice(0, 6).join('\n      ');
    const isErr = d.level === 'error' || d.stream === 'stderr';
    out.push(`  ${color(90, time(d.timestamp))}  ${isErr ? color(31, msg) : msg}`);
  }
  process.stdout.write('\x1b[2J\x1b[H' + out.join('\n') + '\n');
}

for (;;) {
  await draw();
  await new Promise((r) => setTimeout(r, EVERY_MS));
}
