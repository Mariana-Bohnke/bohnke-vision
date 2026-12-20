import { useState } from "react";
import { Plus } from "lucide-react";
import { Frame, FrameColorVariant } from "@/types/catalog";
import { getOptimizedImageUrl } from "@/lib/imageUpload";

interface ProductCardProps {
  frame: Frame;
  onSelectFrame: (frame: Frame, initialColor?: FrameColorVariant) => void;
}

export function ProductCard({ frame, onSelectFrame }: ProductCardProps) {
  const isSoldOut = frame.quantity === 0;
  const availableColors = frame.colors || [];
  const [selectedColor, setSelectedColor] = useState<FrameColorVariant | undefined>(
    availableColors[0]
  );

  const activeImage = selectedColor?.image_url || frame.image_url;
  const optimizedSrc = getOptimizedImageUrl(activeImage, 800);

  return (
    <article
      onClick={() => onSelectFrame(frame, selectedColor)}
      className="group cursor-pointer flex flex-col"
    >
      {/* Studio Image Canvas */}
      <div className="relative w-full aspect-[4/3] bg-studio overflow-hidden flex items-center justify-center transition-colors duration-300 group-hover:bg-[#EFEFED]">
        <img
          src={optimizedSrc}
          alt={`Modelo ${frame.reference_code}`}
          loading="lazy"
          className={`w-full h-full object-contain p-5 sm:p-7 mix-blend-multiply transition-transform duration-700 ease-out group-hover:scale-105 ${
            isSoldOut ? "grayscale opacity-40" : ""
          }`}
        />

        {/* Minimal Editorial Tag */}
        {isSoldOut ? (
          <span className="absolute top-3.5 left-3.5 bg-black text-white px-2.5 py-1 text-[9px] font-medium tracking-[0.2em] uppercase">
            Esgotado
          </span>
        ) : frame.is_featured ? (
          <span className="absolute top-3.5 left-3.5 bg-white/90 text-black px-2.5 py-1 text-[9px] font-medium tracking-[0.2em] uppercase border border-neutral-200/80">
            Destaque
          </span>
        ) : null}

        {/* Subtle Hover Quick CTA */}
        {!isSoldOut && (
          <div className="absolute inset-x-0 bottom-0 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out bg-black/92 text-white py-3 px-4 flex items-center justify-center gap-2 text-[10px] uppercase tracking-[0.2em] font-medium">
            <Plus className="w-3.5 h-3.5" />
            {availableColors.length > 0
              ? "Selecionar Cor e Quantidade"
              : "Ver Detalhes e Pedir"}
          </div>
        )}
      </div>

      {/* Product Metadata */}
      <div className="pt-4 flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold tracking-[0.12em] uppercase text-black">
            {frame.reference_code}
          </h3>
          {frame.gender && (
            <span className="text-[10px] uppercase tracking-[0.14em] text-neutral-400">
              {frame.gender}
            </span>
          )}
        </div>

        <p className="text-[11px] tracking-[0.06em] text-neutral-500">
          {[frame.category, frame.subcategory].filter(Boolean).join(" · ")}
        </p>

        {/* Interactive Color Swatches (Ray-Ban / Chanel style) */}
        <div className="mt-2 flex items-center justify-between gap-2 min-h-[22px]">
          {availableColors.length > 0 ? (
            <div className="flex items-center gap-2 flex-wrap">
              {availableColors.slice(0, 6).map((color) => {
                const isActive = selectedColor?.id === color.id;
                return (
                  <button
                    key={color.id}
                    type="button"
                    title={color.code ? `${color.name} (${color.code})` : color.name}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedColor(color);
                    }}
                    className={`w-4 h-4 rounded-full border transition-all duration-200 ${
                      isActive
                        ? "ring-1 ring-black ring-offset-2 border-black/30 scale-105"
                        : "border-black/20 hover:scale-110"
                    } ${color.in_stock === false ? "opacity-30" : ""}`}
                    style={{ backgroundColor: color.hex }}
                    aria-label={`Cor ${color.name}`}
                  />
                );
              })}
              {availableColors.length > 6 && (
                <span className="text-[10px] text-neutral-400 tracking-wider">
                  +{availableColors.length - 6}
                </span>
              )}
              {selectedColor && (
                <span className="text-[10px] text-neutral-500 ml-1 truncate max-w-[110px]">
                  {selectedColor.name}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[10px] uppercase tracking-[0.14em] text-neutral-400">
              {isSoldOut ? "Indisponível" : "Cor única · conforme foto"}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
