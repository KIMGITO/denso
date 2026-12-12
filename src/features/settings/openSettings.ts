// src/features/settings/openSettings.ts
// Open one Settings section from anywhere: a gear link on another screen, global search, a button.
import { useUiStore } from '../../stores/uiStore';
import type { SettingsSectionId } from './sections';

export function openSettings(section: SettingsSectionId): void {
  const ui = useUiStore.getState();
  ui.setActiveTab('settings');
  ui.setSearchTarget({ kind: 'settings', section });
}
