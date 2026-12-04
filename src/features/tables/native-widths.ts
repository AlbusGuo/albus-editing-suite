import type { TableSource } from './source';

export interface NativeTableWidget {
	tableEl: HTMLTableElement;
	rows: object[][];
	makeAlignmentRow: (this: NativeTableWidget, first: number, last: number) => string;
}

interface WidthBinding {
	headers: Map<object, number>;
	counts: number[];
	restore(): void;
}

// Obsidian uses the generated separator's length to update its private cell offsets.
// Preserve widths here so both the native cell editor and the outer document see the same change.
export class NativeTableWidths {
	private bindings = new Map<NativeTableWidget, WidthBinding>();

	update(table: HTMLTableElement, source: Pick<TableSource, 'counts' | 'sized'>): NativeTableWidget | undefined {
		const element = table.closest<Element & {
			cmTile?: { widget?: NativeTableWidget };
			cmView?: { widget?: NativeTableWidget };
		}>('.cm-table-widget');
		const widget = element?.cmTile?.widget ?? element?.cmView?.widget;
		if (!source.sized || widget?.tableEl !== table || typeof widget.makeAlignmentRow !== 'function') return;
		let binding = this.bindings.get(widget);
		if (!binding) {
			const original = widget.makeAlignmentRow;
			const own = Object.prototype.hasOwnProperty.call(widget, 'makeAlignmentRow');
			const state: WidthBinding = { counts: [], headers: new Map(), restore: () => {
				if (widget.makeAlignmentRow !== render) return;
				if (own) widget.makeAlignmentRow = original;
				else Reflect.deleteProperty(widget, 'makeAlignmentRow');
			} };
			const render = function (this: NativeTableWidget, first: number, last: number) {
				let col = first;
				const headers = this.rows[0] ?? [];
				return original.call(this, first, last).replace(/-+/gu, dashes => {
					const key = headers[col];
					const count = key && state.headers.get(key);
					const fallback = headers.length === state.counts.length ? state.counts[col] : undefined;
					col++;
					return '-'.repeat(count ?? fallback ?? Math.max(6, dashes.length));
				});
			};
			widget.makeAlignmentRow = render;
			this.bindings.set(widget, binding = state);
		}
		binding.counts = source.counts;
		binding.headers = new Map((widget.rows[0] ?? []).map((header, i) => [header, source.counts[i]!]));
		return widget;
	}

	prune(active: Set<NativeTableWidget>): void {
		for (const [widget, binding] of this.bindings) {
			if (!active.has(widget)) {
				binding.restore();
				this.bindings.delete(widget);
			}
		}
	}
}
