import {normalizePath, type Vault} from "obsidian";
import {buildPreambleFromMacros, countArgPlaceholders, type MacroRule} from "./macros";

/** Vault-relative export targets (forward slashes, no `..`). */
export type ExportArtifactPaths = {
	cursorCommand: string;
	cursorRule: string;
	cursorSkill: string;
	claudeSkill: string;
};

/** Default paths under `.cursor` / `.claude`. */
export const DEFAULT_EXPORT_PATHS: ExportArtifactPaths = {
	cursorCommand: ".cursor/commands/check-latex-macros.md",
	cursorRule: ".cursor/rules/latex-macros.mdc",
	cursorSkill: ".cursor/skills/latex-macros/SKILL.md",
	claudeSkill: ".claude/skills/latex-macros/SKILL.md",
};

/** @deprecated Use DEFAULT_EXPORT_PATHS */
export const EXPORT_PATHS = DEFAULT_EXPORT_PATHS;

function sanitizeVaultRelativePath(raw: string | undefined, fallback: string): string {
	if (typeof raw !== "string") return fallback;
	const trimmed = raw.trim().replace(/^\/+/, "");
	if (!trimmed) return fallback;
	const norm = normalizePath(trimmed);
	const parts = norm.split("/").filter((p) => p.length > 0);
	if (parts.some((p) => p === "..")) return fallback;
	return norm;
}

/** Merge saved partial paths with defaults (safe for data.json). */
export function mergeExportPaths(partial?: Partial<ExportArtifactPaths> | null): ExportArtifactPaths {
	return {
		cursorCommand: sanitizeVaultRelativePath(partial?.cursorCommand, DEFAULT_EXPORT_PATHS.cursorCommand),
		cursorRule: sanitizeVaultRelativePath(partial?.cursorRule, DEFAULT_EXPORT_PATHS.cursorRule),
		cursorSkill: sanitizeVaultRelativePath(partial?.cursorSkill, DEFAULT_EXPORT_PATHS.cursorSkill),
		claudeSkill: sanitizeVaultRelativePath(partial?.claudeSkill, DEFAULT_EXPORT_PATHS.claudeSkill),
	};
}

/**
 * Validate user input in settings; empty → fallback. Rejects `..`.
 * Returns `null` if invalid (caller should show a notice and keep previous value).
 */
export function parseExportPathInput(raw: string, fallback: string): string | null {
	const trimmed = raw.trim().replace(/^\/+/, "");
	if (!trimmed) return fallback;
	const norm = normalizePath(trimmed);
	const parts = norm.split("/").filter((p) => p.length > 0);
	if (parts.some((p) => p === "..")) return null;
	return norm;
}

function parentDir(filePath: string): string {
	const n = normalizePath(filePath);
	const i = n.lastIndexOf("/");
	return i <= 0 ? "" : n.slice(0, i);
}

/** Creates each path segment under the vault root if missing. */
export async function ensureFolderRecursive(vault: Vault, folderPath: string): Promise<void> {
	const normalized = normalizePath(folderPath);
	if (!normalized || (await vault.adapter.exists(normalized))) return;
	const segments = normalized.split("/").filter(Boolean);
	let acc = "";
	for (const seg of segments) {
		acc = acc ? `${acc}/${seg}` : seg;
		if (await vault.adapter.exists(acc)) continue;
		try {
			await vault.createFolder(acc);
		} catch {
			if (!(await vault.adapter.exists(acc))) throw new Error(`Could not create folder: ${acc}`);
		}
	}
}

/**
 * Create or **overwrite** a UTF-8 text file under the vault (idempotent re-export).
 * Uses the adapter so repeat exports always replace content; avoids `create` failing when the file already exists.
 */
export async function writeVaultTextFile(vault: Vault, vaultRelativePath: string, data: string): Promise<void> {
	const path = normalizePath(vaultRelativePath);
	const dir = parentDir(path);
	if (dir) await ensureFolderRecursive(vault, dir);
	await vault.adapter.write(path, data);
}

/** Macros that actually participate in the MathJax preamble (same filter as [buildPreambleFromMacros]). */
export function macrosInPreamble(macros: readonly MacroRule[]): MacroRule[] {
	const out: MacroRule[] = [];
	for (const m of macros) {
		const raw = m.name.replace(/^\\/, "").trim();
		if (!raw || !m.definition.trim()) continue;
		out.push(m);
	}
	return out;
}

export function buildMacroCatalogMarkdown(macros: readonly MacroRule[]): string {
	const active = macrosInPreamble(macros);
	if (active.length === 0) {
		return "_No macros are currently defined for the preamble (add a command name and definition in the plugin settings)._";
	}

	const blocks: string[] = [];
	for (const m of active) {
		const cmd = m.name.replace(/^\\/, "").trim();
		const arity = countArgPlaceholders(m.definition);
		const lines: string[] = [];
		lines.push(`### \\${cmd}`);
		lines.push("");
		lines.push(`- **Arity:** ${arity} (from \`#1\` … in the definition)`);
		lines.push("");
		lines.push("**Definition:**");
		lines.push("");
		lines.push("```latex");
		lines.push(m.definition);
		lines.push("```");
		lines.push("");
		const usage = (m.usage ?? "").trim();
		if (usage !== "") {
			lines.push("**Usage (author notes):**");
			lines.push("");
			lines.push(usage);
			lines.push("");
		} else {
			lines.push("**Usage (author notes):** _(none)_");
			lines.push("");
		}
		const prev = (m.previewTex ?? "").trim();
		if (prev !== "") {
			lines.push("**Example (Preview LaTeX from settings, optional):**");
			lines.push("");
			lines.push("```latex");
			lines.push(prev);
			lines.push("```");
			lines.push("");
		}
		blocks.push(lines.join("\n"));
	}

	return ["## Macro catalog", "", ...blocks].join("\n");
}

export function buildPreambleBlock(macros: readonly MacroRule[]): string {
	const p = buildPreambleFromMacros([...macros]).trim();
	if (!p) return "_Preamble is empty._";
	return ["```latex", p, "```"].join("\n");
}

export function buildCursorCommandBody(catalog: string, preambleBlock: string): string {
	return [
		"# Check LaTeX macros (vault MathJax preamble)",
		"",
		"This vault defines **global MathJax macros** via the Obsidian plugin **LaTeX macro preamble** (`latex-macros-preamble`). When the user runs this command, verify that math they care about (selected text, a note, or a stated path) **uses those macros consistently** and respects each macro’s **usage** notes from the catalog below.",
		"",
		"## When the user runs this command",
		"",
		"1. **Scope**: Ask what to review if unclear (selection, current note, or paths/globs).",
		"2. **Ground truth**: Treat the macro catalog below as authoritative. The generated `\\newcommand` block is the actual preamble shape.",
		"3. **Check**:",
		"   - Custom commands in `$...$` / `$$...$$` should match defined macro **names** (after `\\`) unless they are standard LaTeX / MathJax / package commands.",
		"   - Flag invented `\\Foo` that is not in the catalog.",
		"   - When a macro has **usage** text, prefer phrasing and argument patterns consistent with that guidance.",
		"4. **Report**: Short summary, then a concrete list of issues with suggested fixes (valid TeX, aligned with definitions).",
		"5. **Accuracy**: Do not claim a macro exists unless it appears in the catalog.",
		"",
		"## Preamble (`\\newcommand` lines)",
		"",
		preambleBlock,
		"",
		catalog,
		"",
	].join("\n");
}

export function buildCursorRuleMdc(catalog: string, preambleBlock: string): string {
	const body = [
		"# Vault LaTeX macros (MathJax)",
		"",
		"This vault loads **global MathJax macros** from the Obsidian plugin **LaTeX macro preamble**. When editing Markdown math, prefer these commands; do not introduce conflicting custom `\\\\Command` names. Respect **usage** notes in the catalog when suggesting math.",
		"",
		"## Preamble (`\\newcommand` lines)",
		"",
		preambleBlock,
		"",
		catalog,
		"",
	].join("\n");

	return [
		"---",
		"description: Vault MathJax macros from LaTeX macro preamble; use when writing or reviewing math in notes.",
		"alwaysApply: true",
		"---",
		"",
		body,
	].join("\n");
}

export function buildCursorSkillMarkdown(catalog: string, preambleBlock: string): string {
	const body = [
		"# Vault LaTeX macros",
		"",
		"## When to use",
		"",
		"Use when editing or reviewing **Markdown math** in this vault: inline `$...$`, display `$$...$$`, or embedded LaTeX that goes through MathJax.",
		"",
		"## Instructions",
		"",
		"1. Treat the **macro catalog** below as the list of vault-defined `\\\\Command` names (plus standard LaTeX/MathJax).",
		"2. Prefer macros from the catalog over ad-hoc duplicates; align with **usage** notes when present.",
		"3. Flag undefined custom commands and suggest fixes using the given **definitions**.",
		"4. The **preamble** block matches what the plugin registers.",
		"",
		"## Preamble (`\\newcommand` lines)",
		"",
		preambleBlock,
		"",
		catalog,
		"",
	].join("\n");

	return [
		"---",
		"name: latex-macros",
		"description: >-",
		"  Apply this vault's MathJax macro definitions when writing or checking LaTeX math in Obsidian notes.",
		"---",
		"",
		body,
	].join("\n");
}

export function buildClaudeSkillMarkdown(catalog: string, preambleBlock: string): string {
	const body = [
		"# Vault LaTeX macros (Obsidian / MathJax)",
		"",
		"## When to use",
		"",
		"When the user works on **mathematical notation in Markdown** for this vault (notes that render with MathJax), apply the macro definitions and usage guidance below.",
		"",
		"## Instructions",
		"",
		"1. Use the **macro catalog** as the source of vault-specific `\\\\Command` names.",
		"2. Follow each macro’s **usage** notes when suggesting notation or wording.",
		"3. Do not invent extra custom commands with the same names but different meanings.",
		"4. Prefer fixes that match the **definition** bodies exactly.",
		"",
		"## Preamble (`\\newcommand` lines)",
		"",
		preambleBlock,
		"",
		catalog,
		"",
	].join("\n");

	return [
		"---",
		"name: latex-macros",
		"description: >-",
		"  Vault MathJax macros from Obsidian LaTeX macro preamble; use when writing or reviewing math in notes.",
		"---",
		"",
		body,
	].join("\n");
}

export async function exportCursorCommand(
	vault: Vault,
	macros: readonly MacroRule[],
	outPath: string,
): Promise<void> {
	const catalog = buildMacroCatalogMarkdown(macros);
	const preambleBlock = buildPreambleBlock(macros);
	await writeVaultTextFile(vault, outPath, buildCursorCommandBody(catalog, preambleBlock));
}

export async function exportCursorRule(
	vault: Vault,
	macros: readonly MacroRule[],
	outPath: string,
): Promise<void> {
	const catalog = buildMacroCatalogMarkdown(macros);
	const preambleBlock = buildPreambleBlock(macros);
	await writeVaultTextFile(vault, outPath, buildCursorRuleMdc(catalog, preambleBlock));
}

export async function exportCursorSkill(
	vault: Vault,
	macros: readonly MacroRule[],
	outPath: string,
): Promise<void> {
	const catalog = buildMacroCatalogMarkdown(macros);
	const preambleBlock = buildPreambleBlock(macros);
	await writeVaultTextFile(vault, outPath, buildCursorSkillMarkdown(catalog, preambleBlock));
}

export async function exportClaudeSkill(
	vault: Vault,
	macros: readonly MacroRule[],
	outPath: string,
): Promise<void> {
	const catalog = buildMacroCatalogMarkdown(macros);
	const preambleBlock = buildPreambleBlock(macros);
	await writeVaultTextFile(vault, outPath, buildClaudeSkillMarkdown(catalog, preambleBlock));
}
