import {
	App,
	Modal,
	Notice,
	PluginSettingTab,
	Setting,
	TextAreaComponent,
	TextComponent,
	setIcon,
	setTooltip,
} from "obsidian";
import {
	DEFAULT_EXPORT_PATHS,
	exportClaudeSkill,
	exportCursorCommand,
	exportCursorRule,
	exportCursorSkill,
	parseExportPathInput,
	writeVaultTextFile,
	type ExportArtifactPaths,
} from "./export-ai-artifacts";
import {type MacroRule, countArgPlaceholders, macroRuleFromStored} from "./macros";
import type {LatexMacrosPluginApi} from "./plugin-api";
import type {LatexMacrosPluginSettings} from "./plugin-settings-types";

const PREVIEW_LATEX_DESC =
	"Full math snippet for the preview below only. Not part of the macro preamble. Leave blank to show no preview.";

/** Vault-root backup file for Export/Import JSON (macros list only). */
const MACROS_JSON_VAULT_PATH = "latex-macros-macros.json";

export class LatexMacrosSettingTab extends PluginSettingTab {
	/** Re-stated for subclasses when the IDE/project service loses `SettingTab` fields from `obsidian`. */
	declare containerEl: HTMLElement;

	plugin: LatexMacrosPluginApi;

	constructor(app: App, plugin: LatexMacrosPluginApi) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Typed view of persisted settings (same object as `this.plugin.settings`). */
	private pluginData(): LatexMacrosPluginSettings {
		return this.plugin.settings;
	}

	display(): void {
		const {containerEl} = this;
		containerEl.empty();
		containerEl.addClass("latex-macros-settings-root");

		const titleRow = new Setting(containerEl)
			.setName(this.plugin.manifest.name)
			.setHeading();
		titleRow.settingEl.addClass("latex-macros-plugin-title");

		containerEl.createEl("p", {
			text: "Define global macros for math in notes (LaTeX \\newcommand-style). Each macro has a command name (no leading backslash) and a definition; the highest # index sets the argument count. Reload Obsidian if math does not refresh after changes.",
			cls: "setting-item-description",
		});

		const exportSection = containerEl.createDiv({
			cls: "latex-macros-export-section latex-macros-section",
		});
		new Setting(exportSection).setName("Export for AI assistants").setHeading();
		exportSection.createEl("p", {
			cls: "setting-item-description",
			text: "Export macro definitions (including usage notes) into this vault. Each re-export overwrites its target file. Expand export paths to customize targets (command and rule files are separate from skill files). Use forward slashes; parent hops (..) are not allowed.",
		});

		const exportPaths = this.pluginData().exportArtifactPaths;

		const runExport = async (action: () => Promise<void>, pathLabel: string) => {
			try {
				await action();
				new Notice(`Exported: ${pathLabel}`);
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				new Notice(`Export failed: ${msg}`, 8000);
			}
		};

		new Setting(exportSection)
			.setName("Cursor command")
			.setDesc("Asks the AI to check math against your macros. Writes: " + exportPaths.cursorCommand)
			.addButton((btn) =>
				btn.setButtonText("Export").onClick(() => {
					void runExport(
						() =>
							exportCursorCommand(
								this.app.vault,
								this.pluginData().macros,
								exportPaths.cursorCommand
							),
						exportPaths.cursorCommand
					);
				})
			);

		new Setting(exportSection)
			.setName("Cursor rule (always load)")
			.setDesc("Always-on project rule. Writes: " + exportPaths.cursorRule)
			.addButton((btn) =>
				btn.setButtonText("Export").onClick(() => {
					void runExport(
						() =>
							exportCursorRule(this.app.vault, this.pluginData().macros, exportPaths.cursorRule),
						exportPaths.cursorRule
					);
				})
			);

		new Setting(exportSection)
			.setName("Cursor skill")
			.setDesc("Project skill file. Writes: " + exportPaths.cursorSkill)
			.addButton((btn) =>
				btn.setButtonText("Export").onClick(() => {
					void runExport(
						() =>
							exportCursorSkill(this.app.vault, this.pluginData().macros, exportPaths.cursorSkill),
						exportPaths.cursorSkill
					);
				})
			);

		new Setting(exportSection)
			.setName("Claude skill")
			.setDesc("Project skill file. Writes: " + exportPaths.claudeSkill)
			.addButton((btn) =>
				btn.setButtonText("Export").onClick(() => {
					void runExport(
						() =>
							exportClaudeSkill(this.app.vault, this.pluginData().macros, exportPaths.claudeSkill),
						exportPaths.claudeSkill
					);
				})
			);

		const pathsDisclosure = exportSection.createDiv({
			cls: "latex-macros-disclosure latex-macros-export-paths-disclosure",
		});
		const pathsTrigger = pathsDisclosure.createDiv({
			cls: "latex-macros-disclosure-trigger",
			attr: {
				role: "button",
				tabindex: "0",
			},
		});
		const pathsChevron = pathsTrigger.createSpan({cls: "latex-macros-disclosure-chevron"});
		pathsTrigger.createSpan({cls: "latex-macros-disclosure-label", text: "Export paths"});
		const pathsBodyId = "latex-macros-export-paths-body";
		pathsTrigger.setAttr("aria-controls", pathsBodyId);
		const pathsBody = pathsDisclosure.createDiv({
			cls: "latex-macros-disclosure-body",
			attr: {id: pathsBodyId},
		});
		this.wireDisclosure(pathsDisclosure, pathsTrigger, pathsChevron, false);

		this.renderExportPathField(
			pathsBody,
			"Cursor command file",
			"Vault-relative path for the Cursor command (.md). Command export only.",
			"cursorCommand",
			DEFAULT_EXPORT_PATHS.cursorCommand,
		);
		this.renderExportPathField(
			pathsBody,
			"Cursor rule file",
			"Vault-relative path for the always-on Cursor rule (.mdc).",
			"cursorRule",
			DEFAULT_EXPORT_PATHS.cursorRule,
		);
		this.renderExportPathField(
			pathsBody,
			"Cursor skill file",
			"Vault-relative path to SKILL.md for the Cursor project skill.",
			"cursorSkill",
			DEFAULT_EXPORT_PATHS.cursorSkill,
		);
		this.renderExportPathField(
			pathsBody,
			"Claude skill file",
			"Vault-relative path to SKILL.md for the Claude project skill.",
			"claudeSkill",
			DEFAULT_EXPORT_PATHS.claudeSkill,
		);

		const macrosSection = containerEl.createDiv({
			cls: "latex-macros-macros-section latex-macros-section",
		});
		const macrosHeading = new Setting(macrosSection).setName("Macros").setHeading();
		macrosHeading.settingEl.addClass("latex-macros-macros-heading");
		macrosHeading.addButton((btn) =>
			btn.setButtonText("Export JSON").onClick(() => {
				void this.exportMacrosJson();
			}),
		);
		macrosHeading.addButton((btn) =>
			btn.setButtonText("Import JSON").onClick(() => {
				void this.importMacrosJson();
			}),
		);

		const listEl = macrosSection.createDiv({cls: "latex-macros-list"});
		const macros = this.plugin.settings.macros;
		macros.forEach((macro: MacroRule, index: number) => {
			this.renderMacroRow(listEl, macro, index, macros.length);
		});

		new Setting(macrosSection)
			.setName("Sort macros by command name")
			.setDesc(
				"Sorts alphabetically by command name. List order is the macro preamble order in reading view; if one macro uses another inside its definition, use move up or move down on each row to fix order afterward.",
			)
			.addButton((btn) =>
				btn.setButtonText("Sort alphabetically").onClick(() => {
					void (async () => {
						this.sortMacrosByCommandName();
						await this.plugin.saveSettings();
						await this.plugin.applyPreamble();
						this.display();
						new Notice("Macros sorted by command name.");
					})();
				}),
			);

		new Setting(macrosSection).addButton((btn) =>
			btn.setButtonText("Add macro").onClick(async () => {
				this.plugin.settings.macros.push({name: "", definition: "", previewTex: "", usage: ""});
				await this.plugin.saveSettings();
				await this.plugin.applyPreamble();
				this.display();
			})
		);
	}

	/** Title, hint, and full-width input stacked vertically (not a horizontal `Setting` row). */
	private renderExportPathField(
		container: HTMLElement,
		label: string,
		desc: string,
		key: keyof ExportArtifactPaths,
		fallback: string,
	): void {
		const exportPaths = this.pluginData().exportArtifactPaths;
		const stack = container.createDiv({cls: "latex-macros-field-stack"});
		stack.createDiv({cls: "setting-item-name", text: label});
		stack.createDiv({cls: "setting-item-description", text: desc});
		const control = stack.createDiv({cls: "latex-macros-field-control"});
		const text = new TextComponent(control);
		text.setValue(exportPaths[key]).setPlaceholder(fallback);
		text.inputEl.addClass("latex-macros-export-path-input");
		text.onChange(async (value: string) => {
			const parsed = parseExportPathInput(value, fallback);
			if (parsed === null) {
				new Notice("Path cannot include .. (parent folder segments).");
				text.setValue(exportPaths[key]);
				return;
			}
			exportPaths[key] = parsed;
			await this.plugin.saveSettings();
		});
	}

	private wireDisclosure(
		disclosure: HTMLElement,
		trigger: HTMLElement,
		chevronEl: HTMLElement,
		initialOpen: boolean,
		onOpenChange?: (open: boolean) => void,
	): void {
		const sync = (open: boolean) => {
			disclosure.toggleClass("is-open", open);
			setIcon(chevronEl, open ? "chevron-down" : "chevron-right");
			trigger.setAttr("aria-expanded", open ? "true" : "false");
			onOpenChange?.(open);
		};
		sync(initialOpen);

		const toggle = () => {
			const open = !disclosure.hasClass("is-open");
			sync(open);
		};
		trigger.addEventListener("click", toggle);
		trigger.addEventListener("keydown", (ev: KeyboardEvent) => {
			if (ev.key === "Enter" || ev.key === " ") {
				ev.preventDefault();
				toggle();
			}
		});
	}

	/** Stable sort by displayed command name (no leading backslash); mutates `settings.macros`. */
	private sortMacrosByCommandName(): void {
		const macros = this.plugin.settings.macros;
		const decorated = macros.map((m, i) => ({
			m,
			i,
			key: m.name.replace(/^\\/, "").trim().toLocaleLowerCase(),
		}));
		decorated.sort((a, b) => {
			const c = a.key.localeCompare(b.key, undefined, {numeric: true, sensitivity: "base"});
			return c !== 0 ? c : a.i - b.i;
		});
		macros.length = 0;
		for (const {m} of decorated) {
			macros.push(m);
		}
	}

	private async moveMacroInList(fromIndex: number, toIndex: number): Promise<void> {
		const arr = this.plugin.settings.macros;
		if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= arr.length || toIndex >= arr.length) {
			return;
		}
		const [item] = arr.splice(fromIndex, 1);
		arr.splice(toIndex, 0, item!);
		await this.plugin.saveSettings();
		await this.plugin.applyPreamble();
		this.display();
	}

	private renderMacroRow(container: HTMLElement, macro: MacroRule, index: number, macroCount: number): void {
		const row = container.createDiv({cls: "latex-macros-row latex-macros-macro-card"});
		row.dataset.macroIndex = String(index);

		const detailsId = `latex-macros-macro-details-${index}`;

		// --- Collapsed strip: chevron + command label + summary preview only ---
		const summary = row.createDiv({cls: "latex-macros-macro-card-summary"});
		const trigger = summary.createDiv({
			cls: "latex-macros-macro-card-trigger",
			attr: {
				role: "button",
				tabindex: "0",
				"aria-controls": detailsId,
			},
		});
		const chevronEl = trigger.createSpan({cls: "latex-macros-macro-card-chevron"});
		const summaryView = trigger.createDiv({cls: "latex-macros-macro-card-summary-view"});
		const labelCol = summaryView.createDiv({cls: "latex-macros-macro-card-summary-label-col"});
		const cmdLabel = labelCol.createSpan({cls: "latex-macros-macro-cmd-label"});
		const syncCmdLabel = () => {
			const n = macro.name.replace(/^\\/, "").trim();
			cmdLabel.setText(n ? `\\${n}` : "(unnamed)");
		};
		syncCmdLabel();

		summaryView.createDiv({
			cls: "latex-macros-macro-card-summary-rule",
			attr: {"aria-hidden": "true"},
		});
		const summaryPreview = summaryView.createDiv({cls: "latex-macros-macro-card-summary-preview"});

		const cmdActions = summary.createDiv({cls: "latex-macros-macro-actions latex-macros-macro-card-actions"});

		// --- Expanded details: command, definition, usage, preview tex, output ---
		const details = row.createDiv({cls: "latex-macros-macro-card-details", attr: {id: detailsId}});

		let detailPreviewEl: HTMLElement | undefined;
		const refreshPreview = async () => {
			const tex = macro.previewTex ?? "";
			await this.plugin.previewMacroInElement(summaryPreview, tex);
			if (detailPreviewEl) {
				await this.plugin.previewMacroInElement(detailPreviewEl, tex);
			}
		};

		const upBtn = cmdActions.createEl("button", {
			type: "button",
			cls: "clickable-icon",
			attr: {"aria-label": "Move up"},
		});
		setIcon(upBtn, "chevron-up");
		setTooltip(upBtn, "Move up");
		upBtn.disabled = index === 0;
		upBtn.addEventListener("click", (ev) => {
			ev.stopPropagation();
			void this.moveMacroInList(index, index - 1);
		});

		const downBtn = cmdActions.createEl("button", {
			type: "button",
			cls: "clickable-icon",
			attr: {"aria-label": "Move down"},
		});
		setIcon(downBtn, "chevron-down");
		setTooltip(downBtn, "Move down");
		downBtn.disabled = index >= macroCount - 1;
		downBtn.addEventListener("click", (ev) => {
			ev.stopPropagation();
			void this.moveMacroInList(index, index + 1);
		});

		const delBtn = cmdActions.createEl("button", {
			type: "button",
			cls: "clickable-icon",
			attr: {"aria-label": "Remove this macro"},
		});
		setIcon(delBtn, "trash");
		setTooltip(delBtn, "Remove this macro");
		delBtn.addEventListener("click", (ev) => {
			ev.stopPropagation();
			void (async () => {
				this.plugin.settings.macros.splice(index, 1);
				await this.plugin.saveSettings();
				await this.plugin.applyPreamble();
				this.display();
			})();
		});

		const cmdStack = details.createDiv({cls: "latex-macros-field-stack"});
		cmdStack.createDiv({cls: "setting-item-name", text: "Command"});
		cmdStack.createDiv({
			cls: "setting-item-description",
			text: "Use the name only; for example, class becomes \\class",
		});
		const cmdControl = cmdStack.createDiv({cls: "latex-macros-field-control"});
		const cmdText = new TextComponent(cmdControl);
		cmdText
					.setPlaceholder("")
					.setValue(macro.name.replace(/^\\/, ""))
					.onChange(async (value) => {
						macro.name = value.replace(/^\\/, "").trim();
				syncCmdLabel();
						await this.plugin.saveSettings();
						await this.plugin.applyPreamble();
				void refreshPreview();
			});
		cmdText.inputEl.addClass("latex-macros-cmd-input");

		const defStack = details.createDiv({cls: "latex-macros-field-stack"});
		defStack.createDiv({cls: "setting-item-name", text: "Definition"});
		const defHint = defStack.createDiv({
			cls: "setting-item-description latex-macros-def-hint",
		});
		const syncHint = (defText?: string) => {
			const src = defText ?? macro.definition;
			const cn = countArgPlaceholders(src);
			defHint.setText(`Arguments: ${cn} (from highest #index in definition)`);
		};
		syncHint();

		let defDebounce: number | null = null;
		const defControl = defStack.createDiv({cls: "latex-macros-field-control"});
		const defText = new TextComponent(defControl);
		defText.setPlaceholder(String.raw`\left\{ #1 \right\}`).setValue(macro.definition);
		defText.inputEl.addClass("latex-macros-def-input");
		defText.inputEl.addEventListener("input", () => {
			syncHint(defText.getValue());
				if (defDebounce) window.clearTimeout(defDebounce);
				defDebounce = window.setTimeout(() => {
					void (async () => {
						defDebounce = null;
					macro.definition = defText.getValue();
						syncHint();
						await this.plugin.saveSettings();
						await this.plugin.applyPreamble();
					void refreshPreview();
					})();
				}, 400);
			});

		const usageStack = details.createDiv({cls: "latex-macros-field-stack"});
		usageStack.createDiv({cls: "setting-item-name", text: "Usage"});
		const usageControl = usageStack.createDiv({cls: "latex-macros-field-control"});
		const usageTa = new TextAreaComponent(usageControl);
		usageTa
			.setPlaceholder(String.raw`e.g. $\IsElement(x)$ means $x$ is a set in MK.`)
			.setValue(macro.usage ?? "")
			.onChange(async (value) => {
				macro.usage = value;
				await this.plugin.saveSettings();
			});
		usageTa.inputEl.rows = 3;
		usageTa.inputEl.addClass("latex-macros-usage-input");

		const previewTexStack = details.createDiv({cls: "latex-macros-field-stack"});
		previewTexStack.createDiv({cls: "setting-item-name", text: "Preview LaTeX"});
		previewTexStack.createDiv({cls: "setting-item-description", text: PREVIEW_LATEX_DESC});
		const previewTexControl = previewTexStack.createDiv({cls: "latex-macros-field-control"});
		let previewTexDebounce: number | null = null;
		const previewTexComp = new TextComponent(previewTexControl);
		previewTexComp
			.setPlaceholder(String.raw`e.g. $\displaystyle \Class{x : \phi(x)}$`)
			.setValue(macro.previewTex ?? "");
		previewTexComp.inputEl.addClass("latex-macros-preview-tex-input");
		previewTexComp.inputEl.addEventListener("input", () => {
			if (previewTexDebounce) window.clearTimeout(previewTexDebounce);
			previewTexDebounce = window.setTimeout(() => {
				void (async () => {
					previewTexDebounce = null;
					macro.previewTex = previewTexComp.getValue();
					await this.plugin.saveSettings();
					void refreshPreview();
				})();
			}, 400);
		});

		details.createDiv({cls: "latex-macros-preview-label", text: "Output"});
		detailPreviewEl = details.createDiv({
			cls: "latex-macros-preview latex-macros-macro-card-output",
		});

		this.wireDisclosure(row, trigger, chevronEl, false, (open) => {
			if (open) void refreshPreview();
		});

		void refreshPreview();
	}

	private parseMacrosJsonPayload(
		raw: string,
	): {ok: true; macros: MacroRule[]} | {ok: false; error: string} {
		let data: unknown;
		try {
			data = JSON.parse(raw) as unknown;
		} catch {
			return {ok: false, error: "Invalid JSON."};
		}
		let arr: unknown[];
		if (Array.isArray(data)) {
			arr = data;
		} else if (
			data !== null &&
			typeof data === "object" &&
			Array.isArray((data as {macros?: unknown}).macros)
		) {
			arr = (data as {macros: unknown[]}).macros;
		} else {
			return {
				ok: false,
				error: 'Expected a JSON array of macros or an object with a "macros" array.',
			};
		}
		const macros = arr.map((item: unknown) => macroRuleFromStored(item));
		return {ok: true, macros};
	}

	private async exportMacrosJson(): Promise<void> {
		const macros = this.pluginData().macros;
		const payload = {
			latexMacrosPreambleExportVersion: 1,
			exportedAt: new Date().toISOString(),
			macros,
		};
		try {
			await writeVaultTextFile(
				this.app.vault,
				MACROS_JSON_VAULT_PATH,
				JSON.stringify(payload, null, 2),
			);
			new Notice(`Exported macros to ${MACROS_JSON_VAULT_PATH}`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Export failed: ${msg}`, 8000);
		}
	}

	private async importMacrosJson(): Promise<void> {
		if (!(await this.app.vault.adapter.exists(MACROS_JSON_VAULT_PATH))) {
			new Notice(`No file at ${MACROS_JSON_VAULT_PATH}. Export JSON first.`, 8000);
			return;
		}
		let raw: string;
		try {
			raw = await this.app.vault.adapter.read(MACROS_JSON_VAULT_PATH);
		} catch {
			new Notice("Could not read JSON file.", 8000);
			return;
		}
		const parsed = this.parseMacrosJsonPayload(raw);
		if (!parsed.ok) {
			new Notice(parsed.error, 8000);
			return;
		}
		const nextMacros = parsed.macros;
		const currentCount = this.pluginData().macros.length;
		const modal = new MacrosImportConfirmModal(
			this.app,
			currentCount,
			nextMacros.length,
			MACROS_JSON_VAULT_PATH,
			async () => {
				this.plugin.settings.macros.splice(
					0,
					this.plugin.settings.macros.length,
					...nextMacros.map((m) => ({...m})),
				);
							await this.plugin.saveSettings();
				await this.plugin.applyPreamble();
				this.display();
				new Notice(`Imported ${nextMacros.length} macro(s).`);
			},
		);
		modal.open();
	}
}

class MacrosImportConfirmModal extends Modal {
	constructor(
		app: App,
		private readonly currentCount: number,
		private readonly nextCount: number,
		private readonly pathLabel: string,
		private readonly onConfirm: () => Promise<void>,
	) {
		super(app);
	}

	onOpen(): void {
		const {contentEl} = this;
		contentEl.empty();
		contentEl.createEl("p", {
			text: `Replace ${this.currentCount} macro(s) with ${this.nextCount} from ${this.pathLabel}?`,
		});
		new Setting(contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) =>
				b.setButtonText("Replace all").setCta().onClick(() => {
					void (async () => {
						try {
							await this.onConfirm();
						} finally {
							this.close();
						}
					})();
				}),
			);
	}
}
