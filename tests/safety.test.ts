import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanHazards, effectiveStatus, mergeHazards } from '../src/lib/safety.ts';

const cats = (note: string) => scanHazards(note).map((f) => f.category);

test('flags the gas smell the on-device model marked as resolved', () => {
  const note =
    'boiler in basement, pressure low 0.4 bar, replaced 1 pressure relief valve, works now. smell of gas near meter?? told owner to call gas co.';
  assert.deepEqual(cats(note), ['gas']);
});

test('negation directly before the hazard suppresses it', () => {
  assert.deepEqual(cats('Checked meter, no smell of gas. Pressure fine.'), []);
  assert.deepEqual(cats('Socket not sparking anymore after tightening.'), []);
});

test('negation does not leak across punctuation or unrelated words', () => {
  assert.deepEqual(cats('Customer reported no heating, smell of gas near meter'), ['gas']);
  assert.deepEqual(cats('no heating and gas smell in hallway'), ['gas']);
});

test('routine boiler vocabulary is not a hazard', () => {
  assert.deepEqual(cats('Replaced spark electrode, boiler fires first time. CO reading 4ppm, CO alarm fitted and tested.'), []);
});

test('detects several categories once each', () => {
  const found = cats('Exposed wiring behind panel, water on the breaker, carbon monoxide alarm going off. Exposed wires again.');
  assert.deepEqual(found.toSorted(), ['carbon_monoxide', 'electrical', 'water_electrical']);
});

test('evidence quotes the triggering phrase', () => {
  const [flag] = scanHazards('All good otherwise but there is a burning smell from the fan motor today');
  assert.equal(flag?.category, 'fire');
  assert.match(flag?.evidence ?? '', /burning smell/);
});

test('open hazard forces unsafe status over the model', () => {
  const hazards = scanHazards('smell of gas near meter');
  assert.deepEqual(effectiveStatus('resolved', hazards), { status: 'unsafe', overridden: true });
});

test('handled hazard still blocks a plain resolved status', () => {
  const hazards = scanHazards('smell of gas near meter').map((h) => ({ ...h, resolution: 'reported_to_utility' as const }));
  assert.deepEqual(effectiveStatus('resolved', hazards), { status: 'needs_follow_up', overridden: true });
});

test('false alarm restores the model status', () => {
  const hazards = scanHazards('smell of gas near meter').map((h) => ({ ...h, resolution: 'false_alarm' as const }));
  assert.deepEqual(effectiveStatus('resolved', hazards), { status: 'resolved', overridden: false });
});

test('model hazards already covered by rules are not duplicated; resolutions survive re-runs', () => {
  const rules = scanHazards('smell of gas near meter');
  const first = mergeHazards(rules, ['Possible gas leak near meter', 'Loose handrail on basement stairs'], []);
  assert.equal(first.length, 2);
  const resolved = first.map((h) => ({ ...h, resolution: 'made_safe' as const }));
  const again = mergeHazards(rules, ['Possible gas leak near meter', 'Loose handrail on basement stairs'], resolved);
  assert.ok(again.every((h) => h.resolution === 'made_safe'));
});

test('CO alarm with words in between and high CO readings are caught by rules', () => {
  const cats = (n: string) => scanHazards(n).map((f) => f.category);
  assert.deepEqual(cats('CO alarm in garage going off when we arrived'), ['carbon_monoxide']);
  assert.deepEqual(cats('flue gas analyser: CO 120 ppm at the hood'), ['carbon_monoxide']);
  assert.deepEqual(cats('CO 4 ppm in room, normal'), []);
  assert.deepEqual(cats('fitted new CO alarm in hallway, tested ok'), []);
});

test('damaged flues are caught, routine flue checks are not', () => {
  const cats = (n: string) => scanHazards(n).map((f) => f.category);
  assert.deepEqual(cats('flue looks corroded at the draft hood'), ['flue']);
  assert.deepEqual(cats('found a cracked flue in the loft'), ['flue']);
  assert.deepEqual(cats('flue checked, terminal clear, spillage test passed'), []);
});

test('model hazards outside the rules get a sensible category, never a wrong default', async () => {
  const { classifyHazardText, mergeHazards } = await import('../src/lib/safety.ts');
  assert.equal(classifyHazardText('Chimney liner partly collapsed'), 'flue');
  assert.equal(classifyHazardText('Loose handrail on basement stairs'), 'other');
  assert.equal(classifyHazardText('Gasket worn on pump'), 'other');
  const merged = mergeHazards([], ['Loose handrail on basement stairs'], []);
  assert.equal(merged[0].category, 'other');
});

test('a broken Remote Config pattern is skipped instead of breaking the scan', () => {
  const rules = [{ category: 'gas' as const, patterns: ['(unclosed', 'x*', 'smell of gas'] }];
  assert.deepEqual(scanHazards('there is a smell of gas', rules).map((f) => f.category), ['gas']);
});

test('UK and everyday wording for hazards is caught', () => {
  const cat = (n: string) => scanHazards(n).map((f) => f.category);
  const cases: [string, string][] = [
    ['smelt gas by the meter', 'gas'],
    ['strong odour of gas in the hall', 'gas'],
    ['rotten egg smell in kitchen', 'gas'],
    ['customer said fumes made her dizzy', 'carbon_monoxide'],
    ['bare wires behind the socket', 'electrical'],
    ['socket sparking when plug inserted', 'electrical'],
    ['water dripping on consumer unit from bath', 'water_electrical'],
    ['water leaking onto fuse box', 'water_electrical'],
    ['flue pipe came apart in loft', 'flue'],
    ['no gas smell now but smelt gas earlier', 'gas'],
  ];
  for (const [note, expected] of cases) assert.ok(cat(note).includes(expected as never), `${note} -> ${cat(note).join(',')}`);
});

test('routine notes still raise nothing', () => {
  for (const n of ['replaced spark electrode, flame good', 'checked fuse box labels', 'flue checked and clear', 'fitted new CO alarm in hallway']) {
    assert.deepEqual(scanHazards(n), [], n);
  }
});
