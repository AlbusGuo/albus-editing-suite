import type { EditingSuiteSettings } from '../../settings';
import { Text } from '@codemirror/state';
import { MarkdownRenderChild, MarkdownView, type Plugin } from 'obsidian';
import { TablePresentation } from './presentation';
import { readTable } from './source';

export function registerReadingTables(plugin: Plugin, options: () => EditingSuiteSettings, listeners: Set<() => void>) {
	const live = new Map<string, Set<(doc: Text) => void>>();
	const pending = new Map<string, Text>();
	const dirty = new WeakSet<MarkdownView>();
	const displays = new Set<TablePresentation>();
	plugin.register(() => {
		for (const display of displays) display.unload();
		live.clear();
		pending.clear();
	});

	plugin.registerEvent(plugin.app.workspace.on('editor-change', (editor, info) => {
		const path = info.file?.path;
		if (!path || !pending.has(path)) return;
		const doc = Text.of(editor.getValue().split('\n'));
		pending.set(path, doc);
		for (const refresh of live.get(path) ?? []) refresh(doc);
	}));
	plugin.registerEvent(plugin.app.workspace.on('layout-change', () => {
		const open = new Set<string>();
		plugin.app.workspace.iterateAllLeaves(leaf => {
			const view = leaf.view;
			if (!(view instanceof MarkdownView) || !view.file) return;
			open.add(view.file.path);
			if (view.getMode() === 'preview' && dirty.delete(view)) view.previewMode.rerender(true);
		});
		for (const path of pending.keys()) if (!open.has(path)) pending.delete(path);
	}));
	plugin.registerEvent(plugin.app.vault.on('modify', file => {
		// A subsequent external edit must win over the last local resize.
		pending.delete(file.path);
	}));

	plugin.registerMarkdownPostProcessor((element, context) => {
		const tables = element.matches('table') ? [element as HTMLTableElement] :
			Array.from(element.querySelectorAll('table'));
		if (!tables.length) return;
		const section = context.getSectionInfo(element);
		if (!section) return;
		const path = context.sourcePath;
		const cached = pending.get(path);
		const doc = cached ?? Text.of(section.text.split('\n').slice(section.lineStart, section.lineEnd + 1));
		let line = cached ? section.lineStart + 1 : 1;
		const end = cached ? Math.min(doc.lines, section.lineEnd + 1) : doc.lines;
		for (const table of tables) {
			if (table.hasClass('table-editor') || table.closest('.cm-table-widget, .block-language-dataview, .block-language-dataviewjs') ||
				table.parentElement?.closest('table')) continue;
			const count = table.rows[0]?.cells.length ?? 0;
			for (; line + table.rows.length <= end; line++) {
				const initial = readTable(doc, line, table.rows.length, count);
				if (!initial) continue;
				const offset = line - (cached ? section.lineStart + 1 : 1);
				line += table.rows.length + 1;
				const child = new MarkdownRenderChild(table);
				context.addChild(child);
				const display = child.addChild(new TablePresentation(table, plugin.app, path));
				displays.add(display);
				let source = initial;
				const refresh = () => display.refresh(source, options());
				const update = (latest: Text) => {
					const section = context.getSectionInfo(table);
					if (!section) return;
					const next = readTable(latest, section.lineStart + offset + 1, table.rows.length, count);
					if (next) { source = next; refresh(); }
				};
				const readers = live.get(path) ?? new Set<(doc: Text) => void>();
				live.set(path, readers);
				readers.add(update);
				listeners.add(refresh);
				child.register(() => {
					readers.delete(update);
					if (!readers.size) live.delete(path);
					listeners.delete(refresh);
					displays.delete(display);
				});
				refresh();
				break;
			}
		}
	});

	return (path: string, doc: Text) => {
		pending.set(path, doc);
		for (const refresh of live.get(path) ?? []) refresh(doc);
		plugin.app.workspace.iterateAllLeaves(leaf => {
			const view = leaf.view;
			if (view instanceof MarkdownView && view.file?.path === path && view.getMode() === 'source') dirty.add(view);
		});
	};
}
