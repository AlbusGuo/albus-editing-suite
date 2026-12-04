import type { Plugin } from 'obsidian';
import { registerColorHighlightCommands } from './commands';
import { createColorHighlightExtension } from './editor-extension';
import { ReadingHighlightRenderer } from './reading-renderer';

export function registerColorHighlights(
	plugin: Plugin,
	commandsEnabled: () => boolean,
): void {
	const readingRenderer = new ReadingHighlightRenderer(plugin.app);
	let isActive = true;
	registerColorHighlightCommands(plugin, commandsEnabled);
	plugin.registerEditorExtension(createColorHighlightExtension());
	plugin.registerMarkdownPostProcessor((element) => {
		readingRenderer.apply(element);
	});
	plugin.app.workspace.onLayoutReady(() => {
		if (isActive) {
			readingRenderer.refreshAll();
		}
	});
	plugin.register(() => {
		isActive = false;
		readingRenderer.clearAll();
	});
}
