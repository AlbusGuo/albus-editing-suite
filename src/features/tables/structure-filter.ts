import { syntaxTree } from '@codemirror/language';
import { EditorState, type Transaction } from '@codemirror/state';
import { editorLivePreviewField } from 'obsidian';
import { readTable, type CellChange, type TableSource } from './source';
import { structureChanges } from './structure';
import type { EditingSuiteSettings } from '../../settings';

function sourceTables(tr: Transaction): TableSource[] {
	const doc = tr.startState.doc;
	const seen = new Set<number>();
	const tables: TableSource[] = [];
	tr.changes.iterChangedRanges((from, to) => {
		let start = doc.lineAt(from).number;
		let end = doc.lineAt(to).number;
		while (start > 1 && doc.line(start - 1).text.includes('|')) start--;
		while (end < doc.lines && doc.line(end + 1).text.includes('|')) end++;
		for (; start < end; start++) {
			if (seen.has(start) || !doc.line(start).text.includes('|')) continue;
			const separator = doc.line(start + 1);
			if (!separator.text.includes('-') || !separator.text.includes('|')) continue;
			const token = syntaxTree(tr.startState).resolveInner(separator.from + 1, 1);
			if (/codeblock|frontmatter|comment/i.test(token.name)) continue;
			const table = readTable(doc, start, end - start);
			if (table) { tables.push(table); seen.add(start); break; }
		}
	});
	return tables;
}

export function tableStructureFilter(visible: (state: EditorState) => TableSource[], options: () => EditingSuiteSettings) {
	return EditorState.transactionFilter.of(tr => {
		const settings = options();
		if (!tr.docChanged || !(settings.tableMerge || settings.tableResize) ||
			tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr;
		const doc = tr.startState.doc;
		const tables = tr.startState.field(editorLivePreviewField, false) === false ?
			sourceTables(tr) : visible(tr.startState);
		const changes: CellChange[] = [];
		for (const snapshot of tables) {
			if (snapshot.start + snapshot.rows.length > doc.lines) continue;
			const first = doc.line(snapshot.start), last = doc.line(snapshot.start + snapshot.rows.length);
			if (!tr.changes.touchesRange(first.from, last.to)) continue;
			const start = tr.newDoc.lineAt(tr.changes.mapPos(first.from, -1)).number;
			const end = tr.newDoc.lineAt(tr.changes.mapPos(last.to, 1)).number;
			// Most native keystrokes change only text/padding, not the number of rows or columns.
			if (end - start === snapshot.rows.length && start < tr.newDoc.lines &&
				tr.newDoc.line(start + 1).text === doc.line(snapshot.start + 1).text) continue;
			const old = readTable(doc, snapshot.start, snapshot.rows.length);
			const next = readTable(tr.newDoc, start, end - start);
			if (old && next) changes.push(...structureChanges(old, next, settings.tableResize, settings.tableMerge));
		}
		return changes.length ? [tr, { changes: changes.sort((a, b) => a.from - b.from), sequential: true }] : tr;
	});
}
