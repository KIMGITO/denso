import { BusinessReceiptSettings } from "./types";
import { useBusinessStore } from "../../stores/businessStore";
import { receiptSettingsFor, SETTINGS_VERSION } from "../../../supabase/functions/shared/receipt/settings.ts";

// Reading the settings is shared with the email server: supabase/functions/shared/receipt/settings.ts.
export { defaultReceiptSettings, normalizeReceiptSettings, validCharsPerLine } from "../../../supabase/functions/shared/receipt/settings.ts";

export class ReceiptSettingsService {
  public static getSettings(businessId: string): BusinessReceiptSettings {
    const state = useBusinessStore.getState();
    const business = state.businesses.find((b) => b.id === businessId);
    return receiptSettingsFor(state.integrationConfigs["receipt"], business);
  }

  public static saveSettings(settings: BusinessReceiptSettings): Promise<void> {
    // The time zone is the business's, not a receipt setting.
    const { timeZone: _zone, ...saved } = settings;
    return useBusinessStore.getState().updateIntegrationConfig("receipt", { ...saved, settingsVersion: SETTINGS_VERSION });
  }
}
