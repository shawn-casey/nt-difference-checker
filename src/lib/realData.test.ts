/**
 * The checks on real files, when local copies are present in private/ (git-ignored, never committed):
 *   private/unit.xlsm    the quotation tool workbook with its "Unit name" sheet
 *   private/master.xlsx  the spec master
 * Without them these tests are skipped (as in the deploy workflow).
 */
import { existsSync } from 'node:fs';
import readXlsxFile from 'read-excel-file/node';
import { describe, expect, it } from 'vitest';
import { manualFindings, readMaster } from './specMaster';
import { findUnitSheet, readUnitRows, unitFindings } from './unitTable';

const UNIT = 'private/unit.xlsm';
const MASTER = 'private/master.xlsx';
const count = (xs: { check: string; kind?: string }[]) => {
  const c: Record<string, number> = {};
  for (const f of xs) {
    const k = f.check + (f.kind ? ':' + f.kind : '');
    c[k] = (c[k] ?? 0) + 1;
  }
  return c;
};

describe.skipIf(!existsSync(UNIT))('unit table', () => {
  it('finds the columns and the known problems', async () => {
    const sheets = (await readXlsxFile(UNIT)) as { sheet: string; data: unknown[][] }[];
    const rep = findUnitSheet(sheets)!;
    expect(rep.sheet).toBe('Unit name');
    expect(rep.missing).toEqual([]);
    const rows = readUnitRows(sheets, rep);
    const f = unitFindings(rows);
    console.log(rows.length, rows.filter((r) => r.quoted).length, count(f), 'json KB', Math.round(JSON.stringify(f).length / 1024));
    for (const x of f.filter((x) => x.check === 'value' || x.check === 'part'))
      console.log(x.check, x.machines.join(','), '|', x.variants.map((v) => v.text + ' [' + (v.marks ?? []).join(';') + ']').join('  <>  '));
  }, 60000);
});

describe.skipIf(!existsSync(MASTER))('spec master', () => {
  it('groups the cf rows', async () => {
    const sheets = (await readXlsxFile(MASTER)) as { sheet: string; data: unknown[][] }[];
    const m = readMaster(sheets)!;
    expect(m.missing).toEqual([]);
    const f = manualFindings(m.recs);
    console.log(m.recs.length, count(f));
    console.log(JSON.stringify(f.slice(0, 2), null, 1));
  }, 60000);
});
