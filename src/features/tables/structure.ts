import type { TableSource, CellChange, Region } from './source';
import { replaceValue, separatorChange } from './source';

// Map positions across one contiguous native row/column insertion or deletion.
// Compare whole rows/columns so duplicate header names do not conflate columns.
function axisMap(before: string[], after: string[]): number[] | null {
	const delta = after.length - before.length;
	const short = delta > 0 ? before : after;
	const long = delta > 0 ? after : before;
	let at = 0;
	while (at < short.length && short[at] === long[at]) at++;
	const count = Math.abs(delta);
	for (let i = at; i < short.length; i++) if (short[i] !== long[i + count]) return null;
	return before.map((_, i) => {
		if (i < at) return i;
		return delta < 0 && i < at + count ? -1 : i + delta;
	});
}

function axisKeys(source: TableSource, columns: boolean): string[] {
	const matrix = source.rows.map(row =>
		source.counts.map((_, col) => row[col]?.text.trim() ?? ''));
	return columns ? source.counts.map((_, col) => JSON.stringify(matrix.map(row => row[col]))) :
		matrix.map(row => JSON.stringify(row));
}

function remapRegion(old: TableSource, next: TableSource, region: Region, rows: number[], cols: number[]): CellChange[] {
	const parts = region.parts;
	if (!parts) return [];
	const mappedRows = rows.slice(region.row, region.row + region.height).filter(i => i >= 0);
	const mappedCols = cols.slice(region.col, region.col + region.width).filter(i => i >= 0);
	if (!mappedRows.length || !mappedCols.length) return [];
	const top = mappedRows[0]!, left = mappedCols[0]!;
	const height = mappedRows[mappedRows.length - 1]! - top + 1;
	const width = mappedCols[mappedCols.length - 1]! - left + 1;
	if (height === region.height && width === region.width &&
		mappedRows.length === height && mappedCols.length === width) return [];

	const anchor = old.rows[region.row]![region.col]!.text.trim();
	const lines = anchor.split('<br>');
	const lastPopulated = parts.reduce((last, n, i) => n ? i : last, 0);
	const values = Array<string>(height * width).fill('');
	const retained: string[] = [];
	let last = 0;
	for (let i = 0; i < parts.length; i++) {
		const value = lines.splice(0, i === lastPopulated ? lines.length : parts[i]!).join('<br>');
		if (value) retained.push(value);
		const r = rows[region.row + Math.floor(i / region.width)]!;
		const c = cols[region.col + i % region.width]!;
		if (r >= 0 && c >= 0) {
			last = (r - top) * width + c - left;
			values[last] = retained.splice(0).join('<br>');
		}
	}
	if (retained.length) values[last] = [values[last], ...retained].filter(Boolean).join('<br>');
	const existingRows = new Set(mappedRows), existingCols = new Set(mappedCols);
	for (let i = 0; i < values.length; i++) {
		const r = top + Math.floor(i / width), c = left + i % width;
		if (!existingRows.has(r) || !existingCols.has(c)) values[i] = next.rows[r]?.[c]?.text.trim() ?? '';
	}
	const counts = values.map(v => v ? v.split('<br>').length : 0);
	const content = values.filter(Boolean).join('<br>');
	values.fill('');
	values[0] = content;
	if (values.length > 1) values[values.length - 1] = '<!--aes-span:' + height + 'x' + width + ':' + counts.join('.') + '-->';
	return values.flatMap((value, i) => {
		const cell = next.rows[top + Math.floor(i / width)]?.[left + i % width];
		return cell && cell.text.trim() !== value ? [replaceValue(cell, value)] : [];
	});
}

export function structureChanges(old: TableSource, next: TableSource, resize: boolean, merge: boolean): CellChange[] {
	const columns = old.counts.length !== next.counts.length;
	if (columns === (old.rows.length !== next.rows.length)) return [];
	const map = axisMap(axisKeys(old, columns), axisKeys(next, columns));
	if (!map) return [];
	const changes: CellChange[] = [];
	if (resize && old.sized) {
		const counts = columns ? next.counts.map(n => Math.max(6, n)) : old.counts.slice();
		if (columns) map.forEach((to, from) => { if (to >= 0) counts[to] = old.counts[from]!; });
		if (counts.some((n, i) => n !== next.counts[i])) changes.push(separatorChange(next, counts));
	}
	if (merge) {
		const rows = columns ? old.rows.map((_, i) => i) : map;
		const cols = columns ? map : old.counts.map((_, i) => i);
		for (const region of old.regions) changes.push(...remapRegion(old, next, region, rows, cols));
	}
	return changes.sort((a, b) => a.from - b.from);
}
