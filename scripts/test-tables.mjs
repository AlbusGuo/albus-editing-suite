import assert from 'node:assert/strict';
import process from 'node:process';
import { Text, ChangeSet } from '@codemirror/state';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { readTable, mergeChanges, initialDashCounts, separatorChange } = await jiti.import('../src/features/tables/source.ts');
const { structureChanges } = await jiti.import('../src/features/tables/structure.ts');
const apply = (doc, changes) => ChangeSet.of(changes, doc.length).apply(doc);
function read(doc) {
	const source = readTable(doc, 1, doc.lines - 1);
	assert.ok(source);
	return source;
}
const doc = Text.of(['| H1 | H2 |', '| :------------ | -------------: |', '| A |', '| B | D |']);
const sized = read(apply(doc, separatorChange(read(doc), initialDashCounts([100, 100]))));
assert.equal(sized.counts.reduce((a, b) => a + b, 0), 25);
assert.match(sized.separator, /^\| :-+ \| -+: \|$/u);

for (const row of ['| A |', 'A | B', '| A |   ']) {
	const ragged = Text.of(['| H1 | H2 | H3 |', '| --- | --- | --- |', row, '| B | D | E |']);
	const region = { row: 1, col: 0, width: 3, height: 1 };
	const merged = apply(ragged, mergeChanges(read(ragged), region, false));
	const source = read(merged);
	assert.equal(source.regions.length, 1);
	const restored = read(apply(merged, mergeChanges(source, source.regions[0], true)));
	assert.deepEqual(restored.rows[1].map(c => c.text.trim()), row === 'A | B' ? ['A', 'B', ''] : ['A', '', '']);
}

const original = apply(doc, mergeChanges(read(doc), { row: 1, col: 0, width: 1, height: 2 }, false));
const inserted = Text.of([...original.toString().split('\n').slice(0, 3), '| | |', original.line(4).text]);
const expanded = apply(inserted, structureChanges(read(original), read(inserted), true, true));
assert.deepEqual(read(expanded).regions[0], { row: 1, col: 0, width: 1, height: 3, parts: [1, 0, 1] });
const shrunk = Text.of(expanded.toString().split('\n').filter((_, i) => i !== 2));
const recovered = read(apply(shrunk, structureChanges(read(expanded), read(shrunk), true, true)));
assert.equal(recovered.rows[1][0].text.trim(), 'A<br>B');
assert.deepEqual(recovered.regions[0].parts, [1, 1]);

const changed = Text.of(['| H1 | new | H2 |', '| :--- | --- | ---: |', '| A | | |', '| B | | D |']);
const resized = read(apply(changed, structureChanges(read(doc), read(changed), true, true)));
assert.deepEqual(resized.counts, [12, 6, 13]);
process.stdout.write('Table regression checks passed.\n');
