import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { lintGutter, setDiagnostics } from "@codemirror/lint";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

const colors = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword], color: "#f0a868" }, { tag: [t.string, t.special(t.string), t.regexp], color: "#a9cf8d" }, { tag: [t.number, t.bool, t.null], color: "#e9c46a" },
  { tag: t.comment, color: "#8f9a97", fontStyle: "italic" }, { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#7cc7d6" }, { tag: [t.variableName, t.propertyName], color: "#e6e2d6" }, { tag: [t.operator, t.punctuation, t.bracket], color: "#b9bdb4" },
]);
const theme = EditorView.theme({
  "&": { color: "#e6e2d6", backgroundColor: "transparent", height: "100%", fontSize: "var(--code)" }, ".cm-scroller": { fontFamily: "'JetBrains Mono', ui-monospace, monospace", lineHeight: "1.6" }, ".cm-content": { caretColor: "#f3b73f", padding: "10px 0" }, "&.cm-focused": { outline: "none" },
  ".cm-gutters": { backgroundColor: "transparent", color: "#7f8a87", border: "none" }, ".cm-activeLine": { backgroundColor: "#ffffff0a" }, ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#d9d4c7" }, ".cm-cursor": { borderLeftColor: "#f3b73f", borderLeftWidth: "2px" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "#2f6f69aa" }, "&.cm-focused .cm-matchingBracket": { backgroundColor: "#f3b73f33", outline: "1px solid #f3b73f88" }, ".cm-lintRange-error": { textDecoration: "underline wavy #ff8566" }, ".cm-tooltip": { backgroundColor: "#20272a", color: "#ece6d8", border: "1px solid #3a4447" }, ".cm-diagnostic-error": { borderLeft: "3px solid #ff8566" },
}, { dark: true });

/** The editor at every desk. Escape leaves the desk, and Tab indents, as people expect while writing code. */
export const editorSetup = (run: () => void, leave: () => void, key: () => void): Extension => [
  lineNumbers(), highlightActiveLineGutter(), history(), drawSelection(), indentOnInput(), bracketMatching(), highlightActiveLine(), lintGutter(), javascript(), syntaxHighlighting(colors), theme, indentUnit.of("  "), EditorState.tabSize.of(2), EditorView.lineWrapping,
  Prec.highest(keymap.of([{ key: "Mod-Enter", run: () => { run(); return true; } }, { key: "Escape", run: () => { leave(); return true; } }])), keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
  EditorView.contentAttributes.of({ "aria-label": "Code", spellcheck: "false", autocapitalize: "off", autocorrect: "off" }), EditorView.domEventHandlers({ keydown: (e) => { if (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter") key(); return false; } }),
];
/** The browser's own completion would only get in the way. */
export const autocompletionOff: Extension = EditorView.contentAttributes.of({ autocomplete: "off" });
/** Underlines the line an error came from, or clears it. */
export function markLine(v: EditorView, line?: number, message?: string): void { if (!line || line > v.state.doc.lines) { v.dispatch(setDiagnostics(v.state, [])); return; } const l = v.state.doc.line(line); v.dispatch(setDiagnostics(v.state, [{ from: l.from, to: Math.max(l.from + 1, l.to) > v.state.doc.length ? v.state.doc.length : Math.max(l.from, l.to), severity: "error", message: message ?? "Something is wrong here" }])); }
