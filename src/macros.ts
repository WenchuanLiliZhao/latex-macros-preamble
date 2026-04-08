/** One user-defined macro: name without leading backslash (e.g. "class" → \\class). */
export interface MacroRule {
	name: string;
	definition: string;
	/** Preview argument values for #1, #2, … (settings UI only). */
	previewArgs?: string[];
}

/** Default placeholder for preview argument #k (1-based): `x_1`, `x_2`, … */
export function defaultPreviewArg(index1Based: number): string {
	return `x_${index1Based}`;
}

/** Pad or trim `previewArgs` to length `n` using [defaultPreviewArg] for missing entries. */
export function ensurePreviewArgsLength(args: string[] | undefined, n: number): string[] {
	const out: string[] = [];
	for (let i = 1; i <= n; i++) {
		const v = args?.[i - 1];
		out.push(v !== undefined && v !== "" ? v : defaultPreviewArg(i));
	}
	return out;
}

/** Builds `$\displaystyle <call>$` for display; inner TeX (no `$`) is suitable for MathJax.tex2chtml. */
export function buildPreviewTexInner(name: string, previewArgs: string[]): string {
	const raw = name.replace(/^\\/, "").trim();
	if (!raw) return "";
	const n = previewArgs.length;
	if (n === 0) {
		return `\\displaystyle \\${raw}`;
	}
	const argsBraced = previewArgs.map((a) => `{${a}}`).join("");
	return `\\displaystyle \\${raw}${argsBraced}`;
}

/** Full inline math string including `$…$`. */
export function buildPreviewTexFull(name: string, previewArgs: string[]): string {
	const inner = buildPreviewTexInner(name, previewArgs);
	if (!inner) return "";
	return `$${inner}$`;
}

/** Highest #N placeholder in the definition; 0 if none. */
export function countArgPlaceholders(body: string): number {
	let max = 0;
	for (const m of body.matchAll(/#(\d+)/g)) {
		const digits = m[1];
		if (digits === undefined) continue;
		const n = parseInt(digits, 10);
		if (!Number.isNaN(n)) max = Math.max(max, n);
	}
	return max;
}

/** Normalize `previewArgs` length to match `#` placeholders in `definition`. */
export function alignMacroRule(m: MacroRule): MacroRule {
	const n = countArgPlaceholders(m.definition);
	return {
		name: m.name,
		definition: m.definition,
		previewArgs: ensurePreviewArgsLength(m.previewArgs, n),
	};
}

/** Build a [MacroRule] from persisted JSON (data.json `macros` entries). */
export function macroRuleFromStored(m: unknown): MacroRule {
	const o = m as {name?: string; definition?: string; previewArgs?: string[]};
	return alignMacroRule({
		name: typeof o?.name === "string" ? o.name : "",
		definition: typeof o?.definition === "string" ? o.definition : "",
		previewArgs: Array.isArray(o?.previewArgs)
			? o.previewArgs.filter((x): x is string => typeof x === "string")
			: undefined,
	});
}

/** Align every rule (e.g. after loading defaults or parsed preamble). */
export function alignMacroRules(macros: readonly MacroRule[]): MacroRule[] {
	return macros.map((m) => alignMacroRule({...m}));
}

export function macrosFromParsedOrDefaults(parsed: MacroRule[]): MacroRule[] {
	return parsed.length > 0 ? alignMacroRules(parsed) : alignMacroRules(DEFAULT_SETTINGS.macros);
}

export function macrosFromDefaults(): MacroRule[] {
	return alignMacroRules(DEFAULT_SETTINGS.macros);
}

export function buildPreambleFromMacros(macros: MacroRule[]): string {
	const lines: string[] = [];
	for (const m of macros) {
		const raw = m.name.replace(/^\\/, "").trim();
		if (!raw) continue;
		const def = m.definition;
		if (!def.trim()) continue;
		const arity = countArgPlaceholders(def);
		lines.push(`\\newcommand{\\${raw}}[${arity}]{${def}}`);
	}
	return lines.join("\n");
}

function skipControlSequence(s: string, start: number): number {
	let i = start;
	if (i >= s.length || s[i] !== "\\") return i;
	i++;
	if (i >= s.length) return i;
	const c0 = s.charAt(i);
	if (/[a-zA-Z]/.test(c0)) {
		while (i < s.length && /[a-zA-Z]/.test(s.charAt(i))) i++;
		return i;
	}
	return i + 1;
}

/** Parse a single-line \\newcommand / \\renewcommand (supports \\left\\{ … \\} in body). */
export function parseNewcommandLine(line: string): MacroRule | null {
	const trimmed = line.trim();
	let i = 0;
	if (trimmed.startsWith("\\renewcommand")) {
		i = "\\renewcommand".length;
	} else if (trimmed.startsWith("\\newcommand")) {
		i = "\\newcommand".length;
	} else {
		return null;
	}
	if (trimmed[i] === "*") i++;
	if (trimmed[i] !== "{") return null;
	i++;
	let name = "";
	while (i < trimmed.length && trimmed[i] !== "}") {
		name += trimmed[i];
		i++;
	}
	if (i >= trimmed.length || trimmed[i] !== "}") return null;
	i++;
	if (trimmed[i] === "[") {
		while (i < trimmed.length && trimmed[i] !== "]") i++;
		if (i >= trimmed.length) return null;
		i++;
	}
	if (trimmed[i] !== "{") return null;
	i++;
	const bodyStart = i;
	let depth = 1;
	while (i < trimmed.length && depth > 0) {
		if (trimmed[i] === "\\") {
			i = skipControlSequence(trimmed, i);
			continue;
		}
		if (trimmed[i] === "{") depth++;
		else if (trimmed[i] === "}") depth--;
		i++;
	}
	if (depth !== 0) return null;
	const body = trimmed.slice(bodyStart, i - 1);
	return {name: name.replace(/^\\/, ""), definition: body};
}

export function parseLegacyPreamble(preamble: string): MacroRule[] {
	const out: MacroRule[] = [];
	for (const line of preamble.split("\n")) {
		const parsed = parseNewcommandLine(line);
		if (parsed) out.push(parsed);
	}
	return out;
}

/** Persisted plugin settings (see data.json). */
export interface LatexMacrosSettings {
	macros: MacroRule[];
}

export const DEFAULT_SETTINGS: LatexMacrosSettings = {
	macros: [
		{
			name: "IsElement",
			definition: String.raw`\mathfrak{M}`,
		},
		{
			name: "Class",
			definition: String.raw`\left\{ #1 \right\}`,
			previewArgs: [String.raw`x : \phi(x)`],
		},
	],
};
