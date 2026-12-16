import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ZXING_WASM_SHA256 } from 'barcode-detector/ponyfill';
import { expect, it } from 'vitest';
import { isIos } from '../src/platform.ts';

it('bundles exactly the WASM file that the QR decoder expects', () => {
  const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'));
  expect(createHash('sha256').update(wasm).digest('hex')).toBe(ZXING_WASM_SHA256);
});

it('knows iPhones and iPads from Macs and Android', () => {
  const ios = (userAgent: string, maxTouchPoints: number) => isIos({ userAgent, maxTouchPoints });
  expect(ios('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)', 5)).toBe(true);
  expect(ios('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
  expect(ios('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
  expect(ios('Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile', 5)).toBe(false);
});
