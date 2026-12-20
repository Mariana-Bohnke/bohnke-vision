import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Frame, FrameColorVariant, normalizeFrameColors } from "@/types/catalog";

export type { Frame, FrameColorVariant };

export interface FrameMutationInput {
  reference_code: string;
  image_url: string;
  category: string;
  subcategory: string | null;
  quantity: number;
  gender: string | null;
  colors?: FrameColorVariant[];
  description?: string | null;
  is_featured?: boolean;
}

export function useFrames() {
  const [data, setData] = useState<Frame[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [supportsColorColumn, setSupportsColorColumn] = useState(true);

  const refresh = useCallback(async () => {
    setErrorMessage(null);
    try {
      const { data: rows, error } = await supabase
        .from("frames")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      const list = (rows || []) as Record<string, unknown>[];
      if (list.length > 0 && !("colors" in list[0])) {
        setSupportsColorColumn(false);
      } else {
        setSupportsColorColumn(true);
      }

      const normalized: Frame[] = list.map((row) => ({
        id: String(row.id),
        created_at: String(row.created_at || new Date().toISOString()),
        reference_code: String(row.reference_code || ""),
        image_url: String(row.image_url || ""),
        category: String(row.category || "Bohnke"),
        subcategory: row.subcategory ? String(row.subcategory) : null,
        quantity: typeof row.quantity === "number" ? row.quantity : 1,
        gender: row.gender ? String(row.gender) : "Unissex",
        colors: normalizeFrameColors(row.colors),
        description: row.description ? String(row.description) : null,
        is_featured: Boolean(row.is_featured),
      }));

      setData(normalized);
    } catch (error: any) {
      console.error("Erro ao buscar óculos:", error);
      setErrorMessage(error?.message || "Erro ao carregar catálogo");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createFrame = async (payload: FrameMutationInput) => {
    const fullRecord: Record<string, unknown> = {
      reference_code: payload.reference_code.trim().toUpperCase(),
      image_url: payload.image_url,
      category: payload.category,
      subcategory: payload.subcategory || null,
      quantity: payload.quantity,
      gender: payload.gender || "Unissex",
      colors: payload.colors || [],
      description: payload.description || null,
      is_featured: Boolean(payload.is_featured),
    };

    const { error } = await supabase.from("frames").insert(fullRecord);

    if (error && /column .* does not exist/i.test(error.message)) {
      // Fallback for pre-migration schema
      const legacyRecord = {
        reference_code: fullRecord.reference_code,
        image_url: fullRecord.image_url,
        category: fullRecord.category,
        subcategory: fullRecord.subcategory,
        quantity: fullRecord.quantity,
        gender: fullRecord.gender,
      };
      const { error: legacyErr } = await supabase.from("frames").insert(legacyRecord);
      if (legacyErr) throw legacyErr;
      setSupportsColorColumn(false);
    } else if (error) {
      throw error;
    }

    await refresh();
  };

  const updateFrame = async (id: string, payload: Partial<FrameMutationInput>) => {
    const updateRecord: Record<string, unknown> = {};
    if (payload.reference_code !== undefined) {
      updateRecord.reference_code = payload.reference_code.trim().toUpperCase();
    }
    if (payload.image_url !== undefined) updateRecord.image_url = payload.image_url;
    if (payload.category !== undefined) updateRecord.category = payload.category;
    if (payload.subcategory !== undefined) updateRecord.subcategory = payload.subcategory;
    if (payload.quantity !== undefined) updateRecord.quantity = payload.quantity;
    if (payload.gender !== undefined) updateRecord.gender = payload.gender;
    if (payload.colors !== undefined) updateRecord.colors = payload.colors;
    if (payload.description !== undefined) updateRecord.description = payload.description;
    if (payload.is_featured !== undefined) updateRecord.is_featured = payload.is_featured;

    const { error } = await supabase.from("frames").update(updateRecord).eq("id", id);

    if (error && /column .* does not exist/i.test(error.message)) {
      const { colors: _c, description: _d, is_featured: _f, ...legacyFields } = updateRecord;
      const { error: legacyErr } = await supabase
        .from("frames")
        .update(legacyFields)
        .eq("id", id);
      if (legacyErr) throw legacyErr;
      setSupportsColorColumn(false);
    } else if (error) {
      throw error;
    }

    await refresh();
  };

  const deleteFrame = async (id: string) => {
    const { error } = await supabase.from("frames").delete().eq("id", id);
    if (error) throw error;
    await refresh();
  };

  const bulkDeleteFrames = async (ids: string[]) => {
    if (!ids.length) return;
    const { error } = await supabase.from("frames").delete().in("id", ids);
    if (error) throw error;
    await refresh();
  };

  const bulkSetStock = async (ids: string[], quantity: number) => {
    if (!ids.length) return;
    const { error } = await supabase.from("frames").update({ quantity }).in("id", ids);
    if (error) throw error;
    await refresh();
  };

  return {
    data,
    isLoading,
    errorMessage,
    supportsColorColumn,
    refresh,
    createFrame,
    updateFrame,
    deleteFrame,
    bulkDeleteFrames,
    bulkSetStock,
  };
}