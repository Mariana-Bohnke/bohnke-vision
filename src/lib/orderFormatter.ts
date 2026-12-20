import { CartItem } from "@/types/catalog";

export interface OrderCustomerInfo {
  customerName: string;
  storeName?: string;
  customerPhone?: string;
  notes?: string;
}

export function generateOrderCode(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(100 + Math.random() * 900);
  return `BK-${y}${m}${d}-${rand}`;
}

export function sanitizeWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "5584996386557";
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

/**
 * Formats a clean, structured WhatsApp order report containing references, colors,
 * and quantities — intentionally omitting all prices.
 */
export function buildWhatsAppOrderReport(
  items: CartItem[],
  customer: OrderCustomerInfo,
  orderCode: string,
  catalogBrandName = "Böhnke"
): string {
  // Group items by referenceCode so multiple colors of the same model appear together
  const grouped = new Map<
    string,
    {
      referenceCode: string;
      category: string;
      subcategory: string | null;
      variants: { colorName: string; colorCode?: string; quantity: number }[];
      subtotalPieces: number;
    }
  >();

  for (const item of items) {
    const existing = grouped.get(item.referenceCode);
    if (existing) {
      existing.variants.push({
        colorName: item.colorName,
        colorCode: item.colorCode,
        quantity: item.quantity,
      });
      existing.subtotalPieces += item.quantity;
    } else {
      grouped.set(item.referenceCode, {
        referenceCode: item.referenceCode,
        category: item.category,
        subcategory: item.subcategory,
        variants: [
          {
            colorName: item.colorName,
            colorCode: item.colorCode,
            quantity: item.quantity,
          },
        ],
        subtotalPieces: item.quantity,
      });
    }
  }

  const totalModels = grouped.size;
  const totalPieces = items.reduce((sum, i) => sum + i.quantity, 0);
  const formattedDate = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  const lines: string[] = [
    `*PEDIDO DE CATÁLOGO — ${catalogBrandName.toUpperCase()}*`,
    `Pedido: *#${orderCode}*`,
    `Data: ${formattedDate}`,
    `Cliente: *${customer.customerName.trim()}*`,
  ];

  if (customer.storeName?.trim()) {
    lines.push(`Ótica / Empresa: ${customer.storeName.trim()}`);
  }
  if (customer.customerPhone?.trim()) {
    lines.push(`Contato: ${customer.customerPhone.trim()}`);
  }

  lines.push("");
  lines.push("────────────────────");
  lines.push("*ITENS DO PEDIDO*");
  lines.push("");

  let index = 1;
  for (const group of grouped.values()) {
    const categoryLabel = [group.category, group.subcategory].filter(Boolean).join(" · ");
    lines.push(`${index}. *${group.referenceCode}* (${categoryLabel})`);
    for (const v of group.variants) {
      const codeSuffix = v.colorCode ? ` [${v.colorCode}]` : "";
      lines.push(`   • Cor: ${v.colorName}${codeSuffix} — *${v.quantity} un.*`);
    }
    if (group.variants.length > 1) {
      lines.push(`   _Subtotal do modelo: ${group.subtotalPieces} un._`);
    }
    lines.push("");
    index += 1;
  }

  lines.push("────────────────────");
  lines.push(`*RESUMO DO PEDIDO*`);
  lines.push(`Modelos distintos: *${totalModels}*`);
  lines.push(`Total de peças: *${totalPieces} un.*`);

  if (customer.notes?.trim()) {
    lines.push("");
    lines.push(`*Observações:* ${customer.notes.trim()}`);
  }

  return lines.join("\n");
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalizedPhone = sanitizeWhatsAppNumber(phone);
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
