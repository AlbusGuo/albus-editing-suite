import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import {
	StateEffect,
	StateField,
	type EditorState,
	type Extension,
	type Line,
} from '@codemirror/state';
import {
	EditorView,
	GutterMarker,
	gutter,
	type ViewUpdate,
} from '@codemirror/view';

const LIST_PREFIX_PATTERN =
	/^((?: {0,3}>[ \t]?)*)([ \t]*)(?:[-+*]|\d+[.)])\s+/u;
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

class FocusIndicatorMarker extends GutterMarker {
	readonly elementClass: string;

	constructor(
		private readonly label: string,
		private readonly active: boolean,
	) {
		super();
		this.elementClass = active
			? 'editing-suite-focus-gutter-element is-active'
			: 'editing-suite-focus-gutter-element';
	}

	eq(other: FocusIndicatorMarker): boolean {
		return this.label === other.label && this.active === other.active;
	}

	toDOM(view: EditorView): Node {
		const marker = view.dom.ownerDocument.createElement('span');
		marker.className = 'editing-suite-focus-gutter-marker';
		marker.textContent = this.label;
		return marker;
	}
}

export function createFocusIndicatorLayoutExtension(): Extension {
	return [
		hoveredLineField,
		gutter({
			class: 'editing-suite-focus-indicator-gutter',
			lineMarker: (view, block) => {
				const line = view.state.doc.lineAt(block.from);
				const active = isActiveLine(view.state, line);
				const hovered = view.state.field(hoveredLineField) === line.from;
				if (!active && !hovered) {
					return null;
				}
				const label = getLineIndicatorLabel(view, line);
				return label
					? new FocusIndicatorMarker(label, active)
					: null;
			},
			lineMarkerChange: (update) =>
				update.docChanged ||
				update.selectionSet ||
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
	if (!ElementConstructor || !(target instanceof ElementConstructor)) {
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

function isActiveLine(state: EditorState, line: Line): boolean {
	return state.selection.ranges.some((range) =>
		state.doc.lineAt(range.head).from === line.from,
	);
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
