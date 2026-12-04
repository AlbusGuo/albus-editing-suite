import type { Plugin } from 'obsidian';
import type { EditingSuiteSettings, TableStyle } from '../../settings';
import { getAppDocuments } from '../../utils/app-documents';
import type { FeatureController } from '../controller';
import { tableEditor } from './editor';
import { registerReadingTables } from './reading';

const FULL_WIDTH_BODY_CLASS = 'editing-suite-table-full-width-enabled';
const CENTERED_BODY_CLASS = 'editing-suite-table-centered-enabled';
const MINIMAL_BODY_CLASS = 'editing-suite-table-style-minimal';
const THREE_LINE_BODY_CLASS = 'editing-suite-table-style-three-line';

export function registerTableAdjustments(
	plugin: Plugin,
	isFullWidth: () => boolean,
	isCentered: () => boolean,
	getStyle: () => TableStyle,
	options: () => EditingSuiteSettings,
): FeatureController {
	const listeners = new Set<() => void>();
	const refreshReading = registerReadingTables(plugin, options, listeners);
	plugin.registerEditorExtension(tableEditor(plugin, isFullWidth, options, listeners, refreshReading));
	const applyState = (): void => {
		const style = getStyle();
		for (const refresh of listeners) refresh();
		for (const document of getAppDocuments(plugin.app)) {
			document.body.classList.toggle(
				FULL_WIDTH_BODY_CLASS,
				isFullWidth(),
			);
			document.body.classList.toggle(
				CENTERED_BODY_CLASS,
				isCentered(),
			);
			document.body.classList.toggle(
				MINIMAL_BODY_CLASS,
				style === 'minimal',
			);
			document.body.classList.toggle(
				THREE_LINE_BODY_CLASS,
				style === 'three-line',
			);
		}
	};

	plugin.registerEvent(plugin.app.workspace.on('window-open', () => {
		applyState();
	}));
	plugin.app.workspace.onLayoutReady(() => {
		applyState();
	});
	plugin.register(() => {
		for (const document of getAppDocuments(plugin.app)) {
			document.body.classList.remove(
				FULL_WIDTH_BODY_CLASS,
				CENTERED_BODY_CLASS,
				MINIMAL_BODY_CLASS,
				THREE_LINE_BODY_CLASS,
			);
		}
	});
	applyState();

	return { refresh: applyState };
}
