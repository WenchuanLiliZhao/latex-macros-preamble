import type {ExportArtifactPaths} from "./export-ai-artifacts";
import type {MacroRule} from "./macros";

/** Persisted plugin data shape (`data.json` + in-memory). */
export type LatexMacrosPluginSettings = {
	macros: MacroRule[];
	exportArtifactPaths: ExportArtifactPaths;
};
