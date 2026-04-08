import {App, PluginSettingTab, Setting} from "obsidian";
import {
	type MacroRule,
	buildPreviewTexFull,
	countArgPlaceholders,
	ensurePreviewArgsLength,
} from "./macros";
import type {LatexMacrosPluginApi} from "./plugin-api";

export class LatexMacrosSettingTab extends PluginSettingTab {
	/** Re-stated for subclasses when the IDE/project service loses `SettingTab` fields from `obsidian`. */
	declare containerEl: HTMLElement;

	plugin: LatexMacrosPluginApi;

	constructor(app: App, plugin: LatexMacrosPluginApi) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;
		containerEl.empty();

		containerEl.createEl("p", {
			text: "Define global macros for math in notes (LaTeX \\newcommand-style). Each macro has a command name (no leading backslash) and a definition; the highest # index sets the argument count. Reload Obsidian if math does not refresh after changes.",
			cls: "setting-item-description",
		});

		const listEl = containerEl.createDiv({cls: "latex-macros-list"});
		this.plugin.settings.macros.forEach((macro: MacroRule, index: number) => {
			this.renderMacroRow(listEl, macro, index);
		});

		new Setting(containerEl).addButton((btn) =>
			btn.setButtonText("Add macro").onClick(async () => {
				this.plugin.settings.macros.push({name: "", definition: "", previewArgs: []});
				await this.plugin.saveSettings();
				await this.plugin.applyPreamble();
				this.display();
			})
		);
	}

	private renderMacroRow(container: HTMLElement, macro: MacroRule, index: number): void {
		const n = countArgPlaceholders(macro.definition);
		macro.previewArgs = ensurePreviewArgsLength(macro.previewArgs, n);
		let lastArgCount = n;

		const row = container.createDiv({cls: "latex-macros-row"});
		row.dataset.macroIndex = String(index);

		let previewMount!: HTMLElement;
		const refreshPreview = async () => {
			const name = macro.name.replace(/^\\/, "").trim();
			if (!name) {
				previewMount.empty();
				previewMount.createDiv({
					cls: "latex-macros-preview-placeholder",
					text: "Enter a command name to preview.",
				});
				return;
			}
			const args = ensurePreviewArgsLength(
				macro.previewArgs,
				countArgPlaceholders(macro.definition)
			);
			macro.previewArgs = args;
			const full = buildPreviewTexFull(name, args);
			await this.plugin.previewMacroInElement(previewMount, full);
		};

		new Setting(row)
			.setName("Command")
			.setDesc("Use the name only; for example, class becomes \\class")
			.addText((text) => {
				text
					.setPlaceholder("")
					.setValue(macro.name.replace(/^\\/, ""))
					.onChange(async (value) => {
						macro.name = value.replace(/^\\/, "").trim();
						await this.plugin.saveSettings();
						await this.plugin.applyPreamble();
						await refreshPreview();
					});
				text.inputEl.addClass("latex-macros-cmd-input");
			})
			.addExtraButton((btn) =>
				btn
					.setIcon("trash")
					.setTooltip("Remove this macro")
					.onClick(async () => {
						this.plugin.settings.macros.splice(index, 1);
						await this.plugin.saveSettings();
						await this.plugin.applyPreamble();
						this.display();
					})
			);

		const hint = row.createDiv({cls: "latex-macros-row-hint setting-item-description"});
		const syncHint = (defText?: string) => {
			const src = defText ?? macro.definition;
			const cn = countArgPlaceholders(src);
			hint.setText(`Arguments: ${cn} (from highest #index in definition)`);
		};
		syncHint();

		let defDebounce: number | null = null;
		new Setting(row).setName("Definition").addText((text) => {
			text.setPlaceholder(String.raw`\left\{ #1 \right\}`).setValue(macro.definition);
			text.inputEl.addClass("latex-macros-def-input");

			text.inputEl.addEventListener("input", () => {
				syncHint(text.getValue());
				if (defDebounce) window.clearTimeout(defDebounce);
				defDebounce = window.setTimeout(() => {
					void (async () => {
						defDebounce = null;
						const value = text.getValue();
						const newN = countArgPlaceholders(value);
						const oldN = lastArgCount;
						macro.definition = value;
						macro.previewArgs = ensurePreviewArgsLength(macro.previewArgs, newN);
						lastArgCount = newN;
						syncHint();
						await this.plugin.saveSettings();
						await this.plugin.applyPreamble();
						if (newN !== oldN) {
							this.display();
						} else {
							await refreshPreview();
						}
					})();
				}, 400);
			});
		});

		const argsSection = row.createDiv({cls: "latex-macros-args-section"});
		argsSection.createEl("div", {
			cls: "latex-macros-args-heading setting-item-name",
			text: "Preview arguments",
		});

		if (n === 0) {
			argsSection.createDiv({
				cls: "setting-item-description",
				text: "No arguments (no # placeholders in definition).",
			});
		} else {
			for (let i = 0; i < n; i++) {
				const idx = i;
				new Setting(argsSection).setName(`#${i + 1}`).addText((text) => {
					text
						.setPlaceholder(`x_${i + 1}`)
						.setValue(macro.previewArgs![idx] ?? "")
						.onChange(async (value) => {
							macro.previewArgs = ensurePreviewArgsLength(macro.previewArgs, n);
							macro.previewArgs[idx] = value;
							await this.plugin.saveSettings();
							await refreshPreview();
						});
					text.inputEl.addClass("latex-macros-arg-input");
				});
			}
		}

		const previewWrap = row.createDiv({cls: "latex-macros-preview-wrap"});
		previewWrap.createDiv({cls: "latex-macros-preview-label", text: "Preview"});
		previewMount = previewWrap.createDiv({cls: "latex-macros-preview"});

		void refreshPreview();
	}
}
