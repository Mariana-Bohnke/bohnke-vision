import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2, Upload, Image as ImageIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DEFAULT_COLOR_PALETTE,
  Frame,
  FrameColorVariant,
  GENDERS,
  MENU_STRUCTURE,
  StoreSettings,
  createColorId,
} from "@/types/catalog";
import { uploadCatalogImage, getOptimizedImageUrl } from "@/lib/imageUpload";
import { FrameMutationInput } from "@/hooks/useFrames";
import { toast } from "sonner";

interface FrameFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialFrame?: Frame | null;
  settings: StoreSettings;
  onSave: (payload: FrameMutationInput, editingId?: string) => Promise<void>;
}

export function FrameFormDialog({
  open,
  onOpenChange,
  initialFrame,
  settings,
  onSave,
}: FrameFormDialogProps) {
  const isEditing = Boolean(initialFrame);

  const [loading, setLoading] = useState(false);
  const [reference, setReference] = useState("");
  const [category, setCategory] = useState("Bohnke");
  const [subcategory, setSubcategory] = useState("Acetato");
  const [gender, setGender] = useState("Feminino");
  const [quantity, setQuantity] = useState("1");
  const [description, setDescription] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);

  const [mainFile, setMainFile] = useState<File | null>(null);
  const [mainPreview, setMainPreview] = useState<string>("");

  const [colors, setColors] = useState<FrameColorVariant[]>([]);
  const [uploadingColorId, setUploadingColorId] = useState<string | null>(null);

  // New custom color inline inputs
  const [newColorName, setNewColorName] = useState("");
  const [newColorHex, setNewColorHex] = useState("#141414");
  const [newColorCode, setNewColorCode] = useState("");

  useEffect(() => {
    if (!open) return;
    if (initialFrame) {
      setReference(initialFrame.reference_code);
      setCategory(initialFrame.category || "Bohnke");
      setSubcategory(
        initialFrame.subcategory || MENU_STRUCTURE[initialFrame.category]?.[0] || ""
      );
      setGender(initialFrame.gender || "Unissex");
      setQuantity(String(initialFrame.quantity ?? 1));
      setDescription(initialFrame.description || "");
      setIsFeatured(Boolean(initialFrame.is_featured));
      setMainPreview(initialFrame.image_url);
      setMainFile(null);
      setColors(initialFrame.colors || []);
    } else {
      setReference("");
      setCategory("Bohnke");
      setSubcategory(MENU_STRUCTURE.Bohnke[0]);
      setGender("Feminino");
      setQuantity("1");
      setDescription("");
      setIsFeatured(false);
      setMainPreview("");
      setMainFile(null);
      setColors([
        { id: "preto", name: "Preto", hex: "#141414", code: "C1", in_stock: true },
      ]);
    }
    setNewColorName("");
    setNewColorCode("");
  }, [open, initialFrame]);

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    setSubcategory(MENU_STRUCTURE[nextCategory]?.[0] || "");
  };

  const handleMainFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setMainFile(selected);
    setMainPreview(URL.createObjectURL(selected));
  };

  const handleAddPresetColor = (name: string, hex: string) => {
    if (colors.some((c) => c.name.toLowerCase() === name.toLowerCase())) return;
    setColors((prev) => [
      ...prev,
      {
        id: `${createColorId(name)}-${Date.now().toString(36)}`,
        name,
        hex,
        code: `C${prev.length + 1}`,
        in_stock: true,
      },
    ]);
  };

  const handleAddCustomColor = () => {
    if (!newColorName.trim()) return;
    setColors((prev) => [
      ...prev,
      {
        id: `${createColorId(newColorName)}-${Date.now().toString(36)}`,
        name: newColorName.trim(),
        hex: newColorHex,
        code: newColorCode.trim().toUpperCase() || `C${prev.length + 1}`,
        in_stock: true,
      },
    ]);
    setNewColorName("");
    setNewColorCode("");
  };

  const handleColorPhotoUpload = async (
    colorId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingColorId(colorId);
    try {
      const result = await uploadCatalogImage(file, {
        folder: category,
        fileBaseName: `${reference || "modelo"}-${colorId}`,
        cloudinary: {
          cloudName: settings.cloudinary_cloud_name,
          uploadPreset: settings.cloudinary_upload_preset,
        },
      });
      setColors((prev) =>
        prev.map((c) => (c.id === colorId ? { ...c, image_url: result.url } : c))
      );
      toast.success("Foto da cor enviada!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar foto da cor");
    } finally {
      setUploadingColorId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference.trim()) {
      toast.error("Informe o código de referência do modelo.");
      return;
    }
    if (!mainPreview && !mainFile) {
      toast.error("Selecione a foto principal do modelo.");
      return;
    }

    setLoading(true);
    try {
      let imageUrl = mainPreview;
      if (mainFile) {
        const uploaded = await uploadCatalogImage(mainFile, {
          folder: category,
          fileBaseName: reference,
          cloudinary: {
            cloudName: settings.cloudinary_cloud_name,
            uploadPreset: settings.cloudinary_upload_preset,
          },
        });
        imageUrl = uploaded.url;
      }

      await onSave(
        {
          reference_code: reference.trim().toUpperCase(),
          image_url: imageUrl,
          category,
          subcategory: subcategory || null,
          quantity: Math.max(0, parseInt(quantity, 10) || 0),
          gender,
          colors,
          description: description.trim() || null,
          is_featured: isFeatured,
        },
        initialFrame?.id
      );

      toast.success(
        isEditing ? "Modelo atualizado com sucesso!" : "Modelo cadastrado com sucesso!"
      );
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar modelo");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-white border border-neutral-200 rounded-none max-h-[92vh] flex flex-col">
        <div className="bg-black px-6 py-5 flex items-center justify-between">
          <DialogTitle className="text-white font-display text-base tracking-[0.24em] uppercase font-normal">
            {isEditing ? `Editar ${initialFrame?.reference_code}` : "Novo Modelo"}
          </DialogTitle>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6">
          {/* Top Row: Main Photo + Core Info */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6">
            <div className="sm:col-span-5">
              <label className="text-[10px] uppercase tracking-[0.18em] font-semibold text-neutral-500 block mb-2">
                Foto Principal *
              </label>
              <label className="relative w-full aspect-[4/3] border border-dashed border-neutral-300 hover:border-black bg-studio flex flex-col items-center justify-center cursor-pointer transition-colors overflow-hidden">
                {mainPreview ? (
                  <img
                    src={
                      mainPreview.startsWith("blob:")
                        ? mainPreview
                        : getOptimizedImageUrl(mainPreview, 600)
                    }
                    alt="Prévia"
                    className="w-full h-full object-contain p-3"
                  />
                ) : (
                  <div className="text-center p-4">
                    <Upload className="w-6 h-6 text-neutral-400 mx-auto mb-2" />
                    <span className="text-[10px] uppercase tracking-[0.14em] text-neutral-500">
                      Enviar Foto
                    </span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleMainFileChange}
                />
              </label>
            </div>

            <div className="sm:col-span-7 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Referência *
                  </label>
                  <input
                    required
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="EX: BK-101"
                    className="w-full px-3 py-2 text-sm uppercase tracking-wider border border-neutral-300 focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Estoque (0 = Esgotado)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 focus:border-black focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Coleção
                  </label>
                  <select
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none bg-white"
                  >
                    {Object.keys(MENU_STRUCTURE).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Tipo / Linha
                  </label>
                  <select
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none bg-white"
                  >
                    {(MENU_STRUCTURE[category] || []).map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Gênero
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none bg-white"
                  >
                    {GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 py-2 text-xs text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="accent-black w-4 h-4"
                  />
                  <span>Destacar na vitrine</span>
                </label>
              </div>
            </div>
          </div>

          {/* Optional Description / Specs */}
          <div>
            <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
              Detalhes / Medidas (opcional)
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Acetato italiano · Medidas 52-18-145"
              className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none"
            />
          </div>

          {/* Color Variants Section */}
          <div className="border-t border-neutral-200 pt-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-[11px] uppercase tracking-[0.18em] font-semibold text-black">
                  Cores Disponíveis ({colors.length})
                </h4>
                <p className="text-[11px] text-neutral-500">
                  O cliente seleciona a cor e a quantidade ao montar o pedido (opcionalmente anexe uma foto própria por cor).
                </p>
              </div>
            </div>

            {/* Quick Color Palette Picker */}
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_COLOR_PALETTE.map((preset) => {
                const exists = colors.some(
                  (c) => c.name.toLowerCase() === preset.name.toLowerCase()
                );
                return (
                  <button
                    key={preset.name}
                    type="button"
                    disabled={exists}
                    onClick={() => handleAddPresetColor(preset.name, preset.hex)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] border transition-colors ${
                      exists
                        ? "border-neutral-100 bg-neutral-50 text-neutral-300 cursor-default"
                        : "border-neutral-200 hover:border-black text-neutral-700"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/20"
                      style={{ backgroundColor: preset.hex }}
                    />
                    + {preset.name}
                  </button>
                );
              })}
            </div>

            {/* Custom Color Adder */}
            <div className="flex flex-wrap items-center gap-2 bg-studio p-3 border border-neutral-200/80">
              <input
                type="color"
                value={newColorHex}
                onChange={(e) => setNewColorHex(e.target.value)}
                className="w-8 h-8 cursor-pointer border border-neutral-300 bg-white p-0.5"
                title="Escolher tom"
              />
              <input
                type="text"
                value={newColorName}
                onChange={(e) => setNewColorName(e.target.value)}
                placeholder="Nome da cor personalizada..."
                className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs border border-neutral-300 bg-white focus:border-black focus:outline-none"
              />
              <input
                type="text"
                value={newColorCode}
                onChange={(e) => setNewColorCode(e.target.value)}
                placeholder="Cód (ex: C4)"
                className="w-24 px-2.5 py-1.5 text-xs uppercase border border-neutral-300 bg-white focus:border-black focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomColor}
                className="px-3 py-1.5 bg-black text-white text-[10px] uppercase tracking-[0.16em] hover:bg-neutral-800 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar
              </button>
            </div>

            {/* Configured Color Rows */}
            {colors.length > 0 && (
              <div className="space-y-2">
                {colors.map((color) => (
                  <div
                    key={color.id}
                    className="flex flex-wrap items-center gap-3 p-2.5 border border-neutral-200 bg-white"
                  >
                    <input
                      type="color"
                      value={color.hex}
                      onChange={(e) =>
                        setColors((prev) =>
                          prev.map((c) =>
                            c.id === color.id ? { ...c, hex: e.target.value } : c
                          )
                        )
                      }
                      className="w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={color.name}
                      onChange={(e) =>
                        setColors((prev) =>
                          prev.map((c) =>
                            c.id === color.id ? { ...c, name: e.target.value } : c
                          )
                        )
                      }
                      className="flex-1 min-w-[110px] px-2 py-1 text-xs border border-neutral-200 focus:border-black focus:outline-none"
                    />
                    <input
                      type="text"
                      value={color.code || ""}
                      placeholder="C1"
                      onChange={(e) =>
                        setColors((prev) =>
                          prev.map((c) =>
                            c.id === color.id
                              ? { ...c, code: e.target.value.toUpperCase() }
                              : c
                          )
                        )
                      }
                      className="w-16 px-2 py-1 text-xs uppercase border border-neutral-200 focus:border-black focus:outline-none"
                    />

                    {/* Optional per-color photo */}
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] uppercase tracking-wider border border-neutral-200 hover:border-black cursor-pointer">
                      {uploadingColorId === color.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : color.image_url ? (
                        <img
                          src={getOptimizedImageUrl(color.image_url, 100)}
                          alt={color.name}
                          className="w-5 h-4 object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-3 h-3 text-neutral-500" />
                      )}
                      <span>{color.image_url ? "Trocar foto" : "Foto"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleColorPhotoUpload(color.id, e)}
                      />
                    </label>

                    <label className="inline-flex items-center gap-1 text-[10px] text-neutral-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={color.in_stock !== false}
                        onChange={(e) =>
                          setColors((prev) =>
                            prev.map((c) =>
                              c.id === color.id ? { ...c, in_stock: e.target.checked } : c
                            )
                          )
                        }
                        className="accent-black"
                      />
                      Disp.
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setColors((prev) => prev.filter((c) => c.id !== color.id))
                      }
                      className="p-1 text-neutral-400 hover:text-red-600"
                      aria-label="Remover cor"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-5 py-2.5 text-[11px] uppercase tracking-[0.18em] border border-neutral-300 text-neutral-600 hover:border-black hover:text-black"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-8 py-2.5 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.2em] hover:bg-neutral-800 disabled:opacity-60 inline-flex items-center gap-2"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isEditing ? "Salvar Alterações" : "Cadastrar Modelo"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
