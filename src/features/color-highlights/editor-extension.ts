import type { Extension, Range } from '@codemirror/state';
import {
	Decoration,
	type DecorationSet,
	type EditorView,
	ViewPlugin,
	type ViewUpdate,
} from '@codemirror/view';
import {
	getVisibleDocumentLines,
	isExcludedMarkdownPosition,
} from '../../utils/editor-context';
import { hasValidInlineMarkBoundaries } from '../../utils/inline-mark';
import {
	DEFAULT_HIGHLIGHT_COLOR,
	HIGHLIGHT_COLORS,
	type HighlightColor,
} from './constants';
import { createHighlightRegex, detectHighlightPrefix } from './syntax';

const COLOR_DECORATIONS = Object.fromEntries(
	HIGHLIGHT_COLORS.map((color) => [
		color,
		Decoration.mark({
			class: `editing-suite-editor-highlight-${color}`,
		}),
	]),
) as Record<HighlightColor, Decoration>;

function buildDecorations(view: EditorView): DecorationSet {
	const decorations: Range<Decoration>[] = [];
	const highlightRegex = createHighlightRegex();

	for (const line of getVisibleDocumentLines(view)) {
		highlightRegex.lastIndex = 0;
		let match: RegExpExecArray | null;

		while ((match = highlightRegex.exec(line.text)) !== null) {
			const innerText = match[1];
			if (
				innerText === undefined ||
				!hasValidInlineMarkBoundaries(innerText)
			) {
				continue;
			}

			const highlightFrom = line.from + match.index;
			const highlightTo = highlightFrom + match[0].length;
			if (isExcludedMarkdownPosition(view, highlightFrom)) {
				continue;
			}
			const prefix = detectHighlightPrefix(innerText);
			if (prefix.excluded) {
				continue;
			}
			const color = prefix.color ?? DEFAULT_HIGHLIGHT_COLOR;

			decorations.push(
				COLOR_DECORATIONS[color].range(
					highlightFrom,
					highlightTo,
				),
			);
		}
	}

	return Decoration.set(decorations, true);
}

export function createColorHighlightExtension(): Extension {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;

			constructor(view: EditorView) {
				this.decorations = buildDecorations(view);
			}

			update(update: ViewUpdate): void {
				if (
					update.docChanged ||
					update.viewportChanged
				) {
					this.decorations = buildDecorations(update.view);
				}
			}
		},
		{
			decorations: (value) => value.decorations,
		},
	);
}
