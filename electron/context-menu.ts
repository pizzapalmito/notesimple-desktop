import type { ContextMenuParams, MenuItemConstructorOptions, WebContents } from 'electron';

/** Keep native spell-check replacements tied to Chromium's right-click selection. */
export function editorContextMenu(contents: WebContents, params: ContextMenuParams): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];
  if (params.isEditable && params.misspelledWord) {
    for (const suggestion of params.dictionarySuggestions) {
      items.push({ label: suggestion.replace(/&/g, '&&'), click: () => contents.replaceMisspelling(suggestion) });
    }
    if (!params.dictionarySuggestions.length) items.push({ label: 'No spelling suggestions', enabled: false });
    items.push({ label: 'Add to dictionary', click: () => { contents.session.addWordToSpellCheckerDictionary(params.misspelledWord); } });
    items.push({ type: 'separator' });
  }
  const action = (label: string, key: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll', enabled = true): MenuItemConstructorOptions => ({ label, enabled, click: () => contents[key]() });
  if (params.isEditable) {
    items.push(action('Undo', 'undo', params.editFlags.canUndo), action('Redo', 'redo', params.editFlags.canRedo), { type: 'separator' });
    items.push(action('Cut', 'cut', params.editFlags.canCut), action('Copy', 'copy', params.editFlags.canCopy), action('Paste', 'paste', params.editFlags.canPaste), { type: 'separator' }, action('Select All', 'selectAll', params.editFlags.canSelectAll));
  } else if (params.selectionText) {
    items.push(action('Copy', 'copy', params.editFlags.canCopy), action('Select All', 'selectAll'));
  }
  return items;
}
