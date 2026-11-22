import { MarkdownView, Notice, type Plugin } from 'obsidian';
import {
	EDITOR_WIDTH_STEP,
	OBSIDIAN_DEFAULT_EDITOR_WIDTH,
	normalizeEditorWidth,
} from '../../settings';
import { getAppDocuments } from '../../utils/app-documents';
import type { FeatureController } from '../controller';

const FILE_LINE_WIDTH_PROPERTY = '--file-line-width';
const WIDTH_NOTICE_DURATION = 1200;

export function registerEditorWidthControls(
	plugin: Plugin,
	getWidth: () => number | null,
	onWidthChange: (width: number) => void,
	onWidthReset: () => void,
): FeatureController {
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

	const isMarkdownActive = (): boolean => Boolean(
		plugin.app.workspace.getActiveViewOfType(MarkdownView),
	);
	const adjustWidth = (direction: -1 | 1): void => {
		const currentWidth = getWidth() ?? OBSIDIAN_DEFAULT_EDITOR_WIDTH;
		const nextWidth = normalizeEditorWidth(
			currentWidth + direction * EDITOR_WIDTH_STEP,
		);
		if (nextWidth !== currentWidth || getWidth() === null) {
			onWidthChange(nextWidth);
		}
		showWidthNotice(`正文宽度: ${nextWidth}px`);
	};

	plugin.addCommand({
		id: 'increase-editor-width',
		name: '增加正文宽度',
		repeatable: true,
		hotkeys: [{ modifiers: ['Alt', 'Shift'], key: '=' }],
		checkCallback: (checking) => {
			if (!isMarkdownActive()) {
				return false;
			}
			if (!checking) {
				adjustWidth(1);
			}
			return true;
		},
	});
	plugin.addCommand({
		id: 'decrease-editor-width',
		name: '减少正文宽度',
		repeatable: true,
		hotkeys: [{ modifiers: ['Alt'], key: '-' }],
		checkCallback: (checking) => {
			if (!isMarkdownActive()) {
				return false;
			}
			if (!checking) {
				adjustWidth(-1);
			}
			return true;
		},
	});
	plugin.addCommand({
		id: 'reset-editor-width',
		name: '重置正文宽度',
		hotkeys: [{ modifiers: ['Alt'], key: '0' }],
		checkCallback: (checking) => {
			if (!isMarkdownActive()) {
				return false;
			}
			if (!checking) {
				onWidthReset();
				showWidthNotice('正文宽度: Obsidian 默认');
			}
			return true;
		},
	});
	plugin.registerEvent(plugin.app.workspace.on('window-open', applyWidth));
	plugin.app.workspace.onLayoutReady(applyWidth);
	plugin.register(() => {
		if (widthNoticeTimer !== null) {
			window.clearTimeout(widthNoticeTimer);
		}
		widthNotice?.hide();
		for (const document of getAppDocuments(plugin.app)) {
			document.body.style.removeProperty(FILE_LINE_WIDTH_PROPERTY);
		}
	});
	applyWidth();

	return { refresh: applyWidth };
}
