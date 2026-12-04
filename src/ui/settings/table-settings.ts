import { SettingGroup } from 'obsidian';
import type EditingSuitePlugin from '../../main';

export function renderTableSettings(
	contentEl: HTMLElement,
	plugin: EditingSuitePlugin,
): void {
	const group = new SettingGroup(contentEl).setHeading('表格');

	group.addSetting((setting) => {
		setting
			.setName('表格全宽')
			.setDesc('让 Markdown 表格使用正文全部可用宽度')
			.addToggle((toggle) => toggle
				.setValue(plugin.settings.tableFullWidth)
				.onChange((value) => {
					plugin.setTableFullWidth(value);
				}));
	});

	group.addSetting((setting) => {
		setting
			.setName('表格居中')
			.setDesc('让非全宽表格在正文区域内水平居中')
			.addToggle((toggle) => toggle
				.setValue(plugin.settings.tableCentered)
				.onChange((value) => {
					plugin.setTableCentered(value);
				}));
	});

	for (const [key, title, description] of [
		['tableResize', '拖动列宽', '拖动列边界调整宽度, 宽度保存在 Markdown 分隔行中'],
		['tableMerge', '合并与拆分单元格', '框选后右键合并, 点击合并格可直接编辑, 右键可拆分'],
	] as const) {
		group.addSetting(setting => {
			setting.setName(title).setDesc(description)
				.addToggle(toggle => toggle.setValue(plugin.settings[key]).onChange(value => {
					plugin.setTableInteraction(key, value);
				}));
		});
	}

	group.addSetting((setting) => {
		setting
			.setName('表格样式')
			.setDesc('设置编辑模式与阅读模式中的表格外观')
			.addDropdown((dropdown) => dropdown
				.addOption('default', '默认')
				.addOption('minimal', '极简')
				.addOption('three-line', '三线表')
				.setValue(plugin.settings.tableStyle)
				.onChange((value) => {
					plugin.setTableStyle(
						value === 'minimal' || value === 'three-line'
							? value
							: 'default',
					);
				}));
	});
}
