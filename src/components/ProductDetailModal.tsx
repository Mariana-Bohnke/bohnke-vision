import { useEffect, useState } from "react";
import { Check, Minus, Plus, ShoppingBag, ZoomIn } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DEFAULT_COLOR_PALETTE,
  Frame,
  FrameColorVariant,
  createColorId,
} from "@/types/catalog";
import { getOptimizedImageUrl } from "@/lib/imageUpload";
import { useOrderCart } from "@/contexts/OrderCartContext";
import { toast } from "sonner";

interface ProductDetailModalProps {
  frame: Frame | null;
  initialColor?: FrameColorVariant;
  onClose: () => void;
}

export function ProductDetailModal({
  frame,
  initialColor,
  onClose,
}: ProductDetailModalProps) {
  const { addItem, setIsOpen: openCart } = useOrderCart();
  const [selectedColor, setSelectedColor] = useState<FrameColorVariant | null>(null);
  const [customColorName, setCustomColorName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [isZoomed, setIsZoomed] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const registeredColors = frame?.colors || [];
  const hasRegisteredColors = registeredColors.length > 0;

  useEffect(() => {
    if (!frame) return;
    setQuantity(1);
    setIsZoomed(false);
    setJustAdded(false);
    setCustomColorName("");

    if (initialColor) {
      setSelectedColor(initialColor);
    } else if (frame.colors && frame.colors.length > 0) {
      const firstInStock = frame.colors.find((c) => c.in_stock !== false) || frame.colors[0];
      setSelectedColor(firstInStock);
    } else {
      // Fallback default option for legacy frames without colors configured yet
      setSelectedColor({
        id: "padrao-foto",
        name: "Cor da Foto",
        hex: "#141414",
      });
    }
  }, [frame, initialColor]);

  if (!frame) return null;

  const isSoldOut = frame.quantity === 0;
  const displayImage = selectedColor?.image_url || frame.image_url;

  const handleAddToOrder = () => {
    if (isSoldOut) return;

    let colorToUse: Pick<FrameColorVariant, "id" | "name" | "hex" | "code" | "image_url">;

    if (hasRegisteredColors && selectedColor) {
      colorToUse = selectedColor;
    } else if (customColorName.trim()) {
      colorToUse = {
        id: createColorId(customColorName.trim()),
        name: customColorName.trim(),
        hex: selectedColor?.hex || "#141414",
      };
    } else if (selectedColor) {
      colorToUse = selectedColor;
    } else {
      colorToUse = {
        id: "padrao-foto",
        name: "Cor da Foto",
        hex: "#141414",
      };
    }

    addItem(frame, colorToUse, quantity);
    setJustAdded(true);
    toast.success(`${frame.reference_code} (${colorToUse.name}) adicionado ao pedido`, {
      description: `${quantity} ${quantity === 1 ? "unidade" : "unidades"} na sacola.`,
      action: {
        label: "Ver Pedido",
        onClick: () => {
          onClose();
          openCart(true);
        },
      },
    });
    setTimeout(() => setJustAdded(false), 1800);
  };

  return (
    <Dialog open={Boolean(frame)} onOpenChange={(open: boolean) => !open && onClose()}>
      <DialogContent className="max-w-4xl p-0 overflow-hidden bg-white border border-neutral-200 rounded-none gap-0">
        <div className="grid grid-cols-1 md:grid-cols-12 max-h-[90vh] overflow-y-auto">
          {/* Left: Studio Product Showcase */}
          <div className="md:col-span-7 bg-studio relative flex flex-col items-center justify-center min-h-[300px] md:min-h-[520px] p-6 sm:p-10">
            <div
              onClick={() => setIsZoomed((z) => !z)}
              className="w-full h-full flex items-center justify-center cursor-zoom-in overflow-hidden"
            >
              <img
                src={getOptimizedImageUrl(displayImage, 1200)}
                alt={frame.reference_code}
                className={`max-h-[360px] w-full object-contain mix-blend-multiply transition-transform duration-500 ease-out ${
                  isZoomed ? "scale-150 cursor-zoom-out" : "scale-100"
                } ${isSoldOut ? "grayscale opacity-40" : ""}`}
              />
            </div>

            <button
              type="button"
              onClick={() => setIsZoomed((z) => !z)}
              className="absolute bottom-4 right-4 bg-white/90 hover:bg-white border border-neutral-200 px-3 py-1.5 text-[10px] uppercase tracking-[0.16em] text-neutral-700 flex items-center gap-1.5 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              {isZoomed ? "Reduzir" : "Ampliar"}
            </button>

            {isSoldOut && (
              <span className="absolute top-5 left-5 bg-black text-white px-3 py-1 text-[10px] uppercase tracking-[0.2em]">
                Esgotado
              </span>
            )}
          </div>

          {/* Right: Editorial Specs & Price-Free Order Selector */}
          <div className="md:col-span-5 p-6 sm:p-8 flex flex-col justify-between bg-white">
            <div className="space-y-6">
              {/* Breadcrumb + Title */}
              <div className="space-y-2 border-b border-neutral-100 pb-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-[0.22em] text-neutral-400">
                    {[frame.category, frame.subcategory].filter(Boolean).join(" / ")}
                  </span>
                  {frame.gender && (
                    <span className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 border border-neutral-200 px-2 py-0.5">
                      {frame.gender}
                    </span>
                  )}
                </div>

                <DialogTitle className="font-display text-2xl sm:text-3xl tracking-[0.16em] uppercase text-black font-medium">
                  {frame.reference_code}
                </DialogTitle>

                {frame.description && (
                  <p className="text-xs text-neutral-500 leading-relaxed pt-1">
                    {frame.description}
                  </p>
                )}
              </div>

              {/* Color Selection */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.2em] font-semibold text-neutral-900">
                    Cor Selecionada
                  </span>
                  <span className="text-xs text-neutral-600 font-medium">
                    {customColorName.trim() || selectedColor?.name || "Cor da Foto"}
                    {selectedColor?.code ? ` · ${selectedColor.code}` : ""}
                  </span>
                </div>

                {hasRegisteredColors ? (
                  <div className="flex flex-wrap gap-2.5">
                    {registeredColors.map((color) => {
                      const active = selectedColor?.id === color.id;
                      const out = color.in_stock === false;
                      return (
                        <button
                          key={color.id}
                          type="button"
                          disabled={out}
                          onClick={() => setSelectedColor(color)}
                          className={`group flex items-center gap-2 px-3 py-2 border text-xs transition-all ${
                            active
                              ? "border-black bg-neutral-50 text-black font-medium"
                              : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
                          } ${out ? "opacity-40 line-through cursor-not-allowed" : ""}`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: color.hex }}
                          />
                          <span>{color.name}</span>
                          {color.code && (
                            <span className="text-[10px] text-neutral-400">{color.code}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomColorName("");
                          setSelectedColor({
                            id: "padrao-foto",
                            name: "Cor da Foto",
                            hex: "#141414",
                          });
                        }}
                        className={`px-2.5 py-1.5 border text-[11px] transition-colors ${
                          selectedColor?.id === "padrao-foto" && !customColorName
                            ? "border-black bg-black text-white"
                            : "border-neutral-200 text-neutral-600 hover:border-black"
                        }`}
                      >
                        Cor da Foto
                      </button>
                      {DEFAULT_COLOR_PALETTE.slice(0, 7).map((preset) => {
                        const presetId = createColorId(preset.name);
                        const active = selectedColor?.id === presetId && !customColorName;
                        return (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => {
                              setCustomColorName("");
                              setSelectedColor({
                                id: presetId,
                                name: preset.name,
                                hex: preset.hex,
                              });
                            }}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 border text-[11px] transition-colors ${
                              active
                                ? "border-black bg-neutral-50 text-black font-medium"
                                : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-black/20"
                              style={{ backgroundColor: preset.hex }}
                            />
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={customColorName}
                      onChange={(e) => setCustomColorName(e.target.value)}
                      placeholder="Ou digite outra cor / código (ex: C2 Tartaruga)..."
                      className="w-full px-3 py-2 text-xs border border-neutral-200 focus:border-black focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Quantity Selector */}
              {!isSoldOut && (
                <div className="space-y-3">
                  <span className="text-[10px] uppercase tracking-[0.2em] font-semibold text-neutral-900 block">
                    Quantidade
                  </span>

                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center border border-neutral-300">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-10 h-10 flex items-center justify-center text-neutral-600 hover:text-black hover:bg-neutral-50 transition-colors"
                        aria-label="Diminuir quantidade"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={quantity}
                        onChange={(e) =>
                          setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))
                        }
                        className="w-14 h-10 text-center text-sm font-medium tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => q + 1)}
                        className="w-10 h-10 flex items-center justify-center text-neutral-600 hover:text-black hover:bg-neutral-50 transition-colors"
                        aria-label="Aumentar quantidade"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Quick wholesale quantity pills */}
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 5, 10].map((presetQty) => (
                        <button
                          key={presetQty}
                          type="button"
                          onClick={() => setQuantity(presetQty)}
                          className={`w-8 h-8 text-[11px] tabular-nums border transition-colors ${
                            quantity === presetQty
                              ? "border-black bg-black text-white"
                              : "border-neutral-200 text-neutral-500 hover:border-black hover:text-black"
                          }`}
                        >
                          {presetQty}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="pt-8 space-y-3">
              {!isSoldOut ? (
                <>
                  <button
                    type="button"
                    onClick={handleAddToOrder}
                    className="w-full h-12 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.22em] hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2.5"
                  >
                    {justAdded ? (
                      <>
                        <Check className="w-4 h-4" />
                        Adicionado ao Pedido
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-4 h-4" />
                        Adicionar ao Pedido ({quantity} un.)
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openCart(true);
                    }}
                    className="w-full h-10 border border-neutral-300 text-neutral-800 text-[10px] uppercase tracking-[0.2em] hover:border-black hover:text-black transition-colors"
                  >
                    Ir para a Sacola de Pedido
                  </button>
                </>
              ) : (
                <div className="w-full py-3.5 text-center bg-neutral-100 text-neutral-500 text-[11px] uppercase tracking-[0.2em]">
                  Modelo Temporariamente Esgotado
                </div>
              )}

              <p className="text-[10px] text-neutral-400 text-center tracking-wide pt-1">
                Catálogo sem exibição de valores · Envie seu relatório de cores e quantidades pelo WhatsApp.
              </p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
