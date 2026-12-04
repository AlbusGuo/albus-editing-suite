import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { editorInfoField, type Component } from 'obsidian';

interface NativeTable {
	tableEl: HTMLTableElement;
	setCellFocus(row: number, col: number, select: (view: EditorView) => EditorSelection): void;
	insertRow(row: number, col: number): void;
}

export function installTableNavigation(owner: Component, view: EditorView): void {
	owner.registerDomEvent(view.contentDOM, 'keydown', event => {
		if (event.key !== 'Tab' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
		const cell = (event.target as Element).closest<HTMLTableCellElement>('td,th');
		const table = cell?.closest('table');
		if (!cell || !table?.querySelector('.aes-covered-cell')) return;
		const info = view.state.field(editorInfoField, false) as {
			editMode?: { tableCell?: { table?: NativeTable } };
		} | undefined;
		const native = info?.editMode?.tableCell?.table;
		if (native?.tableEl !== table || typeof native.setCellFocus !== 'function' || typeof native.insertRow !== 'function') return;
		const cells = Array.from(table.rows).flatMap(row => Array.from(row.cells));
		const step = event.shiftKey ? -1 : 1;
		let index = cells.indexOf(cell) + step;
		if (!cells[index]?.hasClass('aes-covered-cell')) return;
		do { index += step; } while (cells[index]?.hasClass('aes-covered-cell'));
		event.preventDefault();
		event.stopPropagation();
		const destination = cells[index];
		if (destination) {
			native.setCellFocus((destination.parentElement as HTMLTableRowElement).rowIndex, destination.cellIndex,
				editor => EditorSelection.single(0, editor.state.doc.length));
		} else {
			native.insertRow(event.shiftKey ? 0 : table.rows.length,
				event.shiftKey ? table.rows[0]!.cells.length - 1 : 0);
		}
	}, true);
}
