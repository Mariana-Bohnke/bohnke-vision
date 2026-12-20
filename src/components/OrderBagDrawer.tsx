import { useState } from "react";
import {
  Check,
  Copy,
  Eye,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useOrderCart } from "@/contexts/OrderCartContext";
import { StoreSettings } from "@/types/catalog";
import { getOptimizedImageUrl } from "@/lib/imageUpload";
import {
  buildWhatsAppOrderReport,
  buildWhatsAppUrl,
  generateOrderCode,
} from "@/lib/orderFormatter";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

interface OrderBagDrawerProps {
  settings: StoreSettings;
}

export function OrderBagDrawer({ settings }: OrderBagDrawerProps) {
  const {
    items,
    isOpen,
    setIsOpen,
    totalPieces,
    totalModels,
    updateQuantity,
    removeItem,
    clearCart,
  } = useOrderCart();

  const [customerName, setCustomerName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  const previewOrderCode = "PREVIEW";
  const reportPreview = buildWhatsAppOrderReport(
    items,
    {
      customerName: customerName || "Seu Nome",
      storeName,
      customerPhone,
      notes,
    },
    previewOrderCode,
    settings.store_name
  );

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!items.length) return;
    if (!customerName.trim()) {
      toast.error("Informe seu nome para identificar o pedido.");
      return;
    }

    setSubmitting(true);
    const orderCode = generateOrderCode();
    const reportText = buildWhatsAppOrderReport(
      items,
      { customerName, storeName, customerPhone, notes },
      orderCode,
      settings.store_name
    );

    try {
      // Save order record in Supabase (silently skipped if V2 migration not applied yet)
      await supabase.from("orders").insert({
        order_code: orderCode,
        customer_name: customerName.trim(),
        store_name: storeName.trim() || null,
        customer_phone: customerPhone.trim() || null,
        notes: notes.trim() || null,
        items: items.map((i) => ({
          frame_id: i.frameId,
          reference_code: i.referenceCode,
          category: i.category,
          subcategory: i.subcategory,
          color_name: i.colorName,
          color_hex: i.colorHex,
          color_code: i.colorCode,
          quantity: i.quantity,
          image_url: i.imageUrl,
        })),
        total_models: totalModels,
        total_pieces: totalPieces,
        status: "novo",
      });
    } catch {
      // Never block WhatsApp dispatch if orders table isn't migrated yet
    } finally {
      setSubmitting(false);
    }

    const url = buildWhatsAppUrl(settings.whatsapp_number, reportText);
    window.open(url, "_blank", "noopener,noreferrer");

    toast.success(`Pedido #${orderCode} pronto no WhatsApp!`, {
      description: "Se quiser iniciar um novo pedido, limpe a sacola abaixo.",
    });
  };

  const handleCopyReport = async () => {
    const orderCode = generateOrderCode();
    const reportText = buildWhatsAppOrderReport(
      items,
      {
        customerName: customerName || "Cliente",
        storeName,
        customerPhone,
        notes,
      },
      orderCode,
      settings.store_name
    );
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    toast.success("Relatório copiado para a área de transferência.");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[460px] p-0 flex flex-col bg-white border-l border-neutral-200"
      >
        {/* Header */}
        <SheetHeader className="px-6 py-5 border-b border-neutral-200 text-left space-y-1">
          <div className="flex items-center justify-between pr-6">
            <SheetTitle className="font-display text-lg tracking-[0.22em] uppercase text-black font-medium">
              Seu Pedido
            </SheetTitle>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (confirm("Deseja limpar todos os itens do pedido?")) {
                    clearCart();
                  }
                }}
                className="text-[10px] uppercase tracking-[0.16em] text-neutral-400 hover:text-red-600 transition-colors"
              >
                Limpar
              </button>
            )}
          </div>
          <p className="text-[11px] text-neutral-500 tracking-wide">
            {items.length === 0
              ? "Nenhum modelo selecionado ainda."
              : `${totalModels} ${totalModels === 1 ? "modelo" : "modelos"} · ${totalPieces} ${
                  totalPieces === 1 ? "peça" : "peças"
                } (sem valores)`}
          </p>
        </SheetHeader>

        {/* Body */}
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
            <div className="w-16 h-16 rounded-full bg-studio flex items-center justify-center mb-5">
              <ShoppingBag className="w-6 h-6 text-neutral-400 stroke-[1.5]" />
            </div>
            <h3 className="font-display text-base uppercase tracking-[0.18em] text-black mb-2">
              Sacola Vazia
            </h3>
            <p className="text-xs text-neutral-500 max-w-[260px] leading-relaxed mb-6">
              Explore as coleções, escolha as cores e quantidades desejadas e envie o relatório completo direto para o nosso WhatsApp.
            </p>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="border border-black px-7 py-2.5 text-[10px] uppercase tracking-[0.2em] font-semibold hover:bg-black hover:text-white transition-colors"
            >
              Explorar Catálogo
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Items List */}
            <div className="divide-y divide-neutral-100">
              {items.map((item) => (
                <div key={item.key} className="py-4 first:pt-0 flex gap-4">
                  <div className="w-20 h-16 bg-studio shrink-0 flex items-center justify-center p-1.5">
                    <img
                      src={getOptimizedImageUrl(item.imageUrl, 240)}
                      alt={item.referenceCode}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-black">
                          {item.referenceCode}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: item.colorHex }}
                          />
                          <span className="text-[11px] text-neutral-600 truncate">
                            {item.colorName}
                            {item.colorCode ? ` (${item.colorCode})` : ""}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="text-neutral-300 hover:text-red-600 transition-colors p-1"
                        aria-label={`Remover ${item.referenceCode}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between mt-2.5">
                      <span className="text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                        {item.category}
                      </span>

                      <div className="inline-flex items-center border border-neutral-200">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.key, item.quantity - 1)}
                          className="w-7 h-7 flex items-center justify-center text-neutral-600 hover:text-black hover:bg-neutral-50"
                          aria-label="Diminuir"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-8 text-center text-xs font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.key, item.quantity + 1)}
                          className="w-7 h-7 flex items-center justify-center text-neutral-600 hover:text-black hover:bg-neutral-50"
                          aria-label="Aumentar"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Customer Identification Form */}
            <form
              id="whatsapp-order-form"
              onSubmit={handleSendWhatsApp}
              className="space-y-3.5 pt-4 border-t border-neutral-200"
            >
              <p className="text-[10px] uppercase tracking-[0.2em] font-semibold text-black">
                Dados para o Relatório
              </p>

              <div>
                <label className="text-[10px] uppercase tracking-[0.14em] text-neutral-500 block mb-1">
                  Seu Nome *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex: Maria Silva"
                  className="w-full px-3 py-2.5 text-xs border border-neutral-300 focus:border-black focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase tracking-[0.14em] text-neutral-500 block mb-1">
                    Ótica / Empresa
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2.5 text-xs border border-neutral-300 focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.14em] text-neutral-500 block mb-1">
                    WhatsApp / Telefone
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="(84) 99999-9999"
                    className="w-full px-3 py-2.5 text-xs border border-neutral-300 focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-[0.14em] text-neutral-500 block mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Alguma preferência de envio ou observação..."
                  className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none resize-none"
                />
              </div>

              {/* Report Preview Toggle */}
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-neutral-500 hover:text-black transition-colors pt-1"
              >
                <Eye className="w-3.5 h-3.5" />
                {showPreview ? "Ocultar prévia do relatório" : "Ver prévia do relatório"}
              </button>

              {showPreview && (
                <pre className="bg-studio border border-neutral-200 p-3.5 text-[11px] font-mono whitespace-pre-wrap text-neutral-700 max-h-48 overflow-y-auto leading-relaxed">
                  {reportPreview}
                </pre>
              )}
            </form>
          </div>
        )}

        {/* Footer Summary + WhatsApp Dispatch */}
        {items.length > 0 && (
          <div className="px-6 py-5 border-t border-neutral-200 bg-white space-y-3">
            <div className="flex items-center justify-between text-xs pb-1">
              <span className="uppercase tracking-[0.16em] text-neutral-500">
                Total do Pedido
              </span>
              <span className="font-semibold text-black tabular-nums">
                {totalModels} {totalModels === 1 ? "modelo" : "modelos"} · {totalPieces}{" "}
                {totalPieces === 1 ? "peça" : "peças"}
              </span>
            </div>

            <button
              type="submit"
              form="whatsapp-order-form"
              disabled={submitting}
              className="w-full h-12 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.2em] hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <MessageCircle className="w-4 h-4" />
              {submitting ? "Preparando..." : "Enviar Relatório no WhatsApp"}
            </button>

            <button
              type="button"
              onClick={handleCopyReport}
              className="w-full h-10 border border-neutral-300 text-neutral-700 text-[10px] uppercase tracking-[0.18em] hover:border-black hover:text-black transition-colors flex items-center justify-center gap-2"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Relatório Copiado" : "Copiar Relatório"}
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
