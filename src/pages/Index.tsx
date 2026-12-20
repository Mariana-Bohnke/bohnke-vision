import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  MessageCircle,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import BannerImage from "@/assets/fotocatalogo.jpeg";
import { useFrames } from "@/hooks/useFrames";
import { useStoreSettings } from "@/hooks/useStoreSettings";
import { Frame, FrameColorVariant, MENU_STRUCTURE } from "@/types/catalog";
import { CatalogHeader } from "@/components/CatalogHeader";
import { ProductCard } from "@/components/ProductCard";
import { ProductDetailModal } from "@/components/ProductDetailModal";
import { OrderBagDrawer } from "@/components/OrderBagDrawer";
import { Skeleton } from "@/components/ui/skeleton";
import { buildWhatsAppUrl } from "@/lib/orderFormatter";

const Index = () => {
  const { data: frames = [], isLoading } = useFrames();
  const { settings } = useStoreSettings();

  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [activeSubcategory, setActiveSubcategory] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [genderFilter, setGenderFilter] = useState<string>("Todos");
  const [colorFilter, setColorFilter] = useState<string>("Todas");
  const [hideSoldOut, setHideSoldOut] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<{
    frame: Frame;
    initialColor?: FrameColorVariant;
  } | null>(null);

  // Extract distinct colors currently present in the catalog for clean filtering
  const availableColorNames = useMemo(() => {
    const set = new Set<string>();
    frames.forEach((f) => {
      f.colors?.forEach((c) => {
        if (c.name) set.add(c.name);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [frames]);

  const filteredFrames = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return frames.filter((frame) => {
      if (hideSoldOut && frame.quantity === 0) return false;

      const matchesCategory = !activeCategory || frame.category === activeCategory;
      const matchesSub =
        !activeSubcategory || frame.subcategory === activeSubcategory;
      const matchesGender =
        genderFilter === "Todos" ||
        (frame.gender || "").toLowerCase() === genderFilter.toLowerCase();

      const matchesColor =
        colorFilter === "Todas" ||
        frame.colors?.some(
          (c) => c.name.toLowerCase() === colorFilter.toLowerCase()
        );

      const matchesSearch =
        !query ||
        frame.reference_code.toLowerCase().includes(query) ||
        (frame.category || "").toLowerCase().includes(query) ||
        (frame.subcategory || "").toLowerCase().includes(query) ||
        (frame.description || "").toLowerCase().includes(query) ||
        frame.colors?.some(
          (c) =>
            c.name.toLowerCase().includes(query) ||
            (c.code || "").toLowerCase().includes(query)
        );

      return (
        matchesCategory &&
        matchesSub &&
        matchesGender &&
        matchesColor &&
        matchesSearch
      );
    });
  }, [
    frames,
    activeCategory,
    activeSubcategory,
    searchTerm,
    genderFilter,
    colorFilter,
    hideSoldOut,
  ]);

  const hasActiveFilters =
    Boolean(searchTerm) ||
    genderFilter !== "Todos" ||
    colorFilter !== "Todas" ||
    hideSoldOut ||
    Boolean(activeCategory);

  const clearAllFilters = () => {
    setActiveCategory(null);
    setActiveSubcategory(null);
    setSearchTerm("");
    setGenderFilter("Todos");
    setColorFilter("Todas");
    setHideSoldOut(false);
  };

  const showHero = !activeCategory && !activeSubcategory && !searchTerm;

  return (
    <div className="min-h-screen bg-white text-neutral-950 flex flex-col">
      <CatalogHeader
        storeName={settings.store_name}
        activeCategory={activeCategory}
        activeSubcategory={activeSubcategory}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onSelectCategory={(cat, sub = null) => {
          setActiveCategory(cat);
          setActiveSubcategory(sub);
        }}
      />

      {/* Editorial Campaign Hero (Chanel / Ray-Ban aesthetic) */}
      {showHero && (
        <section className="relative w-full h-[58vh] md:h-[72vh] min-h-[420px] max-h-[760px] overflow-hidden bg-black group">
          <img
            src={BannerImage}
            alt={`Coleção ${settings.store_name}`}
            className="w-full h-full object-cover object-center opacity-85 transition-transform duration-1000 ease-out group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />

          <div className="absolute inset-0 max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-16 flex flex-col justify-center">
            <p className="text-white/80 text-[10px] sm:text-[11px] uppercase tracking-[0.32em] mb-4">
              Coleção Óptica · {settings.store_name} Vision
            </p>
            <h1 className="font-display text-white text-4xl sm:text-5xl md:text-6xl lg:text-[68px] font-normal leading-[1.08] tracking-[0.06em] max-w-2xl mb-5">
              {settings.hero_title}
            </h1>
            <p className="text-white/85 text-sm sm:text-base font-light max-w-lg leading-relaxed mb-9">
              {settings.hero_subtitle}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("catalogo-vitrine")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
                className="bg-white text-black px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.22em] hover:bg-neutral-200 transition-colors inline-flex items-center gap-3"
              >
                Explorar Coleção
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Quick Collection Editorial Strip */}
      {showHero && (
        <section className="border-b border-neutral-200/80 bg-[#FAFAFA]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {Object.entries(MENU_STRUCTURE).map(([cat, subs]) => {
              const count = frames.filter((f) => f.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat);
                    setActiveSubcategory(null);
                    document
                      .getElementById("catalogo-vitrine")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="group bg-white border border-neutral-200/90 hover:border-black px-6 py-5 text-left flex items-center justify-between transition-all"
                >
                  <div>
                    <span className="font-display text-base tracking-[0.22em] uppercase text-black block">
                      {cat}
                    </span>
                    <span className="text-[11px] text-neutral-500 mt-1 block">
                      {subs.slice(0, 3).join(" · ")}
                      {subs.length > 3 ? " +" : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-neutral-400 group-hover:text-black transition-colors">
                    <span>{count}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Catalog Showcase */}
      <main
        id="catalogo-vitrine"
        className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-8 lg:px-12 py-12 md:py-16"
      >
        {/* Editorial Section Heading */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-neutral-200">
          <div>
            <p className="text-[10px] uppercase tracking-[0.24em] text-neutral-400 mb-2">
              {activeCategory ? `Coleção ${activeCategory}` : "Catálogo Completo"}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl md:text-4xl tracking-[0.12em] uppercase text-black font-normal">
              {activeSubcategory || activeCategory || "Todas as Armações"}
            </h2>
          </div>

          <p className="text-[11px] uppercase tracking-[0.18em] text-neutral-500 tabular-nums">
            {isLoading
              ? "Carregando..."
              : `${filteredFrames.length} ${
                  filteredFrames.length === 1 ? "Modelo" : "Modelos"
                }`}
          </p>
        </div>

        {/* Clean Filter Ribbon (Ray-Ban style) */}
        <div className="py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-neutral-100 mb-10">
          {/* Gender Pills */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <SlidersHorizontal className="w-3.5 h-3.5 text-neutral-400 mr-1 shrink-0" />
            {["Todos", "Feminino", "Masculino", "Unissex"].map((gender) => (
              <button
                key={gender}
                type="button"
                onClick={() => setGenderFilter(gender)}
                className={`px-4 py-2 text-[10px] uppercase tracking-[0.18em] transition-colors whitespace-nowrap border ${
                  genderFilter === gender
                    ? "bg-black text-white border-black font-medium"
                    : "bg-white text-neutral-600 border-neutral-200 hover:border-black hover:text-black"
                }`}
              >
                {gender}
              </button>
            ))}
          </div>

          {/* Right Controls: Search, Color filter, Stock toggle */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:flex-none sm:w-56">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Referência ou cor..."
                className="w-full pl-9 pr-8 py-2 text-xs border border-neutral-200 focus:border-black focus:outline-none uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {availableColorNames.length > 0 && (
              <select
                value={colorFilter}
                onChange={(e) => setColorFilter(e.target.value)}
                aria-label="Filtrar por cor"
                className="px-3.5 py-2 text-[11px] uppercase tracking-[0.12em] border border-neutral-200 focus:border-black focus:outline-none bg-white cursor-pointer"
              >
                <option value="Todas">Todas as Cores</option>
                {availableColorNames.map((color) => (
                  <option key={color} value={color}>
                    {color}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex items-center gap-2 text-[11px] text-neutral-600 cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={hideSoldOut}
                onChange={(e) => setHideSoldOut(e.target.checked)}
                className="accent-black w-3.5 h-3.5"
              />
              <span>Apenas disponíveis</span>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 hover:text-black underline underline-offset-4 ml-1"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {/* Product Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-7 gap-y-12">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="w-full aspect-[4/3] rounded-none" />
                <Skeleton className="h-4 w-1/2 rounded-none" />
                <Skeleton className="h-3 w-1/3 rounded-none" />
              </div>
            ))}
          </div>
        ) : filteredFrames.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <SearchX className="w-10 h-10 text-neutral-300 stroke-[1.2] mb-4" />
            <h3 className="font-display text-lg tracking-[0.18em] uppercase text-black mb-2">
              Nenhum modelo encontrado
            </h3>
            <p className="text-xs text-neutral-500 max-w-sm mb-6">
              Tente ajustar sua busca ou remover alguns filtros para visualizar toda a coleção.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="border border-black px-6 py-2.5 text-[10px] uppercase tracking-[0.2em] font-semibold hover:bg-black hover:text-white transition-colors"
              >
                Ver Todos os Modelos
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-7 gap-y-14">
            {filteredFrames.map((frame) => (
              <ProductCard
                key={frame.id}
                frame={frame}
                onSelectFrame={(f, initialColor) =>
                  setSelectedProduct({ frame: f, initialColor })
                }
              />
            ))}
          </div>
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-neutral-200 bg-[#FAFAFA] mt-12">
        <div className="max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-12 py-12 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="text-center md:text-left">
            <span className="font-display text-lg tracking-[0.3em] uppercase text-black block">
              {settings.store_name}
            </span>
            <p className="text-[11px] text-neutral-500 mt-1.5">
              Catálogo digital oficial · Pedidos por referência, cor e quantidade.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <a
              href={buildWhatsAppUrl(
                settings.whatsapp_number,
                `Olá! Vim pelo catálogo oficial ${settings.store_name} e gostaria de atendimento.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-black hover:opacity-70 transition-opacity"
            >
              <MessageCircle className="w-4 h-4" />
              Atendimento WhatsApp
            </a>
            <span className="text-neutral-300">|</span>
            <Link
              to="/admin"
              className="text-[11px] uppercase tracking-[0.18em] text-neutral-500 hover:text-black transition-colors"
            >
              Área Administrativa
            </Link>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <ProductDetailModal
        frame={selectedProduct?.frame || null}
        initialColor={selectedProduct?.initialColor}
        onClose={() => setSelectedProduct(null)}
      />
      <OrderBagDrawer settings={settings} />
    </div>
  );
};

export default Index;