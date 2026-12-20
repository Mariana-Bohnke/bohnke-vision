export const MENU_STRUCTURE: Record<string, string[]> = {
  Bohnke: ["Acetato", "Resistentes", "Metal", "Clippon", "Solar"],
  Swiss: ["Acetato", "Metal", "Clippon", "Solar"],
  Davisory: ["Parafuso Prata", "Parafuso Dourada", "Buchas Prata", "Buchas Douradas"],
};

export const GENDERS = ["Feminino", "Masculino", "Unissex"] as const;

export interface PresetColor {
  name: string;
  hex: string;
  aliases: string[];
}

export const DEFAULT_COLOR_PALETTE: PresetColor[] = [
  { name: "Preto", hex: "#141414", aliases: ["preto", "preta", "black", "blk", "c1", "nero"] },
  { name: "Tartaruga", hex: "#6E4528", aliases: ["tartaruga", "havana", "tortoise", "demi", "mesclado"] },
  { name: "Marrom", hex: "#4A3222", aliases: ["marrom", "brown", "cafe", "café", "chocolate"] },
  { name: "Dourado", hex: "#C5A25D", aliases: ["dourado", "dourada", "gold", "ouro"] },
  { name: "Prata", hex: "#BFC3C7", aliases: ["prata", "silver", "grafite", "chumbo"] },
  { name: "Rosé Gold", hex: "#D4A29C", aliases: ["rose", "rosé", "rose gold", "rosa", "nude rosado"] },
  { name: "Cristal", hex: "#EAECEF", aliases: ["cristal", "transparente", "clear", "crystal"] },
  { name: "Cinza Fumê", hex: "#6B7280", aliases: ["cinza", "fume", "fumê", "gray", "grey", "gunmetal"] },
  { name: "Azul Marinho", hex: "#1E324B", aliases: ["azul", "marinho", "navy", "blue"] },
  { name: "Verde Musgo", hex: "#354F3E", aliases: ["verde", "musgo", "green", "oliva"] },
  { name: "Bordô", hex: "#5C1D24", aliases: ["bordo", "bordô", "vinho", "burgundy", "marsala"] },
  { name: "Off-White", hex: "#F5F3EE", aliases: ["branco", "off-white", "off white", "creme", "marfim", "white"] },
  { name: "Bege Nude", hex: "#D8C3A5", aliases: ["bege", "nude", "areia", "caramelo", "champagne"] },
  { name: "Vermelho", hex: "#9E2A2B", aliases: ["vermelho", "red", "rubi"] },
  { name: "Lilás", hex: "#B89CB8", aliases: ["lilas", "lilás", "roxo", "lavanda", "purple"] },
];

export interface FrameColorVariant {
  id: string;
  name: string;
  hex: string;
  code?: string;
  image_url?: string;
  in_stock?: boolean;
}

export interface Frame {
  id: string;
  created_at: string;
  reference_code: string;
  image_url: string;
  category: string;
  subcategory: string | null;
  quantity: number;
  gender: string | null;
  colors: FrameColorVariant[];
  description?: string | null;
  is_featured?: boolean;
}

export interface StoreSettings {
  id: string;
  store_name: string;
  whatsapp_number: string;
  hero_title: string;
  hero_subtitle: string;
  cloudinary_cloud_name: string;
  cloudinary_upload_preset: string;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  id: "default",
  store_name: "Böhnke",
  whatsapp_number: "5584996386557",
  hero_title: "Revele o seu brilho",
  hero_subtitle: "Design atemporal, leveza e precisão óptica em cada detalhe.",
  cloudinary_cloud_name: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "",
  cloudinary_upload_preset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "",
};

export interface CartItem {
  key: string; // `${frameId}::${colorId}`
  frameId: string;
  referenceCode: string;
  category: string;
  subcategory: string | null;
  colorId: string;
  colorName: string;
  colorHex: string;
  colorCode?: string;
  imageUrl: string;
  quantity: number;
}

export interface OrderItemPayload {
  frame_id: string;
  reference_code: string;
  category: string;
  subcategory: string | null;
  color_name: string;
  color_hex: string;
  color_code?: string;
  quantity: number;
  image_url?: string;
}

export interface OrderRecord {
  id: string;
  created_at: string;
  order_code: string;
  customer_name: string;
  store_name: string | null;
  customer_phone: string | null;
  notes: string | null;
  items: OrderItemPayload[];
  total_models: number;
  total_pieces: number;
  status: "novo" | "em_separacao" | "enviado" | "cancelado";
}

export function normalizeFrameColors(rawColors: unknown): FrameColorVariant[] {
  if (!Array.isArray(rawColors)) return [];
  return rawColors
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx) => ({
      id: typeof item.id === "string" && item.id ? item.id : `cor-${idx + 1}`,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : `Cor ${idx + 1}`,
      hex: typeof item.hex === "string" && item.hex.startsWith("#") ? item.hex : "#141414",
      code: typeof item.code === "string" ? item.code : undefined,
      image_url: typeof item.image_url === "string" && item.image_url ? item.image_url : undefined,
      in_stock: typeof item.in_stock === "boolean" ? item.in_stock : true,
    }));
}

export function guessColorFromText(text: string): PresetColor | null {
  const lower = text.toLowerCase();
  for (const preset of DEFAULT_COLOR_PALETTE) {
    if (preset.aliases.some((alias) => new RegExp(`\\b${alias}\\b`, "i").test(lower))) {
      return preset;
    }
  }
  return null;
}

export function createColorId(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || `cor-${Date.now()}`
  );
}
