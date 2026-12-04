import type { Text } from '@codemirror/state';

export const DASH_PIXELS = 8;
const OLD_WIDTH_MARK = '<!--aes-width-->';
const SPAN_MARK = /^<!--aes-span:(\d+)x(\d+):(\d+(?:\.\d+)*)-->$/u;
const MERGE_MARK = /<!--aes-merge:(\d+)x(\d+)-->(?=\s*(?:<!--aes-width-->)?\s*$)/gu;

export interface Region {
	row: number;
	col: number;
	height: number;
	width: number;
	parts?: number[];
}

export interface Cell {
	text: string;
	end: number;
}

export interface TableSource {
	start: number;
	separator: string;
	separatorFrom: number;
	counts: number[];
	sized: boolean;
	rows: Cell[][];
	rowEnds: { end: number; closed: boolean }[];
	regions: Region[];
}

function cells(line: string, from: number): Cell[] {
	// Ignore callout/blockquote prefixes and optional outer pipes.
	let start = /^(?:[ \t]*>[ \t]?)*[ \t]*\|?/u.exec(line)![0].length;
	const result: Cell[] = [];
	let escaped = false;
	for (let i = start; i <= line.length; i++) {
		const char = line[i];
		if (i === line.length || (char === '|' && !escaped)) {
			if (i < line.length || line.slice(start).trim() || !result.length) {
				result.push({ text: line.slice(start, i), end: from + i });
			}
			start = i + 1;
		}
		escaped = char === '\\' && !escaped;
	}
	return result;
}

export function overlaps(a: Region, b: Region): boolean {
	return a.row < b.row + b.height && b.row < a.row + a.height &&
		a.col < b.col + b.width && b.col < a.col + a.width;
}

export function readTable(doc: Text, start: number, height: number, width?: number): TableSource | null {
	if (height < 1 || start < 1 || start + height > doc.lines) return null;
	const separator = doc.line(start + 1);
	const parts = cells(separator.text, separator.from);
	width ??= parts.length;
	if (!width || parts.length !== width || parts.some(cell => !/^:?-+:?$/u.test(cell.text.trim()))) return null;
	const counts = parts.map(cell => cell.text.match(/-+/u)![0].length);
	const rows: Cell[][] = [];
	const rowEnds: TableSource['rowEnds'] = [];
	const regions: Region[] = [];
	for (let row = 0; row < height; row++) {
		const line = doc.line(start + row + (row ? 1 : 0));
		if (!line.text.includes('|') && width > 1) return null;
		const values = cells(line.text, line.from);
		if (values.length > width) return null;
		rows.push(values);
		const body = line.text.trimEnd();
		rowEnds.push({ end: line.from + body.length, closed: values[values.length - 1]?.end === line.from + body.length - 1 && body.endsWith('|') });
		values.forEach((cell, col) => {
			const span = SPAN_MARK.exec(cell.text.trim());
			if (span) {
				const height = Number(span[1]), width = Number(span[2]);
				const region = { row: row - height + 1, col: col - width + 1, height, width,
					parts: span[3]!.split('.').map(Number) };
				if (height > 0 && width > 0 && region.row >= 0 && region.col >= 0 &&
					(region.row > 0 || height === 1) && height * width > 1 &&
					height * width === region.parts.length && !regions.some(other => overlaps(region, other)) &&
					rows.slice(region.row, row + 1).every((values, dr) =>
						values.slice(region.col, col + 1).every((value, dc) =>
							(!dr && !dc) || value === cell || !value.text.trim()))) {
					regions.push(region);
				}
			}
			for (const match of cell.text.matchAll(MERGE_MARK)) {
				const region = { row, col, height: Number(match[1]), width: Number(match[2]) };
				if (region.height < 1 || region.width < 1 || region.height * region.width < 2 ||
					(!row && region.height > 1) || row + region.height > height ||
					col + region.width > parts.length || regions.some(other => overlaps(region, other))) continue;
				regions.push(region);
			}
		});
	}
	return {
		start, rows, rowEnds, regions, separator: separator.text, separatorFrom: separator.from,
		sized: hasExplicitWidths(counts),
		counts,
	};
}

export function visibleText(cell: Cell | undefined): string {
	return (cell?.text ?? '').replace(OLD_WIDTH_MARK, '').replace(MERGE_MARK, '').trim();
}

export function hasExplicitWidths(counts: number[]): boolean {
	return counts.some(count => count > 3 || count !== counts[0]);
}

// Round cumulative edges so rounding individual columns cannot inflate the table.
export function initialDashCounts(widths: number[]): number[] {
	const total = widths.reduce((sum, width) => sum + width, 0);
	const budget = Math.max(3 * widths.length, Math.round(total / DASH_PIXELS));
	let pixels = 0, allocated = 0;
	return widths.map((width, i) => {
		pixels += width;
		const remaining = 3 * (widths.length - i - 1);
		const end = Math.min(budget - remaining, Math.max(allocated + 3, Math.round(budget * pixels / total)));
		const count = end - allocated;
		allocated = end;
		return count;
	});
}

export function separatorChange(source: TableSource, counts: number[]) {
	let column = 0;
	return { from: source.separatorFrom, to: source.separatorFrom + source.separator.length,
		insert: source.separator.replace(/-+/gu, () => '-'.repeat(counts[column++]!)) };
}

export interface CellChange { from: number; to: number; insert: string }

export function replaceValue(cell: Cell, value: string): CellChange {
	const raw = cell.text.trim();
	const start = raw ? cell.end - cell.text.trimStart().length :
		cell.end - cell.text.length + Math.min(1, cell.text.length);
	return { from: start, to: start + raw.length, insert: value };
}

export function mergeChanges(source: TableSource, region: Region, split: boolean): CellChange[] {
	const cells: Cell[] = [];
	for (let r = region.row; r < region.row + region.height; r++) {
		for (let c = region.col; c < region.col + region.width; c++) {
			const cell = source.rows[r]?.[c];
			cells.push(cell ?? { text: '', end: source.rowEnds[r]!.end });
		}
	}
	const anchor = cells[0]!;
	if (split && !region.parts) {
		return [replaceValue(anchor, anchor.text.trim().replace(
			'<!--aes-merge:' + region.height + 'x' + region.width + '-->', ''))];
	}
	let values: string[];
	if (split && region.parts) {
		const lines = anchor.text.trim().split('<br>');
		const last = region.parts.reduce((index, count, i) => count ? i : index, 0);
		values = region.parts.map((length, i) =>
			lines.splice(0, i === last ? lines.length : length).join('<br>'));
	} else {
		values = cells.map(cell => {
			const i = region.row === 0 ? legacyWidthIndex(cell) : -1;
			const text = i < 0 ? cell.text : cell.text.slice(0, i) + cell.text.slice(i + OLD_WIDTH_MARK.length);
			return text.trim();
		});
		if (!region.parts && source.regions.includes(region)) {
			values[0] = values[0]!.replace('<!--aes-merge:' + region.height + 'x' + region.width + '-->', '').trim();
		}
		const parts = values.map(text => text ? text.split('<br>').length : 0);
		const merged = values.filter(Boolean).join('<br>');
		values.fill('');
		values[0] = merged;
		values[values.length - 1] = '<!--aes-span:' + region.height + 'x' + region.width + ':' + parts.join('.') + '-->';
	}
	const changes: CellChange[] = [];
	for (let dr = 0; dr < region.height; dr++) {
		const row = region.row + dr;
		const existing = source.rows[row]!;
		const extra: string[] = [];
		for (let col = Math.min(existing.length, region.col); col < region.col + region.width; col++) {
			const value = col < region.col ? '' : values[dr * region.width + col - region.col]!;
			const cell = existing[col];
			if (!cell) extra.push(value);
			else if (cell.text.trim() !== value) changes.push(replaceValue(cell, value));
		}
		if (extra.length) {
			const { end, closed } = source.rowEnds[row]!;
			changes.push({ from: end, to: end, insert: (closed ? '' : ' |') + ' ' + extra.join(' | ') + ' |' });
		}
	}
	return changes;
}

function legacyWidthIndex(cell: Cell): number {
	const i = cell.text.lastIndexOf(OLD_WIDTH_MARK);
	if (i < 0) return -1;
	const suffix = cell.text.slice(i + OLD_WIDTH_MARK.length).trim();
	return /^(?:<!--aes-merge:\d+x\d+-->)?$/u.test(suffix) ? i : -1;
}

// Upgrade only the table being interacted with. Ordinary notes and read-only views stay untouched.
export function legacyChanges(source: TableSource, resize: boolean, merge: boolean): CellChange[] {
	const changes = merge ? source.regions.filter(region => !region.parts)
		.flatMap(region => mergeChanges(source, region, false)) : [];
	if (resize) {
		for (const cell of source.rows[0] ?? []) {
			const index = legacyWidthIndex(cell);
			if (index < 0) continue;
			const from = cell.end - cell.text.length + index;
			const handled = changes.some(change => change.from <= from && change.to >= from + OLD_WIDTH_MARK.length);
			if (!handled) changes.push({ from, to: from + OLD_WIDTH_MARK.length, insert: '' });
		}
	}
	return changes.sort((a, b) => a.from - b.from);
}
