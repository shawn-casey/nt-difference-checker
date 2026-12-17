// Unit names vs spec list, with made-up machines and values.
import { describe, expect, it } from 'vitest';
import { machineKey, specFacts, specFindings, unitFacts, type SpecRow } from './specCheck';

const row = (o: Partial<SpecRow>): SpecRow => ({ m: 'XX-100', e: '', g: '', i: '', o: '', v: '', d: 'DOC', p: '1', s: 'ej', ...o });
const spec = specFacts([
  row({ g: 'L側主軸', i: '主軸端形状', v: 'A2-6' }),
  row({ g: 'L側主軸', i: '主軸回転速度', v: '4500' }),
  row({ g: 'R側主軸', i: '主軸回転速度', v: '6000' }),
  row({ g: '電動機', i: 'L主軸電動機', v: '15/11, 18.5/15 (OP)' }),
  row({ g: '能力、容量', i: '棒材作業能力(丸)', o: 'φ65仕様', v: '65' }),
  row({ g: '能力、容量', i: '棒材作業能力', v: '90', s: 'cat' }), // catalog: not used
]);
const unit = (ja: string, unitName = 'Ｌ主軸ユニット') => unitFacts([{ code: '1', machine: 'XX100', unit: unitName, ja, en: '' }]);

describe('specCheck', () => {
  it('matches machine names written differently', () => {
    expect(machineKey('SC-200ⅡL')).toBe(machineKey('SC200 IIL'));
  });
  it('accepts values the spec list gives', () => {
    expect(specFindings(unit('Lφ65 モータ15/11KW A2-6 4500MIN-1'), spec)).toEqual([]);
    expect(specFindings(unit('Ｌ主軸モーター 15/18.5KW'), spec)).toHaveLength(0); // order of the kW pair does not matter
  });
  it('flags a value the spec list does not give', () => {
    const f = specFindings(unit('Lφ65 モータ15/11KW A2-6 5000MIN-1'), spec);
    expect(f).toHaveLength(1);
    expect(f[0].what).toEqual(['speed', 'L']);
    expect(f[0].variants.at(-1)!.text).toBe('4500 min-1');
  });
  it('compares an R spindle with R values only', () => {
    expect(specFindings(unit('又兵衛主軸 6,000MIN-1', 'Ｒ主軸ユニット'), spec)).toEqual([]);
    expect(specFindings(unit('又兵衛主軸 4,500MIN-1', 'Ｒ主軸ユニット'), spec)).toHaveLength(1);
  });
  it('ignores catalog rows and holders', () => {
    expect(specFindings(unit('Lφ90 A2-6'), spec)).toHaveLength(1); // 90 only in the catalog
    expect(specFindings(unit('クロスホルダー 12000MIN', 'ミーリングホルダ'), spec)).toEqual([]);
  });
});
