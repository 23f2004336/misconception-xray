import 'fake-indexeddb/auto'; // an in-memory IndexedDB for tests
import { describe, expect, it } from 'vitest';
import { emptyProfile, recordEvidence } from '../../engine/profile';
import { MemoryStore, openStore, parseExport, validateProfile, type ActivityRecord, type Store } from '../store';

let dbCounter = 0;
const freshDb = () => openStore(`test-db-${++dbCounter}`);

const sampleProfile = () =>
  recordEvidence(emptyProfile(), [
    { ruleId: 'power-of-sum', exhibited: true },
    { ruleId: 'zero-power', exhibited: false },
  ], 1000);

const activity = (at: number): ActivityRecord => ({
  at,
  kind: 'xray',
  latex: ['(x+3)^2', 'x^2+9'],
  ruleIds: ['power-of-sum'],
  correct: false,
});

describe.each([
  ['IndexedDB', freshDb],
  ['memory fallback', async () => new MemoryStore() as Store],
])('%s store', (_, open) => {
  it('starts with an empty profile', async () => {
    const s = await open();
    expect(await s.loadProfile()).toEqual(emptyProfile());
  });

  it('saves and loads the profile', async () => {
    const s = await open();
    await s.saveProfile(sampleProfile());
    expect(await s.loadProfile()).toEqual(sampleProfile());
  });

  it('lists activity newest first', async () => {
    const s = await open();
    await s.addActivity(activity(1));
    await s.addActivity(activity(3));
    await s.addActivity(activity(2));
    expect((await s.listActivity()).map((a) => a.at)).toEqual([3, 2, 1]);
  });

  it('exports and re-imports everything', async () => {
    const a = await open();
    await a.saveProfile(sampleProfile());
    await a.addActivity(activity(5));
    const file = await a.exportAll();

    const b = await open();
    await b.importAll(file);
    expect(await b.loadProfile()).toEqual(sampleProfile());
    expect((await b.listActivity()).map((x) => x.at)).toEqual([5]);
  });

  it('deletes all data on request', async () => {
    const s = await open();
    await s.saveProfile(sampleProfile());
    await s.addActivity(activity(1));
    await s.clearAll();
    expect(await s.loadProfile()).toEqual(emptyProfile());
    expect(await s.listActivity()).toEqual([]);
  });

  it('rejects a bad import without touching existing data', async () => {
    const s = await open();
    await s.saveProfile(sampleProfile());
    await expect(s.importAll('{"app":"something-else"}')).rejects.toThrow();
    expect(await s.loadProfile()).toEqual(sampleProfile());
  });
});

describe('IndexedDB persistence', () => {
  it('survives closing and reopening (like a page reload)', async () => {
    const name = `reload-test-${Date.now()}`;
    const first = await openStore(name);
    expect(first.persistent).toBe(true);
    await first.saveProfile(sampleProfile());
    await first.addActivity(activity(7));

    const second = await openStore(name);
    expect(await second.loadProfile()).toEqual(sampleProfile());
    expect((await second.listActivity()).map((a) => a.at)).toEqual([7]);
  });

  it('keeps only the most recent 500 activity records', async () => {
    const s = await freshDb();
    for (let i = 1; i <= 505; i++) await s.addActivity(activity(i));
    const all = await s.listActivity(1000);
    expect(all).toHaveLength(500);
    expect(all[0]!.at).toBe(505);
    expect(all[all.length - 1]!.at).toBe(6);
  });
});

describe('import validation — files are data, never trusted', () => {
  const valid = () => ({ app: 'misconception-x-ray', format: 1, exportedAt: 1, profile: sampleProfile(), activity: [activity(1)] });

  it('accepts a valid export', () => {
    expect(parseExport(JSON.stringify(valid())).profile).toEqual(sampleProfile());
  });

  it.each([
    ['not JSON', 'hello'],
    ['wrong app', JSON.stringify({ ...valid(), app: 'other' })],
    ['future format', JSON.stringify({ ...valid(), format: 99 })],
    ['negative counts', JSON.stringify({ ...valid(), profile: { version: 1, rules: { 'power-of-sum': { exhibited: -1, avoided: 0, events: [] } } } })],
    ['events not a list', JSON.stringify({ ...valid(), profile: { version: 1, rules: { 'power-of-sum': { exhibited: 1, avoided: 0, events: 'x' } } } })],
    ['bad activity', JSON.stringify({ ...valid(), activity: [{ at: 'yesterday' }] })],
  ])('rejects %s', (_, json) => {
    expect(() => parseExport(json)).toThrow();
  });

  it('drops unknown misconception ids (e.g. from a newer version) instead of failing', () => {
    const p = validateProfile({ version: 1, rules: { 'from-the-future': { exhibited: 1, avoided: 0, events: [] } } });
    expect(p.rules).toEqual({});
  });

  it('ignores extra fields such as scripts — only known fields are kept', () => {
    const json = JSON.stringify({ ...valid(), activity: [{ ...activity(1), html: '<script>alert(1)</script>' }] });
    expect(parseExport(json).activity[0]).toEqual(activity(1));
  });
});
