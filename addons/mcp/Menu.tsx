import { useEffect, useState } from 'react';
import { Icon } from '../../src/Icon';

export function BridgeMenu({ fail }: { fail(message: string): void }) {
  const [enabled, setEnabled] = useState<boolean>();
  const [changing, setChanging] = useState(false);
  const api = window.desktop.mcp!;
  useEffect(() => { void api.enabled().then(setEnabled).catch(error => fail(String(error))); }, [api, fail]);
  async function toggle() {
    setChanging(true);
    try { setEnabled(await api.setEnabled(!enabled)); }
    catch (error) { fail('Could not change the local MCP setting. ' + String(error)); }
    finally { setChanging(false); }
  }
  return <button role="menuitemcheckbox" aria-label="Local MCP bridge" aria-checked={enabled ?? false}
    disabled={changing || enabled === undefined} onClick={() => void toggle()}>
    <span className="check-slot" aria-hidden="true">{enabled && <Icon name="check" size={18} />}</span>
    <span>Local MCP bridge</span>
    <span className="menu-setting-state" aria-hidden="true">{enabled ? 'On' : 'Off'}</span>
  </button>;
}
