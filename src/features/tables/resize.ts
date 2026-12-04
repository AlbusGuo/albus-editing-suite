import { Component } from 'obsidian';
import type { TablePresentation } from './presentation';
import { DASH_PIXELS, initialDashCounts, type TableSource } from './source';

const MIN_WIDTH = 48;
type Commit = (counts: number[]) => void;

function measureColumns(table: HTMLTableElement): number[] {
	const first = table.rows[0];
	if (!first) return [];
	const count = first.cells.length;
	const bounds = table.getBoundingClientRect();
	const edges = Array<number>(count + 1).fill(NaN);
	edges[0] = bounds.left;
	edges[count] = bounds.right;
	for (const row of Array.from(table.rows)) {
		Array.from(row.cells).forEach((cell, index) => {
			if (!cell.hasClass('aes-covered-cell') && cell.getBoundingClientRect().width) {
				const rect = cell.getBoundingClientRect();
				edges[index] = rect.left;
				edges[index + cell.colSpan] = rect.right;
			}
		});
		if (edges.every(Number.isFinite)) break;
	}
	// A boundary may be covered by a merge in every row.
	let left = 0;
	for (let right = 1; right <= count; right++) {
		if (!Number.isFinite(edges[right])) continue;
		const step = (edges[right]! - edges[left]!) / (right - left);
		for (let i = left + 1; i < right; i++) edges[i] = edges[left]! + step * (i - left);
		left = right;
	}
	return edges.slice(1).map((edge, i) => edge - edges[i]!);
}

export class TableResize extends Component {
	private active?: Component;
	private indicator?: HTMLElement;
	private hovered?: HTMLTableElement;
	constructor(private fullWidth: () => boolean, private refresh: () => void) { super(); }

	hit(event: PointerEvent, table: HTMLTableElement) {
		const cell = (event.target as Element | null)?.closest<HTMLTableCellElement>('th, td');
		const widths = measureColumns(table);
		let x = table.getBoundingClientRect().left;
		for (let i = 0; i < widths.length; i++) {
			x += widths[i]!;
			if (cell && cell.colSpan > 1 && i >= cell.cellIndex && i < cell.cellIndex + cell.colSpan - 1) continue;
			if (Math.abs(event.clientX - x) <= (event.pointerType === 'touch' ? 8 : 4) &&
				(i < widths.length - 1 || !this.fullWidth())) return { index: i, widths, x };
		}
		return null;
	}

	hover(event?: PointerEvent, table?: HTMLTableElement): void {
		if (this.active) return;
		const edge = event && table ? this.hit(event, table) : null;
		if (!edge || !table) { this.hide(); return; }
		if (this.hovered !== table) {
			this.hide();
			this.hovered = table;
			table.addClass('aes-table-edge');
		}
		if (!this.indicator) this.indicator = table.ownerDocument.body.createDiv({ cls: 'aes-table-guide' });
		const rect = table.getBoundingClientRect();
		this.indicator.setCssProps({ '--aes-guide-x': edge.x + 'px', '--aes-guide-y': rect.top + 'px',
			'--aes-guide-height': rect.height + 'px' });
	}

	start(event: PointerEvent, display: TablePresentation, source: TableSource, centered: boolean, commit: Commit): boolean {
		if (this.active || event.button !== 0) return false;
		const table = display.table;
		const edge = this.hit(event, table);
		if (!edge) return false;
		event.preventDefault();
		event.stopPropagation();
		this.hide();
		const session = this.active = this.addChild(new Component());
		const doc = table.ownerDocument;
		const origin = table.getBoundingClientRect();
		const widget = table.closest<HTMLElement>('.cm-table-widget');
		const content = widget?.parentElement;
		const available = content ? content.clientWidth -
			parseFloat(content.win.getComputedStyle(content).paddingLeft || '0') -
			parseFloat(content.win.getComputedStyle(content).paddingRight || '0') : origin.width;
		const { index, widths } = edge;
		const left = widths[index]!, right = widths[index + 1];
		const savedWidth = source.counts.reduce((sum, count) => sum + count * DASH_PIXELS, 0);
		const clipped = right === undefined && savedWidth > origin.width + 1;
		const initial = source.sized && !clipped ? source.counts : initialDashCounts(widths);
		const step = right === undefined ? DASH_PIXELS :
			(left + right) / (initial[index]! + initial[index + 1]!);
		const maxSteps = Math.max(0, right === undefined ?
			Math.floor(available / step) - initial.reduce((a, b) => a + b, 0) :
			Math.min(initial[index + 1]! - 1, Math.floor((right - MIN_WIDTH) / step)));
		const minSteps = Math.min(0, Math.max(1 - initial[index]!, Math.ceil((MIN_WIDTH - left) / step)));
		let appliedSteps = 0;
		let preview = initial;
		table.addClass('aes-dragging-table');
		const update = (next: PointerEvent) => {
			// A centered table grows on both sides of its center.
			const dx = (next.clientX - event.clientX) * (right === undefined && centered ? 2 : 1);
			const nearest = Math.sign(dx) * Math.round(Math.abs(dx) / step);
			const steps = Math.max(minSteps, Math.min(maxSteps, nearest));
			if (steps === appliedSteps) return;
			appliedSteps = steps;
			preview = steps ? initial.slice() : source.counts;
			if (steps) {
				preview[index] = initial[index]! + steps;
				if (right !== undefined) preview[index + 1] = initial[index + 1]! - steps;
			}
			display.setColumnCounts(preview);
		};
		const end = () => {
			this.removeChild(session);
			this.active = undefined;
			this.refresh();
		};
		session.register(() => {
			table.removeClass('aes-dragging-table');
			if (table.hasPointerCapture(event.pointerId)) table.releasePointerCapture(event.pointerId);
		});
		if (event.pointerType !== 'mouse' && table.isConnected) table.setPointerCapture(event.pointerId);
		session.registerDomEvent(doc, 'pointermove', next => {
			if (next.pointerId === event.pointerId) update(next);
		}, true);
		session.registerDomEvent(doc, 'pointerup', next => {
			if (next.pointerId !== event.pointerId) return;
			try {
				update(next);
				if (appliedSteps && table.isConnected) commit(preview);
			} finally { end(); }
		}, true);
		session.registerDomEvent(doc, 'pointercancel', next => { if (next.pointerId === event.pointerId) end(); });
		session.registerDomEvent(table, 'lostpointercapture', () => {
			if (event.pointerType !== 'mouse' && this.active === session) end();
		});
		session.registerDomEvent(table.win, 'blur', end);
		return true;
	}

	get dragging(): boolean { return Boolean(this.active); }
	private hide(): void {
		this.hovered?.removeClass('aes-table-edge');
		this.hovered = undefined;
		this.indicator?.remove();
		this.indicator = undefined;
	}
	onunload(): void { this.hide(); }
}
