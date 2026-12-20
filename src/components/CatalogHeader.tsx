import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, Search, ShoppingBag, ShieldCheck, X } from "lucide-react";
import { MENU_STRUCTURE } from "@/types/catalog";
import { useOrderCart } from "@/contexts/OrderCartContext";
import { BohnkeLogo } from "@/components/BohnkeLogo";

interface CatalogHeaderProps {
  storeName: string;
  activeCategory: string | null;
  activeSubcategory: string | null;
  searchTerm: string;
  onSearchChange: (value: string) => void;
  onSelectCategory: (category: string | null, subcategory?: string | null) => void;
}

export function CatalogHeader({
  storeName,
  activeCategory,
  activeSubcategory,
  searchTerm,
  onSearchChange,
  onSelectCategory,
}: CatalogHeaderProps) {
  const { totalPieces, setIsOpen: setCartOpen } = useOrderCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const categories = Object.keys(MENU_STRUCTURE);
  const activeSubcategories = activeCategory ? MENU_STRUCTURE[activeCategory] || [] : [];

  const handleNavSelect = (cat: string | null, sub: string | null = null) => {
    onSelectCategory(cat, sub);
    setMobileMenuOpen(false);
    const catalogEl = document.getElementById("catalogo-vitrine");
    if (catalogEl && (cat !== null || sub !== null)) {
      catalogEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-neutral-200/80 transition-all">
      {/* Top Announcement Micro-bar */}
      <div className="bg-[#0D0D0D] text-white text-[10px] tracking-[0.22em] uppercase text-center py-2 px-4">
        Catálogo Oficial · Selecione referências, cores e quantidades para enviar seu pedido
      </div>

      {/* Main Navigation Row */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 h-16 md:h-20 flex items-center justify-between gap-4">
        {/* Left: Mobile Menu Button + Desktop Collections */}
        <div className="flex items-center gap-6 flex-1">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menu de coleções"
            className="lg:hidden p-2 -ml-2 text-neutral-900 hover:opacity-60 transition-opacity"
          >
            <Menu className="w-5 h-5 stroke-[1.5]" />
          </button>

          <nav className="hidden lg:flex items-center gap-7" aria-label="Coleções">
            <button
              type="button"
              onClick={() => handleNavSelect(null, null)}
              className={`relative py-1 text-[11px] uppercase tracking-[0.18em] transition-colors ${
                activeCategory === null
                  ? "text-black font-semibold after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-full after:h-[1.5px] after:bg-black"
                  : "text-neutral-500 hover:text-black"
              }`}
            >
              Todas
            </button>

            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleNavSelect(cat, null)}
                className={`relative py-1 text-[11px] uppercase tracking-[0.18em] transition-colors ${
                  activeCategory === cat
                    ? "text-black font-semibold after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-full after:h-[1.5px] after:bg-black"
                    : "text-neutral-500 hover:text-black"
                }`}
              >
                {cat}
              </button>
            ))}
          </nav>
        </div>

        {/* Center: Official Böhnke SVG Logo */}
        <button
          type="button"
          onClick={() => {
            onSelectCategory(null, null);
            onSearchChange("");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          aria-label={storeName}
          className="text-black hover:opacity-75 transition-opacity shrink-0 flex items-center justify-center py-1"
        >
          <BohnkeLogo className="h-7 sm:h-8 md:h-9 w-auto" />
        </button>

        {/* Right: Search, Admin, Order Bag */}
        <div className="flex items-center justify-end gap-2 sm:gap-4 flex-1">
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Buscar por referência"
            className={`p-2 transition-colors ${
              searchOpen || searchTerm ? "text-black" : "text-neutral-600 hover:text-black"
            }`}
          >
            <Search className="w-[18px] h-[18px] stroke-[1.5]" />
          </button>

          <Link
            to="/admin"
            title="Área Administrativa"
            className="hidden sm:inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-neutral-500 hover:text-black transition-colors px-2 py-1.5"
          >
            <ShieldCheck className="w-4 h-4 stroke-[1.5]" />
            <span className="hidden xl:inline">Admin</span>
          </Link>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label="Abrir sacola de pedido"
            className="relative flex items-center gap-2 pl-2 pr-1 py-1.5 text-black hover:opacity-75 transition-opacity"
          >
            <ShoppingBag className="w-[19px] h-[19px] stroke-[1.5]" />
            <span className="hidden md:inline text-[11px] uppercase tracking-[0.16em] font-medium">
              Pedido
            </span>
            <span
              className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-semibold flex items-center justify-center transition-all ${
                totalPieces > 0
                  ? "bg-black text-white scale-100"
                  : "bg-neutral-100 text-neutral-500"
              }`}
            >
              {totalPieces}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <div className="border-t border-neutral-100 bg-white px-4 sm:px-8 lg:px-12 py-3.5">
          <div className="max-w-2xl mx-auto relative flex items-center">
            <Search className="w-4 h-4 text-neutral-400 absolute left-0" />
            <input
              type="text"
              autoFocus
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar por código de referência, cor ou categoria (ex: BK-101, Tartaruga)..."
              className="w-full pl-7 pr-8 py-1.5 text-sm bg-transparent border-b border-neutral-300 focus:border-black focus:outline-none placeholder:text-neutral-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-0 p-1 text-neutral-400 hover:text-black"
                aria-label="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subcategory Ribbon when a collection is active */}
      {activeCategory && activeSubcategories.length > 0 && (
        <div className="border-t border-neutral-100 bg-[#FAFAFA]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 flex items-center gap-6 overflow-x-auto no-scrollbar py-2.5">
            <span className="text-[10px] uppercase tracking-[0.2em] text-neutral-400 shrink-0">
              {activeCategory}:
            </span>
            <button
              type="button"
              onClick={() => onSelectCategory(activeCategory, null)}
              className={`text-[11px] uppercase tracking-[0.14em] whitespace-nowrap transition-colors ${
                activeSubcategory === null
                  ? "text-black font-semibold underline underline-offset-4"
                  : "text-neutral-500 hover:text-black"
              }`}
            >
              Ver Todos
            </button>
            {activeSubcategories.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => onSelectCategory(activeCategory, sub)}
                className={`text-[11px] uppercase tracking-[0.14em] whitespace-nowrap transition-colors ${
                  activeSubcategory === sub
                    ? "text-black font-semibold underline underline-offset-4"
                    : "text-neutral-500 hover:text-black"
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[80] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[82vw] max-w-[320px] bg-white h-full flex flex-col justify-between p-7 shadow-2xl overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-6 border-b border-neutral-100">
                <BohnkeLogo className="h-7 w-auto text-black" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-neutral-500 hover:text-black"
                  aria-label="Fechar menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-6 space-y-6">
                <button
                  type="button"
                  onClick={() => handleNavSelect(null, null)}
                  className={`block w-full text-left text-xs uppercase tracking-[0.2em] ${
                    activeCategory === null ? "text-black font-semibold" : "text-neutral-500"
                  }`}
                >
                  Todas as Coleções
                </button>

                {Object.entries(MENU_STRUCTURE).map(([cat, subs]) => (
                  <div key={cat} className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleNavSelect(cat, null)}
                      className={`block w-full text-left text-xs uppercase tracking-[0.2em] font-semibold ${
                        activeCategory === cat ? "text-black" : "text-neutral-800"
                      }`}
                    >
                      {cat}
                    </button>
                    <div className="pl-4 border-l border-neutral-200 space-y-2">
                      {subs.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => handleNavSelect(cat, sub)}
                          className={`block w-full text-left text-[13px] ${
                            activeCategory === cat && activeSubcategory === sub
                              ? "text-black font-medium"
                              : "text-neutral-500 hover:text-black"
                          }`}
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-8 mt-8 border-t border-neutral-100">
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-neutral-500 hover:text-black"
              >
                <ShieldCheck className="w-4 h-4" />
                Área Administrativa
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
