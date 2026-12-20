import { describe, expect, it } from "vitest";
import { buildWhatsAppOrderReport, sanitizeWhatsAppNumber } from "@/lib/orderFormatter";
import { guessColorFromText, normalizeFrameColors } from "@/types/catalog";

describe("Price-free WhatsApp Order Report", () => {
  it("groups multiple color variants under the same reference and excludes prices", () => {
    const report = buildWhatsAppOrderReport(
      [
        {
          key: "1::preto",
          frameId: "1",
          referenceCode: "BK-101",
          category: "Bohnke",
          subcategory: "Acetato",
          colorId: "preto",
          colorName: "Preto",
          colorHex: "#141414",
          colorCode: "C1",
          imageUrl: "",
          quantity: 2,
        },
        {
          key: "1::tartaruga",
          frameId: "1",
          referenceCode: "BK-101",
          category: "Bohnke",
          subcategory: "Acetato",
          colorId: "tartaruga",
          colorName: "Tartaruga",
          colorHex: "#6E4528",
          colorCode: "C2",
          imageUrl: "",
          quantity: 3,
        },
        {
          key: "2::dourado",
          frameId: "2",
          referenceCode: "SW-204",
          category: "Swiss",
          subcategory: "Metal",
          colorId: "dourado",
          colorName: "Dourado",
          colorHex: "#C5A25D",
          imageUrl: "",
          quantity: 1,
        },
      ],
      { customerName: "Mariana", storeName: "Ótica Central" },
      "BK-261220-123"
    );

    expect(report).toContain("*BK-101*");
    expect(report).toContain("Cor: Preto [C1] — *2 un.*");
    expect(report).toContain("Cor: Tartaruga [C2] — *3 un.*");
    expect(report).toContain("Subtotal do modelo: 5 un.");
    expect(report).toContain("Modelos distintos: *2*");
    expect(report).toContain("Total de peças: *6 un.*");
    expect(report).not.toMatch(/R\$|preço|valor/i);
  });

  it("normalizes Brazilian WhatsApp numbers cleanly", () => {
    expect(sanitizeWhatsAppNumber("(84) 99638-6557")).toBe("5584996386557");
    expect(sanitizeWhatsAppNumber("5584996386557")).toBe("5584996386557");
  });

  it("detects eyewear colors from catalog text and normalizes color JSON", () => {
    expect(guessColorFromText("REF BK-202 Tartaruga C2")?.name).toBe("Tartaruga");
    expect(guessColorFromText("SW-900 Dourado")?.name).toBe("Dourado");

    const normalized = normalizeFrameColors([
      { name: "Preto", hex: "#141414" },
      { name: "Cristal", hex: "#EAECEF", in_stock: false },
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].in_stock).toBe(true);
    expect(normalized[1].in_stock).toBe(false);
  });
});
