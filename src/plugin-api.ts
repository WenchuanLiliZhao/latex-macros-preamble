import type {Plugin} from "obsidian";
import type {LatexMacrosPluginSettings} from "./plugin-settings-types";

/**
 * Settings tab surface + Obsidian `Plugin` instance API (so `implements` does not hide `addSettingTab`, etc.).
 */
export interface LatexMacrosPluginApi extends Plugin {
	settings: LatexMacrosPluginSettings;
	saveSettings(): Promise<void>;
	applyPreamble(): Promise<void>;
	previewMacroInElement(el: HTMLElement, fullTex: string): Promise<void>;
}
