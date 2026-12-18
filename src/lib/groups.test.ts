import { describe, expect, it } from 'vitest';
import type { Finding } from './findings';
import { fixLine, groupFindings, hiddenReason } from './groups';

// Made-up machines and values: the real data is private.
const manual = (machine: string, item: string, en: string, ja: string, docs = ['E1', 'J1']): Finding => ({
  key: `manual|${machine}|${item}`,
  check: 'manual',
  machines: [machine],
  title: item,
  note: { en, ja },
  variants: [
    { lang: 'ja', text: item, codes: [], source: `${docs[1]} p.1` },
    { lang: 'en', text: item, codes: [], source: `${docs[0]} p.1` },
  ],
});
const unit = (machine: string, title: string, ja: string, en: string, jm: string, em: string, code: string): Finding => ({
  key: `jaen|${code}`,
  check: 'jaen',
  machines: [machine],
  title,
  what: ['part'],
  variants: [
    { lang: 'ja', text: ja, codes: [code], marks: [jm] },
    { lang: 'en', text: en, codes: [], marks: [em] },
  ],
});

describe('what is shown', () => {
  it('hides manual items where one manual only lists more, or that are marked intentional', () => {
    expect(hiddenReason(manual('AB-1', 'Storage', '512 KB and 1 MB (EN) vs 512 KB only (JP)', '英語版 512 KB と 1 MB、日本語版 512 KB のみ'))).toBe('only-more');
    expect(hiddenReason(manual('AB-1', 'Axes', '4 axes in both, but JP does not list B2', 'どちらも4軸だが、日本語版には B2 の記載がない'))).toBe('only-more');
    expect(hiddenReason(manual('AB-1', 'Incr.', 'JP adds 0.001°; EN does not', '日本語版は 0.001° も記載、英語版は記載なし'))).toBe('only-more');
    expect(hiddenReason(manual('AB-1', 'Volt', '220 V (EN) vs 200 V (JP) (intentional: export model)', ''))).toBe('on-purpose');
    expect(hiddenReason(manual('AB-1', 'Tank', 'tank: 40 L (EN) vs 35 L (JP)', 'タンク：英語版 40 L、日本語版 35 L'))).toBeNull();
  });

  it('makes one card per manual pair and per unit name, biggest first', () => {
    const { groups, hidden } = groupFindings([
      manual('AB-1', 'Tank', 'tank: 40 L (EN) vs 35 L (JP)', ''),
      manual('AB-1', 'Nose', 'nose: A2-8 (EN) vs A1-8 (JP)', ''),
      manual('AB-1', 'Weight', 'weight: 4000 (EN) vs 4500 (JP)', '', ['E2', 'J2']),
      manual('AB-1', 'Storage', '512 KB only (JP)', ''),
      unit('CD-2', 'Tool holder', 'N3130', 'M3130', 'N3130', 'M3130', '1'),
      unit('CD-3', 'Tool holder', 'N3131', 'M3131', 'N3131', 'M3131', '2'),
    ]);
    expect(hidden).toBe(1);
    expect(groups.map((g) => [g.check, g.items.length, g.machines.join(',')])).toEqual([
      ['manual', 2, 'AB-1'],
      ['jaen', 2, 'CD-2,CD-3'],
      ['manual', 1, 'AB-1'],
    ]);
    expect(groups[0].docs).toBe('E1 / J1');
  });

  it('says what differs in one line', () => {
    expect(fixLine(unit('CD-2', 'Chuck', 'BR10 chuck', 'chuck (BR08)', 'BR10', 'BR08', '1'))).toMatchObject({ left: 'BR10', right: 'BR08', leftLang: 'ja', rightLang: 'en' });
  });
});
