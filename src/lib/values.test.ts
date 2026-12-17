import { describe, expect, it } from 'vitest';
import { flat, nameKind, partConflict, partNumbers, readValues, sameValue, valueConflicts } from './values';

describe('readValues', () => {
  it('reads speed, power, diameter, nose, stations, pressure and wattage', () => {
    const v = readValues('Holder 6000MIN 5.5/3.7KW φ65 A2-6 12ST 1.5MPa 200W');
    const by = (t: string) => v.filter((f) => f.type === t).map((f) => f.value);
    expect(by('speed')).toEqual(['6000']);
    expect(by('kw')).toEqual(['5.5/3.7']);
    expect(by('dia')).toEqual(['65']);
    expect(by('nose')).toEqual(['a2-6']);
    expect(by('st')).toEqual(['12']);
    expect(by('mpa')).toEqual(['1.5']);
    expect(by('watt')).toEqual(['200']);
  });

  it('reads full-width Japanese text', () => {
    expect(readValues('タレット２４ＳＴ').map((f) => f.value)).toEqual(['24']);
  });

  it('turns inch diameters into mm', () => {
    expect(readValues('φ1+1/4"').find((f) => f.type === 'dia')?.value).toBe('31.75');
    expect(readValues('φ3/8&quot;').find((f) => f.type === 'dia')?.value).toBe('9.525');
  });

  it('reads both ends of a range and bar capacity', () => {
    expect(readValues('φ15 - 42').map((f) => f.value)).toEqual(['15', '42']);
    expect(readValues('for 80mm bar capacity').map((f) => f.value)).toEqual(['80']);
  });
});

describe('sameValue', () => {
  it('allows inch rounding and glued numbers', () => {
    expect(sameValue('31.75', '31.8')).toBe(true);
    expect(sameValue('803500', '3500')).toBe(true);
    expect(sameValue('4000', '6000')).toBe(false);
    expect(sameValue('a2-6', 'a2-6')).toBe(true);
  });
});

describe('valueConflicts', () => {
  it('flags a value both names state differently', () => {
    const c = valueConflicts('クロスホルダー 4000MIN', 'Cross holder 6000MIN');
    expect(c.map((x) => x.type)).toEqual(['speed']);
    expect(c[0].ja[0].raw).toBe('4000min');
  });
  it('ignores a value only one name states', () => {
    expect(valueConflicts('ホルダー φ20', 'Holder')).toEqual([]);
  });
  it('ignores an option the English name excludes', () => {
    expect(valueConflicts('タレット 12ST', 'Turret, not available with 15 stations')).toEqual([]);
  });
});

describe('part numbers', () => {
  it('finds model numbers but not sizes', () => {
    expect(partNumbers('Holder (S20)B1000000-01/E10000 A2 MT4')).toEqual(['B1000000-01', 'E10000']);
  });
  it('flags names that give different model numbers', () => {
    expect(partConflict('ホルダ N1111', 'Holder M1111')).toEqual({ ja: ['N1111'], en: ['M1111'] });
    expect(partConflict('ホルダ N1111', 'Holder N1111 long')).toBeNull();
    expect(partConflict('ホルダ', 'Holder M1111')).toBeNull();
  });
});

describe('nameKind', () => {
  it('tells spelling, detail and content apart', () => {
    expect(flat('Coolant  Gun')).toBe('coolantgun');
    expect(nameKind(['Coolant gun', 'COOLANT-GUN'])).toBe('spelling');
    expect(nameKind(['Coolant gun', 'Coolant gun with hose'])).toBe('detail');
    expect(nameKind(['Plate language: Danish', 'Plate language: German'])).toBe('content');
  });
});
