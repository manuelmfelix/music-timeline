import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const USER_AGENT = 'music-timeline-pipeline/0.1 (private hobby project)';

export type GetJson = (url: string, options?: { refresh?: boolean }) => Promise<unknown>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function writeFileAtomic(path: string, data: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, data);
  renameSync(`${path}.tmp`, path);
}

/** Fetches with retries for busy servers. Any other failure is thrown, never cached. */
export async function fetchOk(url: string, fetchFn: typeof fetch = fetch, retryMs = 5000): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const retry = attempt < 6;
    let res: Response;
    try {
      res = await fetchFn(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
    } catch (cause) {
      if (!retry) throw new Error(`No answer from ${new URL(url).host}`, { cause });
      await sleep(retryMs * attempt);
      continue;
    }
    if (res.ok) return res;
    await res.body?.cancel();
    if (!retry || ![403, 429, 500, 502, 503, 504].includes(res.status)) {
      throw new Error(`${new URL(url).host} answered ${res.status} for ${url}`);
    }
    await sleep(retryMs * attempt);
  }
}

/** JSON over HTTP with a permanent disk cache and a minimum gap between real requests. */
export function cachedJson(cacheDir: string, minGapMs: number, fetchFn: typeof fetch = fetch): GetJson {
  let last = 0;
  return async (url, { refresh = false } = {}) => {
    const file = join(cacheDir, `${createHash('sha256').update(url).digest('hex').slice(0, 32)}.json`);
    if (!refresh && existsSync(file)) return (JSON.parse(readFileSync(file, 'utf8')) as { body: unknown }).body;
    await sleep(Math.max(0, last + minGapMs - Date.now()));
    try {
      const body: unknown = await (await fetchOk(url, fetchFn)).json();
      writeFileAtomic(file, JSON.stringify({ url, fetchedAt: new Date().toISOString(), body }));
      return body;
    } finally {
      last = Date.now();
    }
  };
}
