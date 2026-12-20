import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { CartItem, Frame, FrameColorVariant } from "@/types/catalog";

const STORAGE_KEY = "bohnke_order_bag_v1";

interface OrderCartContextValue {
  items: CartItem[];
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  totalPieces: number;
  totalModels: number;
  addItem: (
    frame: Frame,
    color: Pick<FrameColorVariant, "id" | "name" | "hex" | "code" | "image_url">,
    quantity: number
  ) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
}

const OrderCartContext = createContext<OrderCartContextValue | null>(null);

export function OrderCartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const addItem: OrderCartContextValue["addItem"] = (frame, color, quantity) => {
    const safeQty = Math.max(1, Math.floor(quantity || 1));
    const key = `${frame.id}::${color.id}`;

    setItems((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) =>
          i.key === key ? { ...i, quantity: i.quantity + safeQty } : i
        );
      }
      return [
        ...prev,
        {
          key,
          frameId: frame.id,
          referenceCode: frame.reference_code,
          category: frame.category,
          subcategory: frame.subcategory,
          colorId: color.id,
          colorName: color.name,
          colorHex: color.hex,
          colorCode: color.code,
          imageUrl: color.image_url || frame.image_url,
          quantity: safeQty,
        },
      ];
    });
  };

  const updateQuantity = (key: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.key !== key));
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.key === key ? { ...i, quantity: Math.floor(quantity) } : i))
    );
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  };

  const clearCart = () => setItems([]);

  const { totalPieces, totalModels } = useMemo(() => {
    const pieces = items.reduce((sum, item) => sum + item.quantity, 0);
    const uniqueRefs = new Set(items.map((item) => item.referenceCode));
    return { totalPieces: pieces, totalModels: uniqueRefs.size };
  }, [items]);

  return (
    <OrderCartContext.Provider
      value={{
        items,
        isOpen,
        setIsOpen,
        totalPieces,
        totalModels,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </OrderCartContext.Provider>
  );
}

export function useOrderCart() {
  const ctx = useContext(OrderCartContext);
  if (!ctx) {
    throw new Error("useOrderCart must be used within OrderCartProvider");
  }
  return ctx;
}
