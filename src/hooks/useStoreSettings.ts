import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { DEFAULT_STORE_SETTINGS, StoreSettings } from "@/types/catalog";

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [tableAvailable, setTableAvailable] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("store_settings")
        .select("*")
        .eq("id", "default")
        .maybeSingle();

      if (error) {
        // Table not migrated yet — fall back silently to defaults
        setTableAvailable(false);
        setSettings(DEFAULT_STORE_SETTINGS);
        return;
      }

      setTableAvailable(true);
      if (data) {
        setSettings({
          id: data.id || "default",
          store_name: data.store_name || DEFAULT_STORE_SETTINGS.store_name,
          whatsapp_number: data.whatsapp_number || DEFAULT_STORE_SETTINGS.whatsapp_number,
          hero_title: data.hero_title || DEFAULT_STORE_SETTINGS.hero_title,
          hero_subtitle: data.hero_subtitle || DEFAULT_STORE_SETTINGS.hero_subtitle,
          cloudinary_cloud_name:
            data.cloudinary_cloud_name || DEFAULT_STORE_SETTINGS.cloudinary_cloud_name,
          cloudinary_upload_preset:
            data.cloudinary_upload_preset || DEFAULT_STORE_SETTINGS.cloudinary_upload_preset,
        });
      }
    } catch {
      setTableAvailable(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const saveSettings = async (next: Partial<StoreSettings>) => {
    const merged: StoreSettings = {
      ...settings,
      ...next,
      id: "default",
    };

    const { error } = await supabase.from("store_settings").upsert(
      {
        id: "default",
        store_name: merged.store_name,
        whatsapp_number: merged.whatsapp_number,
        hero_title: merged.hero_title,
        hero_subtitle: merged.hero_subtitle,
        cloudinary_cloud_name: merged.cloudinary_cloud_name,
        cloudinary_upload_preset: merged.cloudinary_upload_preset,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    if (error) throw error;
    setSettings(merged);
    setTableAvailable(true);
    return merged;
  };

  return {
    settings,
    isLoading,
    tableAvailable,
    refresh,
    saveSettings,
  };
}
