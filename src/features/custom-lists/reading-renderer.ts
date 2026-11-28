import {
	formatMarkerText,
	getMarkerDisplayColumns,
	parseLeadingDirective,
	resolveMarkerSpec,
	type LeadingDirective,
	type MarkerSpec,
} from './parser';

const DIRECTIVE_CLASS = 'editing-suite-list-directive';
const ITEM_CLASS = 'editing-suite-custom-list-item';
const LIST_CLASS = 'editing-suite-custom-list';
const COMPACT_LIST_CLASS = 'editing-suite-compact-custom-list';
const MARKER_ATTRIBUTE = 'data-editing-suite-custom-list-marker';
const MARKER_WIDTH_PROPERTY = '--editing-suite-custom-list-marker-width';

export function renderCustomLists(root: HTMLElement): void {
	const lists: HTMLOListElement[] = [];
	if (root.tagName === 'OL') {
		lists.push(root as HTMLOListElement);
	}
	root.querySelectorAll<HTMLOListElement>('ol').forEach((list) => {
		lists.push(list);
	});
	const embed = root.closest('.markdown-embed');
	for (const list of lists) {
		if (list.closest('.markdown-embed') !== embed) {
			continue;
		}
		const items = list.querySelectorAll<HTMLLIElement>(':scope > li');
		applyMarkers(list, items);
	}
}

function getDirective(item: HTMLLIElement): LeadingDirective | null {
	const root = getInlineRoot(item);
	const saved = root.querySelector<HTMLElement>(`.${DIRECTIVE_CLASS}`);
	if (saved?.closest('li') === item) {
		return parseLeadingDirective(saved.textContent?.trimStart() ?? '');
	}
	const nodes: Text[] = [];
	let prefix = '';
	for (const child of Array.from(root.childNodes)) {
		if (child.nodeType === 1) {
			const element = child as Element;
			if (element.matches('.collapse-indicator, .list-bullet')) continue;
			if (element.matches('ul, ol, .internal-embed, p, br')) break;
		}
		if (child.nodeType === 3) nodes.push(child as Text);
		else {
			const walker = root.ownerDocument.createTreeWalker(child, NodeFilter.SHOW_TEXT);
			while (walker.nextNode()) nodes.push(walker.currentNode as Text);
		}
		prefix += child.textContent ?? '';
		const trimmed = prefix.trimStart();
		if (trimmed && !trimmed.startsWith('{')) return null;
	}
	const directive = parseLeadingDirective(prefix.trimStart());
	const first = nodes.find((node) => node.data.trimStart());
	if (!directive || !first) return null;
	if (!resolveMarkerSpec(directive.pattern)) return directive;

	// Keep the original directive in the DOM for subsequent passes and clones.
	const range = root.ownerDocument.createRange();
	range.setStartBefore(first);
	let remaining = prefix.length - prefix.trimStart().length + directive.raw.length;
	for (const node of nodes) {
		if (remaining <= node.length) {
			range.setEnd(node, remaining);
			const wrapper = root.ownerDocument.createElement('span');
			wrapper.className = DIRECTIVE_CLASS;
			wrapper.appendChild(range.extractContents());
			range.insertNode(wrapper);
			return directive;
		}
		remaining -= node.length;
	}
	return null;
}

function applyMarkers(
	list: HTMLOListElement,
	items: NodeListOf<HTMLLIElement>,
): void {
	let currentSpec: MarkerSpec | null = null;
	let currentCompact = false;
	let hasCompactItems = false;
	let hasMarkers = false;
	let currentIndex = 0;
	let markerColumns = 3;
	items.forEach((item) => {
		const directive = getDirective(item);
		if (directive) {
			const nextSpec = resolveMarkerSpec(directive.pattern);
			currentSpec = nextSpec;
			currentCompact = directive.compact;
			currentIndex = 0;
		}
		if (!currentSpec) {
			item.classList.remove(ITEM_CLASS);
			item.removeAttribute(MARKER_ATTRIBUTE);
			return;
		}
		hasMarkers = true;
		item.classList.add(ITEM_CLASS);
		hasCompactItems ||= currentCompact;
		const markerText = formatMarkerText(currentSpec, currentIndex);
		item.setAttribute(
			MARKER_ATTRIBUTE,
			markerText,
		);
		markerColumns = Math.max(
			markerColumns,
			getMarkerDisplayColumns(markerText),
		);
		currentIndex += 1;
	});
	list.classList.toggle(LIST_CLASS, hasMarkers);
	list.classList.toggle(COMPACT_LIST_CLASS, hasCompactItems);
	if (hasMarkers) list.style.setProperty(MARKER_WIDTH_PROPERTY, `${markerColumns}ch`);
	else list.style.removeProperty(MARKER_WIDTH_PROPERTY);
}

function getInlineRoot(item: HTMLLIElement): HTMLElement {
	for (const node of Array.from(item.childNodes)) {
		if (node.nodeType === 3 && !node.textContent?.trim()) continue;
		if (node.nodeType !== 1) break;
		const element = node as HTMLElement;
		if (element.matches('.collapse-indicator, .list-bullet')) continue;
		if (element.tagName === 'P') return element;
		break;
	}
	return item;
}
