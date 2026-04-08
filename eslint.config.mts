/// <reference types="node" />
import {dirname} from "path";
import {fileURLToPath} from "url";
import tseslint from "typescript-eslint";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";
import { globalIgnores } from "eslint/config";

const configDir = dirname(fileURLToPath(import.meta.url));

export default tseslint.config(
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: [
						'eslint.config.js',
						'manifest.json'
					]
				},
				tsconfigRootDir: configDir,
				extraFileExtensions: ['.json']
			},
		},
	},
	// Runtime-valid; types from eslint-plugin-obsidianmd don't match typescript-eslint spread expectations.
	...(obsidianmd.configs?.recommended as Parameters<typeof tseslint.config>[number][]),
	globalIgnores([
		"node_modules",
		"dev",
		"dist",
		"esbuild.config.mjs",
		"eslint.config.js",
		"version-bump.mjs",
		"versions.json",
		"main.js",
	]),
);
