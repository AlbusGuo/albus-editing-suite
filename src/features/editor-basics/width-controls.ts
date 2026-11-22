import { MarkdownView, Notice, type Plugin } from 'obsidian';
import {
	EDITOR_WIDTH_STEP,
	OBSIDIAN_DEFAULT_EDITOR_WIDTH,
	normalizeEditorWidth,
} from '../../settings';
import { getAppDocuments } from '../../utils/app-documents';
import type { FeatureController } from '../controller';

const FILE_LINE_WIDTH_PROPERTY = '--file-line-width';
const WHEEL_THRESHOLD = 80;
const WHEEL_RESET_DELAY = 250;
const WIDTH_NOTICE_DURATION = 1200;

export function registerEditorWidthControls(
	plugin: Plugin,
	getWidth: () => number | null,
	onWidthChange: (width: number) => void,
	onWidthReset: () => void,
): FeatureController {
	const registeredDocuments = new WeakSet<Document>();
	let lastWheelTime = 0;
	let wheelDelta = 0;
	let widthNotice: Notice | null = null;
	let widthNoticeTimer: number | null = null;

	const showWidthNotice = (message: string): void => {
		if (!widthNotice?.containerEl.isConnected) {
			widthNotice = new Notice(message, 0);
		} else {
			widthNotice.setMessage(message);
		}
		if (widthNoticeTimer !== null) {
			window.clearTimeout(widthNoticeTimer);
		}
		widthNoticeTimer = window.setTimeout(() => {
			widthNotice?.hide();
			widthNotice = null;
			widthNoticeTimer = null;
		}, WIDTH_NOTICE_DURATION);
	};

	const applyWidth = (): void => {
		for (const document of getAppDocuments(plugin.app)) {
			const configuredWidth = getWidth();
			if (configuredWidth === null) {
				document.body.style.removeProperty(FILE_LINE_WIDTH_PROPERTY);
				continue;
			}
			document.body.style.setProperty(
				FILE_LINE_WIDTH_PROPERTY,
				`${normalizeEditorWidth(configuredWidth)}px`,
			);
		}
	};

	const registerDocument = (document: Document): void => {
		if (registeredDocuments.has(document)) {
			return;
		}
		registeredDocuments.add(document);
		plugin.registerDomEvent(document, 'wheel', (event) => {
			if (
				!event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				event.deltaY === 0
			) {
				return;
			}
			const target = event.target as Element | null;
			if (
				!target?.closest(
					'.markdown-source-view, .markdown-reading-view',
				) ||
				target.closest(
					'.editing-suite-sidenote-margin, .modal, .setting-item',
				)
			) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			if (event.timeStamp - lastWheelTime > WHEEL_RESET_DELAY) {
				wheelDelta = 0;
			}
			lastWheelTime = event.timeStamp;
			wheelDelta -= event.deltaY;
			const steps = Math.trunc(wheelDelta / WHEEL_THRESHOLD);
			if (steps === 0) {
				return;
			}
			wheelDelta -= steps * WHEEL_THRESHOLD;
			const currentWidth = getWidth() ?? OBSIDIAN_DEFAULT_EDITOR_WIDTH;
			const nextWidth = normalizeEditorWidth(
				currentWidth + steps * EDITOR_WIDTH_STEP,
			);
			if (nextWidth !== currentWidth || getWidth() === null) {
				onWidthChange(nextWidth);
				showWidthNotice(`正文宽度: ${nextWidth}px`);
			}
		}, { capture: true, passive: false });
	};

	const applyState = (): void => {
		for (const document of getAppDocuments(plugin.app)) {
			registerDocument(document);
		}
		applyWidth();
	};

	plugin.addCommand({
		id: 'reset-editor-width',
		name: '重置正文宽度',
		hotkeys: [{ modifiers: ['Alt'], key: '0' }],
		checkCallback: (checking) => {
			if (!plugin.app.workspace.getActiveViewOfType(MarkdownView)) {
				return false;
			}
			if (!checking) {
				onWidthReset();
				showWidthNotice('正文宽度: Obsidian 默认');
			}
			return true;
		},
	});
	plugin.registerEvent(plugin.app.workspace.on('window-open', applyState));
	plugin.app.workspace.onLayoutReady(applyState);
	plugin.register(() => {
		if (widthNoticeTimer !== null) {
			window.clearTimeout(widthNoticeTimer);
		}
		widthNotice?.hide();
		for (const document of getAppDocuments(plugin.app)) {
			document.body.style.removeProperty(FILE_LINE_WIDTH_PROPERTY);
		}
	});
	applyState();

	return { refresh: applyWidth };
}
