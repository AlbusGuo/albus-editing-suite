import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import {
	StateEffect,
	StateField,
	type Extension,
	type Line,
} from '@codemirror/state';
import {
	Direction,
	EditorView,
	layer,
	type LayerMarker,
	type ViewUpdate,
} from '@codemirror/view';

const LIST_PREFIX_PATTERN =
	/^((?: {0,3}>[ \t]?)*)([ \t]*)(?:[-+*]|\d+[.)])\s+/u;
const MARKER_GAP = 6;
const TABLE_SELECTOR = '.cm-table-widget, table, .HyperMD-table-row';
const setHoveredLine = StateEffect.define<number | null>();
const hoveredLineField = StateField.define<number | null>({
	create: () => null,
	update: (value, transaction) => {
		let next = value === null
			? null
			: transaction.changes.mapPos(value, 1);
		for (const effect of transaction.effects) {
			if (effect.is(setHoveredLine)) {
				next = effect.value;
			}
		}
		return next;
	},
});

interface MarkerGeometry {
	height: number;
	left: number;
	top: number;
	width: number;
}

class FocusIndicatorMarker implements LayerMarker {
	constructor(
		private readonly document: Document,
		private readonly label: string,
		private readonly active: boolean,
		private readonly geometry: MarkerGeometry,
	) {}

	eq(other: LayerMarker): boolean {
		return other instanceof FocusIndicatorMarker &&
			this.label === other.label &&
			this.active === other.active &&
			this.geometry.left === other.geometry.left &&
			this.geometry.top === other.geometry.top &&
			this.geometry.width === other.geometry.width &&
			this.geometry.height === other.geometry.height;
	}

	draw(): HTMLElement {
		const marker = this.document.createElement('span');
		this.apply(marker);
		return marker;
	}

	update(marker: HTMLElement, previous: LayerMarker): boolean {
		if (!(previous instanceof FocusIndicatorMarker)) {
			return false;
		}
		this.apply(marker);
		return true;
	}

	private apply(marker: HTMLElement): void {
		marker.className = [
			'editing-suite-focus-layer-marker',
			this.active ? 'is-active' : '',
		].filter(Boolean).join(' ');
		marker.textContent = this.label;
		marker.style.left = `${this.geometry.left}px`;
		marker.style.top = `${this.geometry.top}px`;
		marker.style.width = `${this.geometry.width}px`;
		marker.style.height = `${this.geometry.height}px`;
	}
}

export function createFocusIndicatorLayoutExtension(): Extension {
	return [
		hoveredLineField,
		layer({
			above: true,
			class: 'editing-suite-focus-indicator-layer',
			markers: buildLayerMarkers,
			update: (update) =>
				update.docChanged ||
				update.selectionSet ||
				update.viewportChanged ||
				hoveredLineChanged(update),
		}),
		EditorView.domEventObservers({
			mousemove: (event, view) => {
				setHoveredLineFromEvent(view, event.target);
			},
			mouseleave: (_event, view) => {
				setHoveredLinePosition(view, null);
			},
		}),
	];
}

function buildLayerMarkers(view: EditorView): readonly LayerMarker[] {
	if (view.dom.closest(TABLE_SELECTOR)) return [];
	const lines = new Map<number, boolean>();
	const hovered = view.state.field(hoveredLineField);
	if (hovered !== null) {
		lines.set(hovered, false);
	}
	for (const range of view.state.selection.ranges) {
		lines.set(view.state.doc.lineAt(range.head).from, true);
	}
	const markers: LayerMarker[] = [];
	for (const [position, active] of lines) {
		if (position < view.viewport.from || position > view.viewport.to) {
			continue;
		}
		const line = view.state.doc.lineAt(position);
		const label = getLineIndicatorLabel(view, line);
		if (label && getRenderedLineElement(view, line)?.closest(TABLE_SELECTOR)) continue;
		const geometry = label ? getMarkerGeometry(view, line) : null;
		if (!label || !geometry) {
			continue;
		}
		markers.push(new FocusIndicatorMarker(
			view.dom.ownerDocument,
			label,
			active,
			geometry,
		));
	}
	return markers;
}

function getMarkerGeometry(
	view: EditorView,
	line: Line,
): MarkerGeometry | null {
	const coordinates = view.coordsAtPos(line.from, 1);
	if (!coordinates) {
		return null;
	}
	const scrollRect = view.scrollDOM.getBoundingClientRect();
	const baseLeft = view.textDirection === Direction.LTR
		? scrollRect.left - view.scrollDOM.scrollLeft * view.scaleX
		: scrollRect.right -
			view.scrollDOM.clientWidth * view.scaleX -
			view.scrollDOM.scrollLeft * view.scaleX;
	const baseTop = scrollRect.top -
		view.scrollDOM.scrollTop * view.scaleY;
	const contentRect = view.contentDOM.getBoundingClientRect();
	const width = Math.max(28, view.defaultCharacterWidth * 3.2);
	const left = getMarkerLeft(
		view,
		line,
		contentRect,
		baseLeft,
		width,
	);
	return {
		height: coordinates.bottom - coordinates.top,
		left,
		top: coordinates.top - baseTop,
		width,
	};
}

function getMarkerLeft(
	view: EditorView,
	line: Line,
	contentRect: DOMRect,
	baseLeft: number,
	width: number,
): number {
	let boundary = contentRect.left;
	const lineNumberRect = getLineNumberTextRect(view, line);
	if (lineNumberRect) {
		boundary = Math.min(boundary, lineNumberRect.left);
	}
	const lineElement = getRenderedLineElement(view, line);
	if (lineElement) {
		for (const indicator of Array.from(
			lineElement.querySelectorAll<HTMLElement>(
				'.collapse-indicator, .cm-fold-indicator, ' +
					'.heading-collapse-indicator, .list-collapse-indicator',
			),
		)) {
			if (indicator.getClientRects().length > 0) {
				boundary = Math.min(
					boundary,
					indicator.getBoundingClientRect().left,
				);
			}
		}
	}
	return boundary - width - MARKER_GAP - baseLeft;
}

function getLineNumberTextRect(
	view: EditorView,
	line: Line,
): DOMRect | null {
	const expected = String(line.number);
	for (const element of Array.from(
		view.dom.querySelectorAll<HTMLElement>(
			'.cm-lineNumbers .cm-gutterElement',
		),
	)) {
		if (
			element.getClientRects().length === 0 ||
			element.textContent?.trim() !== expected
		) {
			continue;
		}
		const range = element.ownerDocument.createRange();
		range.selectNodeContents(element);
		const rect = range.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			return rect;
		}
	}
	return null;
}

function getRenderedLineElement(
	view: EditorView,
	line: Line,
): HTMLElement | null {
	try {
		const node = view.domAtPos(line.from).node;
		const ElementConstructor = view.dom.ownerDocument.defaultView?.Element;
		if (!ElementConstructor) {
			return null;
		}
		const element = node.instanceOf(ElementConstructor)
			? node
			: node.parentElement;
		return element?.closest<HTMLElement>('.cm-line') ?? null;
	} catch {
		return null;
	}
}

function hoveredLineChanged(update: ViewUpdate): boolean {
	return update.transactions.some((transaction) =>
		transaction.effects.some((effect) => effect.is(setHoveredLine)),
	);
}

function setHoveredLineFromEvent(
	view: EditorView,
	target: EventTarget | null,
): void {
	const ElementConstructor = view.dom.ownerDocument.defaultView?.Element;
	if (!ElementConstructor || !(target instanceof ElementConstructor) || target.closest(TABLE_SELECTOR)) {
		setHoveredLinePosition(view, null);
		return;
	}
	const lineElement = target.closest('.cm-line');
	if (!lineElement || !view.contentDOM.contains(lineElement)) {
		setHoveredLinePosition(view, null);
		return;
	}
	try {
		const position = view.posAtDOM(lineElement);
		setHoveredLinePosition(
			view,
			view.state.doc.lineAt(position).from,
		);
	} catch {
		setHoveredLinePosition(view, null);
	}
}

function setHoveredLinePosition(
	view: EditorView,
	position: number | null,
): void {
	if (view.state.field(hoveredLineField) === position) {
		return;
	}
	view.dispatch({ effects: setHoveredLine.of(position) });
}

function getLineIndicatorLabel(view: EditorView, line: Line): string | null {
	const heading = /^ {0,3}(#{1,6})(?:\s|$)/u.exec(line.text);
	if (heading?.[1]) {
		return `H${heading[1].length}`;
	}
	const depth = getListDepth(view, line);
	return depth > 1 ? String(depth) : null;
}

function getListDepth(view: EditorView, line: Line): number {
	const prefix = LIST_PREFIX_PATTERN.exec(line.text);
	if (!prefix) {
		return 0;
	}
	const probe = Math.min(line.to, line.from + prefix[0].length);
	let depth = 0;
	let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(probe, 1);
	while (node) {
		const name = node.type.name.toLowerCase();
		if (name === 'listitem' || name.includes('list-item')) {
			depth += 1;
		}
		node = node.parent;
	}
	if (depth > 0) {
		return depth;
	}
	return getFallbackListDepth(prefix);
}

function getFallbackListDepth(match: RegExpExecArray): number {
	let columns = 0;
	for (const character of match[2] ?? '') {
		columns += character === '\t' ? 4 : 1;
	}
	return Math.floor(columns / 4) + 1;
}
