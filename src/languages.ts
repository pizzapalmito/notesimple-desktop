import { LanguageDescription, LanguageSupport, StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { python } from '@codemirror/lang-python';
import { commonLisp } from '@codemirror/legacy-modes/mode/commonlisp';
import { languages } from '@codemirror/language-data';
import { tags } from '@lezer/highlight';
import type { Preferences } from './shared';

export const isLisp = (name: string) => /^(auto-?lisp|lisp|common-lisp|commonlisp|cl)$/i.test(name);
export const isPython = (name: string) => /^(python|py)$/i.test(name);
const lisp = StreamLanguage.define({
  ...commonLisp,
  token(stream, state) {
    const style = commonLisp.token(stream, state);
    const word = stream.current();
    if (/^(vla[xr]?-|vl-|ssget$|sslength$|princ$|prompt$|entget$|entmod$|entmake$|entsel$|command$|setvar$|getvar$|setq$|defun$)/i.test(word)) return /^(defun|setq)$/i.test(word) ? 'keyword' : 'builtin';
    return style;
  },
});
export const codeLanguages = [
  LanguageDescription.of({ name: 'AutoLISP', alias: ['lisp', 'autolisp', 'auto-lisp', 'common-lisp', 'commonlisp', 'cl'], extensions: ['lsp', 'lisp'], load: async () => new LanguageSupport(lisp, [EditorView.editorAttributes.of({ 'data-code-language': 'lisp' })]) }),
  LanguageDescription.of({ name: 'Python', alias: ['python', 'py'], extensions: ['py'], load: async () => new LanguageSupport(python().language, [EditorView.editorAttributes.of({ 'data-code-language': 'python' })]) }),
  ...languages.filter((language) => !/^(common lisp|python)$/i.test(language.name)),
];
export function sourceLanguages(preferences: Preferences) {
  return codeLanguages.filter((language) => !(isLisp(language.name) && !preferences.lispColor) && !(isPython(language.name) && !preferences.pythonColor));
}
export const codeStyle = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], class: 'tok-keyword' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], class: 'tok-string' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], class: 'tok-comment' },
  { tag: [tags.number, tags.bool, tags.null], class: 'tok-number' },
  { tag: [tags.function(tags.variableName), tags.standard(tags.variableName), tags.typeName, tags.className], class: 'tok-function' },
  { tag: [tags.heading], fontWeight: 'bold', class: 'tok-heading' },
  { tag: [tags.strong], fontWeight: 'bold' },
  { tag: [tags.emphasis], fontStyle: 'italic' },
  { tag: [tags.link, tags.url], class: 'tok-link', textDecoration: 'underline' },
]));
