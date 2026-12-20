import { useEffect, useState } from "react";
import { Layers, Loader2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DEFAULT_COLOR_PALETTE,
  Frame,
  FrameColorVariant,
  createColorId,
  guessColorFromText,
} from "@/types/catalog";
import { getOptimizedImageUrl } from "@/lib/imageUpload";
import { FrameMutationInput } from "@/hooks/useFrames";
import { toast } from "sonner";

/**
 * Extracts base model reference and color code from Böhnke-style codes.
 * Examples:
 *  - "91054 4737" -> { base: "91054", colorCode: "4737" }
 *  - "BK-101 C2"  -> { base: "BK-101", colorCode: "C2" }
 *  - "SW204-C1"   -> { base: "SW204", colorCode: "C1" }
 */
export function splitBaseReferenceAndColorCode(refCode: string): {
  base: string;
  colorCode: string;
} {
  const trimmed = refCode.trim().toUpperCase().replace(/\s+/g, " ");

  // Pattern 1: "91054 4737" or "91054-4737" or "91054 4737 50-17-135"
  const spaceNumMatch = trimmed.match(/^([A-Z0-9]{3,10})[\s-]+([A-Z]?\d{1,5}[A-Z]?)(?:\s.*)?$/);
  if (spaceNumMatch) {
    return {
      base: spaceNumMatch[1],
      colorCode: spaceNumMatch[2],
    };
  }

  // Pattern 2: trailing C1 / COR 2
  const cMatch = trimmed.match(/^(.+?)[\s-_/](C\d{1,3}[A-Z]?)$/i);
  if (cMatch) {
    return {
      base: cMatch[1].trim(),
      colorCode: cMatch[2].toUpperCase(),
    };
  }

  return { base: trimmed, colorCode: "" };
}

/**
 * Groups existing separate frames that share the same base reference code.
 */
export function detectDuplicateModelGroups(frames: Frame[]): {
  baseReference: string;
  frames: Frame[];
}[] {
  const map = new Map<string, Frame[]>();
  for (const frame of frames) {
    const { base } = splitBaseReferenceAndColorCode(frame.reference_code);
    if (!base || base.length < 3) continue;
    const key = `${frame.category}::${base}`;
    const list = map.get(key) || [];
    list.push(frame);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .filter(([, group]) => group.length >= 2)
    .map(([key, group]) => ({
      baseReference: key.split("::")[1],
      frames: group.sort((a, b) => a.reference_code.localeCompare(b.reference_code)),
    }))
    .sort((a, b) => a.baseReference.localeCompare(b.baseReference));
}

interface VariantDraft {
  sourceFrameId: string;
  originalRef: string;
  imageUrl: string;
  colorName: string;
  colorHex: string;
  colorCode: string;
  inStock: boolean;
}

interface MergeFramesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  framesToMerge: Frame[];
  onMergeConfirm: (
    primaryFrameId: string,
    duplicateIdsToDelete: string[],
    mergedPayload: Partial<FrameMutationInput>
  ) => Promise<void>;
}

export function MergeFramesDialog({
  open,
  onOpenChange,
  framesToMerge,
  onMergeConfirm,
}: MergeFramesDialogProps) {
  const [baseReference, setBaseReference] = useState("");
  const [primaryId, setPrimaryId] = useState("");
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || framesToMerge.length < 2) return;

    const parsedFirst = splitBaseReferenceAndColorCode(framesToMerge[0].reference_code);
    setBaseReference(parsedFirst.base);
    setPrimaryId(framesToMerge[0].id);

    const drafts: VariantDraft[] = [];
    framesToMerge.forEach((f, idx) => {
      // If frame already had variants, preserve them; otherwise turn the frame itself into a color variant
      if (f.colors && f.colors.length > 0) {
        f.colors.forEach((c) => {
          drafts.push({
            sourceFrameId: f.id,
            originalRef: f.reference_code,
            imageUrl: c.image_url || f.image_url,
            colorName: c.name,
            colorHex: c.hex,
            colorCode: c.code || splitBaseReferenceAndColorCode(f.reference_code).colorCode,
            inStock: c.in_stock !== false && f.quantity > 0,
          });
        });
      } else {
        const { colorCode } = splitBaseReferenceAndColorCode(f.reference_code);
        const guessed = guessColorFromText(f.reference_code);
        const fallbackPalette = DEFAULT_COLOR_PALETTE[idx % DEFAULT_COLOR_PALETTE.length];
        drafts.push({
          sourceFrameId: f.id,
          originalRef: f.reference_code,
          imageUrl: f.image_url,
          colorName: guessed?.name || (colorCode ? `Cor ${colorCode}` : fallbackPalette.name),
          colorHex: guessed?.hex || fallbackPalette.hex,
          colorCode: colorCode || `C${idx + 1}`,
          inStock: f.quantity > 0,
        });
      }
    });

    setVariants(drafts);
  }, [open, framesToMerge]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baseReference.trim() || framesToMerge.length < 2) return;

    setBusy(true);
    try {
      const primaryFrame =
        framesToMerge.find((f) => f.id === primaryId) || framesToMerge[0];
      const duplicateIds = framesToMerge
        .filter((f) => f.id !== primaryFrame.id)
        .map((f) => f.id);

      const primaryVariant =
        variants.find((v) => v.sourceFrameId === primaryFrame.id) || variants[0];

      const mergedColors: FrameColorVariant[] = variants.map((v, idx) => ({
        id: `${createColorId(v.colorName)}-${v.colorCode || idx + 1}`.toLowerCase(),
        name: v.colorName.trim() || `Cor ${idx + 1}`,
        hex: v.colorHex || "#141414",
        code: v.colorCode.trim().toUpperCase() || undefined,
        image_url: v.imageUrl,
        in_stock: v.inStock,
      }));

      const totalStock = framesToMerge.reduce((sum, f) => sum + (f.quantity || 0), 0);

      await onMergeConfirm(primaryFrame.id, duplicateIds, {
        reference_code: baseReference.trim().toUpperCase(),
        image_url: primaryVariant?.imageUrl || primaryFrame.image_url,
        colors: mergedColors,
        quantity: Math.max(totalStock, mergedColors.some((c) => c.in_stock) ? 1 : 0),
      });

      toast.success(
        `${framesToMerge.length} itens unificados no modelo ${baseReference.trim().toUpperCase()}!`
      );
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao unificar modelos.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl p-0 overflow-hidden bg-white border border-neutral-200 rounded-none max-h-[90vh] flex flex-col">
        <div className="bg-black px-6 py-5 flex items-center gap-2.5 text-white">
          <Layers className="w-4 h-4" />
          <DialogTitle className="font-display text-base tracking-[0.22em] uppercase font-normal">
            Unificar {framesToMerge.length} Itens em 1 Modelo com Cores
          </DialogTitle>
        </div>

        <form onSubmit={handleConfirm} className="overflow-y-auto p-6 space-y-6">
          <div className="bg-studio border border-neutral-200 p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex-1">
              <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                Referência Principal do Modelo Unificado *
              </label>
              <input
                required
                value={baseReference}
                onChange={(e) => setBaseReference(e.target.value.toUpperCase())}
                placeholder="Ex: 91054"
                className="w-full px-3 py-2 text-sm font-semibold uppercase tracking-wider border border-neutral-300 bg-white focus:border-black focus:outline-none"
              />
            </div>
            <p className="text-[11px] text-neutral-500 max-w-xs leading-relaxed">
              Todas as fotos abaixo viram opções clicáveis de cor dentro de{" "}
              <strong>{baseReference || "um único card"}</strong> na vitrine.
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-neutral-500">
              Ajuste o nome, código e cor da bolinha de cada foto:
            </p>

            {variants.map((variant, index) => {
              const isCover = variant.sourceFrameId === primaryId;
              return (
                <div
                  key={`${variant.sourceFrameId}-${index}`}
                  className={`border p-3 flex flex-col sm:flex-row sm:items-center gap-3 ${
                    isCover ? "border-black bg-neutral-50/70" : "border-neutral-200 bg-white"
                  }`}
                >
                  <div className="w-24 h-16 bg-studio flex items-center justify-center p-1.5 shrink-0">
                    <img
                      src={getOptimizedImageUrl(variant.imageUrl, 240)}
                      alt={variant.originalRef}
                      className="w-full h-full object-contain mix-blend-multiply"
                    />
                  </div>

                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-5 flex items-center gap-2">
                      <input
                        type="color"
                        value={variant.colorHex}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((v, i) =>
                              i === index ? { ...v, colorHex: e.target.value } : v
                            )
                          )
                        }
                        className="w-7 h-7 cursor-pointer border border-neutral-200 shrink-0"
                        title="Cor da bolinha"
                      />
                      <div className="flex-1 min-w-0">
                        <label className="text-[9px] uppercase tracking-wider text-neutral-400 block">
                          Nome da Cor (ex: Cristal, Preto)
                        </label>
                        <input
                          value={variant.colorName}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((v, i) =>
                                i === index ? { ...v, colorName: e.target.value } : v
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-xs border border-neutral-300 focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="text-[9px] uppercase tracking-wider text-neutral-400 block">
                        Atalho de Cor
                      </label>
                      <select
                        value=""
                        onChange={(e) => {
                          const preset = DEFAULT_COLOR_PALETTE.find(
                            (p) => p.name === e.target.value
                          );
                          if (!preset) return;
                          setVariants((prev) =>
                            prev.map((v, i) =>
                              i === index
                                ? { ...v, colorName: preset.name, colorHex: preset.hex }
                                : v
                            )
                          );
                        }}
                        className="w-full px-1.5 py-1 text-[11px] border border-neutral-200 bg-white"
                      >
                        <option value="">Escolher cor...</option>
                        {DEFAULT_COLOR_PALETTE.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-[9px] uppercase tracking-wider text-neutral-400 block">
                        Cód. Cor
                      </label>
                      <input
                        value={variant.colorCode}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((v, i) =>
                              i === index
                                ? { ...v, colorCode: e.target.value.toUpperCase() }
                                : v
                            )
                          )
                        }
                        className="w-full px-2 py-1 text-xs uppercase border border-neutral-300 focus:border-black focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2 flex sm:flex-col items-center sm:items-end justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setPrimaryId(variant.sourceFrameId)}
                        className={`text-[9px] uppercase tracking-wider px-2 py-1 border ${
                          isCover
                            ? "bg-black text-white border-black"
                            : "border-neutral-200 text-neutral-500 hover:border-black"
                        }`}
                      >
                        {isCover ? "Foto Capa" : "Definir Capa"}
                      </button>
                      <span className="text-[9px] text-neutral-400 truncate max-w-[90px]">
                        Era: {variant.originalRef}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-neutral-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-5 py-2.5 text-[11px] uppercase tracking-[0.18em] border border-neutral-300 text-neutral-600 hover:border-black"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-7 py-2.5 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.2em] hover:bg-neutral-800 disabled:opacity-60 inline-flex items-center gap-2"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Unificar Agora
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
