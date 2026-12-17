import { expect, it } from 'vitest';
import { fanRecord, fanRecordSvg } from '../src/fan-record.ts';

it('draws the words of the artist and the right centre', () => {
  const blackpink = fanRecordSvg(fanRecord('BLACKPINK')!);
  const jennie = fanRecordSvg(fanRecord('JENNIE')!);
  expect(blackpink.match(/BLACKPINK/g)).toHaveLength(3);
  expect(jennie.match(/JENNIE/g)).toHaveLength(3);
  expect(jennie).toContain('#B3123F');
  expect(blackpink).not.toContain('#B3123F');
});
