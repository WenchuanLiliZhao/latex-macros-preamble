import {Notice, Plugin, finishRenderMath, loadMathJax, renderMath} from "obsidian";
import {
	buildPreambleFromMacros,
	macroRuleFromStored,
	macrosFromDefaults,
	macrosFromParsedOrDefaults,
	parseLegacyPreamble,
	type MacroRule,
} from "./macros";
import type {LatexMacrosPluginApi} from "./plugin-api";
import {LatexMacrosSettingTab} from "./settings";

/** Matches persisted data.json shape; kept in main to avoid circular type resolution issues. */
type PluginSavedData = {macros: MacroRule[]};

/** Minimal typing for Obsidian's bundled MathJax (global after loadMathJax). */
interface MathJaxLike {
	tex2chtml?: (tex: string) => HTMLElement | Promise<HTMLElement>;
	startup: {
		ready?: () => void;
		defaultReady: () => void;
	};
}

function getMathJax(): MathJaxLike | undefined {
	return (globalThis as unknown as {MathJax?: MathJaxLike}).MathJax;
}

/** `renderMath` wants TeX without `$…$`; preview strings from [buildPreviewTexFull] are wrapped. */
function stripInlineMathDelimiters(tex: string): string {
	const t = tex.trim();
	if (t.length >= 2 && t.startsWith("$") && t.endsWith("$")) {
		return t.slice(1, -1);
	}
	return t;
}

type StoredSettings = Partial<PluginSavedData> & {preamble?: string};

export default class LatexMacrosPlugin extends Plugin implements LatexMacrosPluginApi {
	settings!: PluginSavedData;
	private mathJaxReadyPatched = false;
	private mathJaxReadyPrevious: (() => void) | undefined;

	onunload(): void {
		this.restoreMathJaxReadyHook();
	}

	private restoreMathJaxReadyHook(): void {
		if (!this.mathJaxReadyPatched) return;
		const MathJax = getMathJax();
		if (MathJax?.startup) {
			MathJax.startup.ready = this.mathJaxReadyPrevious;
		}
		this.mathJaxReadyPatched = false;
		this.mathJaxReadyPrevious = undefined;
	}

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new LatexMacrosSettingTab(this.app, this));
		await this.applyPreamble();
	}

	async loadSettings() {
		const data = ((await this.loadData()) ?? {}) as StoredSettings;
		if (Array.isArray(data.macros)) {
			const rawMacros = data.macros as unknown[];
			const macros: MacroRule[] = rawMacros.map((item: unknown) =>
				macroRuleFromStored(item)
			);
			this.settings = {macros};
		} else if (typeof data.preamble === "string" && data.preamble.trim()) {
			const parsed = parseLegacyPreamble(data.preamble);
			this.settings = {macros: macrosFromParsedOrDefaults(parsed)};
		} else {
			this.settings = {macros: macrosFromDefaults()};
		}
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	/** Registers preamble with MathJax so inline/display math in notes can use your macros. */
	async applyPreamble(): Promise<void> {
		this.restoreMathJaxReadyHook();

		const preamble = buildPreambleFromMacros(this.settings.macros).trim();
		if (!preamble) return;

		await loadMathJax();
		const MathJax = getMathJax();
		if (!MathJax) {
			new Notice("Couldn't load math typesetting; LaTeX macros were not applied.");
			return;
		}

		const run = () => {
			try {
				const out = MathJax.tex2chtml!(preamble);
				if (out instanceof Promise) {
					void out.catch(() => {
						new Notice("LaTeX macro error — check macro definitions in plugin settings.");
					});
				}
			} catch {
				new Notice("LaTeX macro error — check macro definitions in plugin settings.");
			}
		};

		if (MathJax.tex2chtml !== undefined) {
			run();
		} else if (MathJax.startup?.defaultReady) {
			this.mathJaxReadyPrevious = MathJax.startup.ready;
			this.mathJaxReadyPatched = true;
			MathJax.startup.ready = () => {
				MathJax.startup.defaultReady();
				run();
			};
		} else {
			new Notice("Math typesetting isn't ready; LaTeX macros may not apply until you reload Obsidian.");
		}
	}

	/**
	 * Uses Obsidian's `renderMath` + `finishRenderMath` so MathJax styles flush (required for visible CHTML).
	 * Raw `tex2chtml()` or markdown without `finishRenderMath` often yields invisible math in Settings.
	 */
	async previewMacroInElement(el: HTMLElement, fullTex: string): Promise<void> {
		el.empty();
		el.removeClass("latex-macros-preview-error");
		const trimmed = fullTex.trim();
		if (!trimmed) {
			el.createDiv({
				cls: "latex-macros-preview-placeholder",
				text: "—",
			});
			return;
		}

		try {
			await loadMathJax();
			const mount = el.createDiv({cls: "latex-macros-preview-md"});
			const inner = stripInlineMathDelimiters(trimmed);
			const mjx = renderMath(inner, false);
			mount.appendChild(mjx);
			await finishRenderMath();
		} catch {
			el.addClass("latex-macros-preview-error");
			el.createDiv({
				cls: "latex-macros-preview-error-msg",
				text: "Preview error",
			});
		}
	}
}
