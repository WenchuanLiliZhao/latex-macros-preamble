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
		const preamble = buildPreambleFromMacros(this.settings.macros).trim();
		if (!preamble) return;

		await loadMathJax();
		const MathJax = getMathJax();
		if (!MathJax) {
			console.warn("latex-macros: MathJax not available after loadMathJax()");
			return;
		}

		const run = () => {
			try {
				const out = MathJax.tex2chtml!(preamble);
				if (out instanceof Promise) {
					void out.catch((e: unknown) => {
						console.error("latex-macros: invalid preamble", e);
						new Notice("LaTeX macro error — check plugin settings and the console.");
					});
				}
			} catch (e) {
				console.error("latex-macros: invalid preamble", e);
				new Notice("LaTeX macro error — check plugin settings and the console.");
			}
		};

		if (MathJax.tex2chtml !== undefined) {
			run();
		} else if (MathJax.startup?.defaultReady) {
			MathJax.startup.ready = () => {
				MathJax.startup.defaultReady();
				run();
			};
		} else {
			console.warn("latex-macros: MathJax has no tex2chtml and no startup hook");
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
		} catch (e) {
			console.error("latex-macros: preview render failed", e);
			el.addClass("latex-macros-preview-error");
			el.createDiv({
				cls: "latex-macros-preview-error-msg",
				text: "Preview error",
			});
		}
	}
}
