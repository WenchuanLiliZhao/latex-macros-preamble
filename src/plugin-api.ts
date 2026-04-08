import type {Plugin} from "obsidian";
import type {MacroRule} from "./macros";

/**
 * Settings tab surface + Obsidian `Plugin` instance API (so `implements` does not hide `addSettingTab`, etc.).
 */
export interface LatexMacrosPluginApi extends Plugin {
	settings: {macros: MacroRule[]};
	saveSettings(): Promise<void>;
	applyPreamble(): Promise<void>;
	previewMacroInElement(el: HTMLElement, fullTex: string): Promise<void>;
}
