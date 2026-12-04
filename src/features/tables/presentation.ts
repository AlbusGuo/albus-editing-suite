import { Component, MarkdownRenderer, type App } from 'obsidian';
import type { EditingSuiteSettings } from '../../settings';
import { DASH_PIXELS, hasExplicitWidths, visibleText, type TableSource } from './source';

export class TablePresentation extends Component {
	private group?: HTMLTableColElement;
	private merged?: Component;
	private signature?: string;
	private anchors: HTMLTableCellElement[] = [];
	private covered: HTMLTableCellElement[] = [];

	constructor(readonly table: HTMLTableElement, private app: App, private path: string) {
		super();
	}

	refresh(source: TableSource, options: EditingSuiteSettings): void {
		if (options.tableResize) this.setColumnCounts(source.counts);
		else this.clearWidths();

		const regions = options.tableMerge ? source.regions : [];
		const signature = JSON.stringify(regions.map(region => region.parts ? region : [
			region, source.rows.slice(region.row, region.row + region.height)
				.map(row => row.slice(region.col, region.col + region.width).map(visibleText)),
		]));
		if (signature === this.signature && this.covered.every(cell => cell.closest('table') === this.table) && this.anchors.every(anchor =>
			anchor.closest('table') === this.table)) return;
		this.clearMerges();
		this.signature = signature;
		if (!regions.length) return;
		const owner = this.merged = this.addChild(new Component());
		for (const region of regions) {
			const anchor = this.table.rows[region.row]?.cells[region.col];
			if (!anchor) continue;
			// Reading-view cells can contain bare text nodes rather than an editor wrapper.
			const legacy = !region.parts;
			for (const node of legacy ? Array.from(anchor.childNodes) : []) {
				if (node.nodeType !== Node.TEXT_NODE) continue;
				const span = anchor.ownerDocument.createElement('span');
				node.replaceWith(span);
				span.append(node);
				owner.register(() => span.replaceWith(...Array.from(span.childNodes)));
			}
			const content = legacy ? anchor.createDiv({ cls: 'aes-merged-content' }) : null;
			if (legacy) anchor.addClass('aes-legacy-anchor');
			this.anchors.push(anchor);
			anchor.rowSpan = region.height;
			anchor.colSpan = region.width;
			anchor.addClass('aes-merged-anchor');
			owner.register(() => {
				anchor.removeClass('aes-merged-anchor', 'aes-legacy-anchor');
				anchor.removeAttribute('rowspan');
				anchor.removeAttribute('colspan');
				content?.remove();
			});
			for (let r = region.row; r < region.row + region.height; r++) {
				for (let c = region.col; c < region.col + region.width; c++) {
					const cell = this.table.rows[r]?.cells[c];
					if (cell && cell !== anchor) {
						this.covered.push(cell);
						cell.addClass('aes-covered-cell');
						owner.register(() => cell.removeClass('aes-covered-cell'));
					}
					const value = visibleText(source.rows[r]?.[c]);
					if (content && value) {
						const block = content.createDiv();
						void MarkdownRenderer.render(this.app, value.replace(/\\\|/gu, '|'), block, this.path, owner)
							.catch(() => block.setText(value));
					}
				}
			}
		}
	}

	setColumnCounts(counts: number[]): void {
		if (!hasExplicitWidths(counts)) {
			this.clearWidths();
			return;
		}
		const widths = counts.map(count => count * DASH_PIXELS);
		const total = widths.reduce((sum, width) => sum + width, 0);
		if (total <= 0) return;
		if (!this.group || this.group.parentElement !== this.table) {
			// Obsidian can clone a decorated table while switching view modes.
			const groups = Array.from(this.table.querySelectorAll<HTMLTableColElement>(
				':scope > colgroup:has(> .aes-sized-column)',
			));
			this.group = groups.shift() ?? this.table.ownerDocument.createElement('colgroup');
			for (const duplicate of groups) duplicate.remove();
			if (!this.group.parentElement) this.table.prepend(this.group);
		}
		while (this.group.children.length < widths.length) this.group.createEl('col');
		while (this.group.children.length > widths.length) this.group.lastElementChild?.remove();
		widths.forEach((width, index) => {
			const col = this.group?.children[index] as HTMLTableColElement;
			col.setCssProps({ '--aes-col-width': (100 * width / total) + '%' });
			col.addClass('aes-sized-column');
		});
		this.table.addClass('aes-sized-table');
		this.table.setCssProps({ '--aes-table-width': total + 'px' });
	}

	private clearWidths(): void {
		this.group?.remove();
		this.group = undefined;
		this.table.removeClass('aes-sized-table');
		this.table.style.removeProperty('--aes-table-width');
	}

	private clearMerges(): void {
		if (this.merged) this.removeChild(this.merged);
		this.merged = undefined;
		this.anchors = [];
		this.covered = [];
	}

	onunload(): void {
		this.clearMerges();
		this.clearWidths();
	}
}
