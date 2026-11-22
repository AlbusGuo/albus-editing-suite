import type { Extension } from '@codemirror/state';
import {
	type EditorView,
	ViewPlugin,
	type ViewUpdate,
} from '@codemirror/view';

const LINE_NUMBERS_VISIBLE_CLASS =
	'editing-suite-line-numbers-visible';
const LINE_NUMBER_GUTTER_WIDTH_PROPERTY =
	'--editing-suite-line-number-gutter-width';

export function createFocusIndicatorLayoutExtension(): Extension {
	return ViewPlugin.fromClass(class {
		private destroyed = false;
		private readonly view: EditorView;

		constructor(view: EditorView) {
			this.view = view;
			this.requestMeasurement(view);
		}

		update(update: ViewUpdate): void {
			if (update.geometryChanged || update.viewportChanged) {
				this.requestMeasurement(update.view);
			}
		}

		destroy(): void {
			this.destroyed = true;
			this.view.dom.classList.remove(LINE_NUMBERS_VISIBLE_CLASS);
			this.view.dom.style.removeProperty(
				LINE_NUMBER_GUTTER_WIDTH_PROPERTY,
			);
		}

		private requestMeasurement(view: EditorView): void {
			view.requestMeasure({
				key: this,
				read: () => measureLineNumberGutter(view),
				write: (width) => {
					if (this.destroyed) {
						return;
					}
					view.dom.classList.toggle(
						LINE_NUMBERS_VISIBLE_CLASS,
						width > 0,
					);
					if (width > 0) {
						view.dom.style.setProperty(
							LINE_NUMBER_GUTTER_WIDTH_PROPERTY,
							`${width}px`,
						);
					} else {
						view.dom.style.removeProperty(
							LINE_NUMBER_GUTTER_WIDTH_PROPERTY,
						);
					}
				},
			});
		}
	});
}

function measureLineNumberGutter(view: EditorView): number {
	const gutter = view.dom.querySelector<HTMLElement>('.cm-lineNumbers');
	if (!gutter || gutter.getClientRects().length === 0) {
		return 0;
	}
	const ratio = view.dom.ownerDocument.defaultView?.devicePixelRatio ?? 1;
	return Math.round(gutter.getBoundingClientRect().width * ratio) / ratio;
}
