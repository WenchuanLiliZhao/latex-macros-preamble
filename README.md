# LaTeX macro preamble

The plugin id is `latex-macros-preamble`. It defines global macros for MathJax, the engine Obsidian uses for inline `$...$` and display `$$...$$` math. A macro is a command name, written without a leading backslash, and a definition. The number of arguments is the highest `#1`, `#2`, … placeholder in the definition. The plugin emits `\newcommand{\name}[n]{...}` and registers that preamble when MathJax loads.

Settings holds the list. Each row has a command name, a definition, a usage note, and a preview. The preview is rendered with Obsidian's `renderMath` and `finishRenderMath`, so it matches a note. The usage note and the preview are kept for the settings tab, and are omitted from the preamble sent to MathJax. Where the stored data is still an older `preamble` string, lines that are `\newcommand` or `\renewcommand` are read into the list on load.

The settings tab can write the macros, including the usage notes, into the vault as a Cursor command, a Cursor rule, a Cursor skill, and a Claude skill. Each export overwrites its target. The paths are vault-relative, use forward slashes, and may not contain `..`.

The macros are global to the vault, and only what MathJax accepts is applied.

`LatexMacrosPlugin` implements `LatexMacrosPluginApi` in `src/plugin-api.ts`: `settings`, `saveSettings()`, `applyPreamble()`, and `previewMacroInElement()`.

## This library

This directory is a clone of <https://github.com/WenchuanLiliZhao/latex-macros-preamble>. Obsidian loads the built files from `../../mk-obsidian/.obsidian/plugins/latex-macros-preamble/`.

The install copies three files: `main.js`, `manifest.json`, and `styles.css`. The file `data.json` in the vault folder is separate from the plugin. It holds the macros of `notation.macros` in `../../phereclus-ws/settings.json`. An install or an update leaves it in place. Copying `data.json`, or replacing it with the sample macros in `DEFAULT_SETTINGS`, would discard that list.

`../../mk-obsidian/.obsidian/community-plugins.json` lists `latex-macros-preamble`. Without that entry the copied files do not load. The same install is stated in `../AGENTS.md`. Before changing the source, read `AGENTS.md` in this directory.

## Build

In this directory:

```bash
npm install
npm run build
```

`npm run dev` rebuilds `main.js` as the source changes. `npm run lint` runs eslint.

## Install

From this directory, after the build:

```bash
mkdir -p ../../mk-obsidian/.obsidian/plugins/latex-macros-preamble
cp main.js manifest.json styles.css \
  ../../mk-obsidian/.obsidian/plugins/latex-macros-preamble/
```

Reload Obsidian after the copy, so MathJax reads the new `main.js`.

To take an upstream revision, run `git pull` in this directory, then `npm install` and `npm run build`, and run the copy again.
