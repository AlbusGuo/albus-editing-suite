import type { EditingSuiteSettings } from '../../settings';
import type { Text } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { Component, editorInfoField, Menu, type Plugin } from 'obsidian';
import { TablePresentation } from './presentation';
import { tableStructureFilter } from './structure-filter';
import { installTableNavigation } from './navigation';
import { NativeTableWidths, type NativeTableWidget } from './native-widths';
import { TableResize } from './resize';
import { legacyChanges, mergeChanges, overlaps, readTable, separatorChange, type Region, type TableSource } from './source';

interface Entry {
	display: TablePresentation;
	source: TableSource;
}

function nativeTable(target: EventTarget | null): HTMLTableElement | null {
	if (!(target && 'closest' in target)) return null;
	const table = (target as Element).closest('table');
	return table?.closest('.cm-table-widget') && !table.parentElement?.closest('table') ? table : null;
}

function selection(table: HTMLTableElement, cell: HTMLTableCellElement): Region | null {
	const selected = Array.from(table.querySelectorAll<HTMLTableCellElement>('td.is-selected, th.is-selected'));
	if (!selected.includes(cell)) return null;
	const rows = selected.map(item => (item.parentElement as HTMLTableRowElement).rowIndex);
	const cols = selected.map(item => item.cellIndex);
	const row = Math.min(...rows), col = Math.min(...cols);
	const height = Math.max(...rows) - row + 1, width = Math.max(...cols) - col + 1;
	if (height * width !== selected.length || selected.length < 2 || (row === 0 && height > 1)) return null;
	return { row, col, height, width };
}

export function tableEditor(plugin: Plugin, fullWidth: () => boolean, options: () => EditingSuiteSettings, listeners: Set<() => void>, refreshReading: (path: string, doc: Text) => void) {
	const views = new Map<EditorView, () => Iterable<Entry>>();
	const structure = tableStructureFilter(state => {
		for (const [view, entries] of views) {
			if (view.state === state) return Array.from(entries(), entry => entry.source);
		}
		return [];
	}, options);
	return [structure, ViewPlugin.fromClass(class {
		private owner = new Component();
		private entries = new Map<HTMLTableElement, Entry>();
		private widths = new NativeTableWidths();
		private resize: TableResize;
		private frame?: number;

		constructor(private view: EditorView) {
			this.owner.load();
			views.set(view, () => this.entries.values());
			this.owner.register(() => views.delete(view));
			installTableNavigation(this.owner, view);
			const refresh = () => {
				if (!options().tableResize) this.resize?.hover();
				this.schedule();
			};
			listeners.add(refresh);
			this.owner.register(() => listeners.delete(refresh));
			this.resize = this.owner.addChild(new TableResize(fullWidth, () => this.schedule()));
			const root = view.contentDOM;
			const observer = new MutationObserver(records => {
				if ((options().tableResize || options().tableMerge) && records.some(record => (record.target as HTMLElement).closest?.('.cm-table-widget') &&
					!(record.target as HTMLElement).closest?.('.aes-merged-content'))) this.schedule();
			});
			observer.observe(root, { childList: true, subtree: true });
			this.owner.register(() => observer.disconnect());
			this.owner.registerDomEvent(root, 'contextmenu', event => this.menu(event));
			this.owner.registerDomEvent(root, 'pointermove', event => {
				if (!options().tableResize) return;
				const table = nativeTable(event.target);
				this.resize.hover(event, table && this.entries.has(table) ? table : undefined);
			});
			this.owner.registerDomEvent(root, 'pointerleave', () => this.resize.hover());
			this.owner.registerDomEvent(view.scrollDOM, 'scroll', () => this.resize.hover(), { passive: true });
			this.owner.registerDomEvent(root, 'pointerdown', event => {
				const table = nativeTable(event.target);
				const entry = table && this.entries.get(table);
				if (!table || !entry) return;
				const source = this.resolve(table);
				if (!source) return;
				const changes = legacyChanges(source, options().tableResize, options().tableMerge);
				if (changes.length) view.dispatch({ changes, userEvent: 'input.table' });
				const doc = view.state.doc;
				if (options().tableResize) this.resize.start(event, entry.display, source, options().tableCentered, counts => {
					if (!options().tableResize || doc !== view.state.doc) return;
					const source = this.resolve(table);
					if (!source) return;
					view.dispatch({ changes: separatorChange(source, counts), userEvent: 'input.resize' });
					const file = view.state.field(editorInfoField, false)?.file;
					if (file) refreshReading(file.path, view.state.doc);
				});
			}, true);
			this.schedule();
		}

		private resolve(table: HTMLTableElement): TableSource | null {
			const widget = table.closest('.cm-table-widget');
			if (!widget || widget.closest('.cm-content') !== this.view.contentDOM) return null;
			const doc = this.view.state.doc;
			const start = doc.lineAt(this.view.posAtDOM(widget)).number;
			return readTable(doc, start, table.rows.length, table.rows[0]?.cells.length ?? 0);
		}

		private menu(event: MouseEvent): void {
			if (!options().tableMerge) return;
			const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>('th, td');
			const table = nativeTable(cell);
			if (!cell || !table) return;
			const source = this.resolve(table);
			if (!source) return;
			const point = { row: (cell.parentElement as HTMLTableRowElement).rowIndex, col: cell.cellIndex, height: 1, width: 1 };
			const existing = source.regions.find(region => overlaps(region, point));
			const region = existing ?? selection(table, cell);
			if (!region || (!existing && source.regions.some(other => overlaps(region, other)))) return;
			const change = mergeChanges(source, region, Boolean(existing));
			if (!change.length) return;
			const doc = this.view.state.doc;
			Menu.forEvent(event).addItem(item => item.setTitle(existing ? '拆分单元格' : '合并单元格')
				.setIcon(existing ? 'columns-3' : 'combine').onClick(() => {
					if (options().tableMerge && table.isConnected && this.view.state.doc === doc) {
						this.view.dispatch({ changes: change, userEvent: 'input.table' });
					}
				}));
		}

		private schedule(): void {
			if (this.frame !== undefined) return;
			this.frame = this.view.dom.win.requestAnimationFrame(() => {
				this.frame = undefined;
				if (this.resize.dragging) return;
				const path = this.view.state.field(editorInfoField, false)?.file?.path ?? '';
				const previous = this.entries;
				this.entries = new Map();
				const activeWidgets = new Set<NativeTableWidget>();
				const enabled = options().tableResize || options().tableMerge;
				const tables = enabled ? Array.from(this.view.contentDOM.querySelectorAll<HTMLTableElement>('.cm-table-widget table')) : [];
				for (const table of tables) {
					if (nativeTable(table) !== table) continue;
					const source = this.resolve(table);
					if (!source) continue;
					if (options().tableResize) {
						const widget = this.widths.update(table, source);
						if (widget) activeWidgets.add(widget);
					}
					const display = previous.get(table)?.display ??
						this.owner.addChild(new TablePresentation(table, plugin.app, path));
					previous.delete(table);
					display.refresh(source, options());
					this.entries.set(table, { source, display });
				}
				this.widths.prune(activeWidgets);
				for (const entry of previous.values()) this.owner.removeChild(entry.display);
			});
		}

		update(update: ViewUpdate): void {
			if ((options().tableResize || options().tableMerge) &&
				(update.docChanged || update.viewportChanged || update.geometryChanged)) this.schedule();
		}


		destroy(): void {
			if (this.frame !== undefined) this.view.dom.win.cancelAnimationFrame(this.frame);
			this.entries.clear();
			this.widths.prune(new Set());
			this.owner.unload();
		}
	})];
}
