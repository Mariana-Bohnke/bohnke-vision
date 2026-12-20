import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  Database,
  Edit3,
  Eye,
  EyeOff,
  FileUp,
  Layers,
  Loader2,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useFrames } from "@/hooks/useFrames";
import { useStoreSettings } from "@/hooks/useStoreSettings";
import {
  DEFAULT_COLOR_PALETTE,
  Frame,
  FrameColorVariant,
  MENU_STRUCTURE,
  OrderRecord,
  StoreSettings,
  createColorId,
  guessColorFromText,
} from "@/types/catalog";
import {
  getEffectiveCloudinaryConfig,
  getOptimizedImageUrl,
  isCloudinaryUrl,
  isSupabaseStorageUrl,
  migrateImageUrlToCloudinary,
} from "@/lib/imageUpload";
import { buildWhatsAppUrl } from "@/lib/orderFormatter";
import { FrameFormDialog } from "@/components/admin/FrameFormDialog";
import {
  MergeFramesDialog,
  detectDuplicateModelGroups,
  splitBaseReferenceAndColorCode,
} from "@/components/admin/MergeFramesDialog";
import { PdfCatalogImporter } from "@/components/admin/PdfCatalogImporter";
import { BohnkeLogo } from "@/components/BohnkeLogo";
import { toast } from "sonner";

type AdminTab = "catalog" | "pdf" | "orders" | "settings";

const V2_SQL_SNIPPET = `-- Execute no Supabase -> SQL Editor para habilitar Cores, Configurações e Pedidos:
ALTER TABLE public.frames
  ADD COLUMN IF NOT EXISTS subcategory text,
  ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS gender text DEFAULT 'Unissex',
  ADD COLUMN IF NOT EXISTS colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.store_settings (
  id text PRIMARY KEY DEFAULT 'default',
  store_name text NOT NULL DEFAULT 'Böhnke',
  whatsapp_number text NOT NULL DEFAULT '5584996386557',
  hero_title text NOT NULL DEFAULT 'Revele o seu brilho',
  hero_subtitle text NOT NULL DEFAULT 'Design atemporal, leveza e precisão óptica em cada detalhe.',
  cloudinary_cloud_name text DEFAULT '',
  cloudinary_upload_preset text DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.store_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can view store settings" ON public.store_settings;
CREATE POLICY "Anyone can view store settings" ON public.store_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Authenticated users can manage store settings" ON public.store_settings;
CREATE POLICY "Authenticated users can manage store settings" ON public.store_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  order_code text NOT NULL,
  customer_name text NOT NULL,
  store_name text,
  customer_phone text,
  notes text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_models integer NOT NULL DEFAULT 0,
  total_pieces integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'novo'
);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can create orders" ON public.orders;
CREATE POLICY "Anyone can create orders" ON public.orders FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated users can manage orders" ON public.orders;
CREATE POLICY "Authenticated users can manage orders" ON public.orders FOR ALL TO authenticated USING (true) WITH CHECK (true);`;

export default function Admin() {
  const [session, setSession] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Login form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);

  // Admin navigation & dialogs
  const [activeTab, setActiveTab] = useState<AdminTab>("catalog");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingFrame, setEditingFrame] = useState<Frame | null>(null);
  const [mergeTargets, setMergeTargets] = useState<Frame[]>([]);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [autoMergingAll, setAutoMergingAll] = useState(false);

  // Catalog filters & bulk selection
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("Todas");
  const [storageFilter, setStorageFilter] = useState<"all" | "supabase" | "cloudinary">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Orders state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  // Settings draft & migration progress
  const { settings, tableAvailable, saveSettings } = useStoreSettings();
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrateProgress, setMigrateProgress] = useState({ done: 0, total: 0 });
  const [copiedSql, setCopiedSql] = useState(false);

  const {
    data: frames,
    isLoading: framesLoading,
    supportsColorColumn,
    refresh: refreshFrames,
    createFrame,
    updateFrame,
    deleteFrame,
    bulkDeleteFrames,
    bulkSetStock,
  } = useFrames();

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, []);

  const fetchOrders = async () => {
    setOrdersLoading(true);
    try {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (!error && data) {
        setOrders(data as OrderRecord[]);
      }
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (session && activeTab === "orders") {
      fetchOrders();
    }
  }, [session, activeTab]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password.trim(),
      });
      if (error) throw error;
      toast.success("Bem-vinda ao Painel Administrativo!");
    } catch (err: any) {
      toast.error(err?.message || "E-mail ou senha inválidos.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.info("Sessão encerrada.");
  };

  const stats = useMemo(() => {
    const total = frames.length;
    const available = frames.filter((f) => f.quantity > 0).length;
    const soldOut = total - available;
    const onCloudinary = frames.filter((f) => isCloudinaryUrl(f.image_url)).length;
    const onSupabase = frames.filter((f) => isSupabaseStorageUrl(f.image_url)).length;
    return { total, available, soldOut, onCloudinary, onSupabase };
  }, [frames]);

  const filteredFrames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return frames.filter((f) => {
      if (catFilter !== "Todas" && f.category !== catFilter) return false;
      if (storageFilter === "cloudinary" && !isCloudinaryUrl(f.image_url)) return false;
      if (storageFilter === "supabase" && !isSupabaseStorageUrl(f.image_url)) return false;
      if (!q) return true;
      return (
        f.reference_code.toLowerCase().includes(q) ||
        (f.subcategory || "").toLowerCase().includes(q) ||
        f.colors?.some((c) => c.name.toLowerCase().includes(q))
      );
    });
  }, [frames, search, catFilter, storageFilter]);

  const cloudinaryStatus = getEffectiveCloudinaryConfig({
    cloudName: settingsDraft.cloudinary_cloud_name,
    uploadPreset: settingsDraft.cloudinary_upload_preset,
  });

  const handleMigrateSupabaseToCloudinary = async () => {
    if (!cloudinaryStatus.isConfigured) {
      toast.error("Preencha o Cloud Name e Upload Preset do Cloudinary antes de migrar.");
      return;
    }

    const targets = frames.filter(
      (f) =>
        isSupabaseStorageUrl(f.image_url) ||
        f.colors?.some((c) => isSupabaseStorageUrl(c.image_url))
    );

    if (targets.length === 0) {
      toast.info("Todas as imagens já estão fora do Supabase Storage!");
      return;
    }

    if (
      !confirm(
        `Migrar imagens de ${targets.length} modelos do Supabase Storage para o Cloudinary agora?`
      )
    ) {
      return;
    }

    setMigrating(true);
    setMigrateProgress({ done: 0, total: targets.length });
    let migrated = 0;
    let failed = 0;

    for (let i = 0; i < targets.length; i++) {
      const frame = targets[i];
      try {
        let nextMainUrl = frame.image_url;
        if (isSupabaseStorageUrl(frame.image_url)) {
          nextMainUrl = await migrateImageUrlToCloudinary(frame.image_url, {
            folder: frame.category,
            cloudinary: {
              cloudName: settingsDraft.cloudinary_cloud_name,
              uploadPreset: settingsDraft.cloudinary_upload_preset,
            },
          });
        }

        const nextColors = await Promise.all(
          (frame.colors || []).map(async (c) => {
            if (isSupabaseStorageUrl(c.image_url)) {
              const url = await migrateImageUrlToCloudinary(c.image_url!, {
                folder: frame.category,
                cloudinary: {
                  cloudName: settingsDraft.cloudinary_cloud_name,
                  uploadPreset: settingsDraft.cloudinary_upload_preset,
                },
              });
              return { ...c, image_url: url };
            }
            return c;
          })
        );

        await updateFrame(frame.id, {
          image_url: nextMainUrl,
          colors: nextColors,
        });
        migrated++;
      } catch (err) {
        console.error("Erro migrando frame", frame.reference_code, err);
        failed++;
      }
      setMigrateProgress({ done: i + 1, total: targets.length });
    }

    setMigrating(false);
    if (migrated > 0) {
      toast.success(`${migrated} modelos migrados para o Cloudinary com sucesso!`);
    }
    if (failed > 0) {
      toast.warning(`${failed} modelos não puderam ser migrados (verifique se o Supabase está ativo).`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSettings(settingsDraft);
      toast.success("Configurações da loja salvas!");
    } catch (err: any) {
      toast.error(
        err?.message ||
          "Erro ao salvar configurações. Verifique se executou a migração SQL V2 no Supabase."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    status: OrderRecord["status"]
  ) => {
    const { error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", orderId);
    if (error) {
      toast.error("Erro ao atualizar status");
      return;
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
    toast.success("Status atualizado.");
  };

  // Loading state
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-6 h-6 animate-spin text-black" />
      </div>
    );
  }

  // Dedicated Clean Login Screen (replaces window.prompt!)
  if (!session) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex flex-col justify-center items-center px-4">
        <div className="w-full max-w-md bg-white border border-neutral-200 p-8 sm:p-10 shadow-sm space-y-8">
          <div className="text-center space-y-2.5">
            <Link
              to="/"
              className="inline-flex justify-center text-black hover:opacity-75 transition-opacity"
              aria-label={settings.store_name}
            >
              <BohnkeLogo className="h-9 w-auto" />
            </Link>
            <p className="text-[10px] uppercase tracking-[0.22em] text-neutral-400">
              Painel Administrativo
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="text-[10px] uppercase tracking-[0.18em] font-semibold text-neutral-600 block mb-1.5">
                E-mail
              </label>
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                className="w-full px-3.5 py-3 text-sm border border-neutral-300 focus:border-black focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-[0.18em] font-semibold text-neutral-600 block mb-1.5">
                Senha
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-11 py-3 text-sm border border-neutral-300 focus:border-black focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black"
                  aria-label="Mostrar ou ocultar senha"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full h-12 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.22em] hover:bg-neutral-800 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {loginBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Entrar no Painel
            </button>
          </form>

          <div className="pt-4 border-t border-neutral-100 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-neutral-500 hover:text-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar ao Catálogo
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Admin Workspace
  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-950 flex flex-col">
      {/* Admin Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-neutral-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-neutral-500 hover:text-black"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Catálogo</span>
            </Link>
            <span className="text-neutral-200">|</span>
            <span className="inline-flex items-center gap-2.5 text-black">
              <BohnkeLogo className="h-6 w-auto" />
              <span className="text-neutral-400 font-sans text-[10px] tracking-[0.2em]">
                ADMIN
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingFrame(null);
                setDialogOpen(true);
              }}
              className="px-4 py-2 bg-black text-white text-[10px] font-semibold uppercase tracking-[0.18em] hover:bg-neutral-800 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Modelo
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 text-neutral-500 hover:text-red-600 transition-colors"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 flex items-center gap-6 overflow-x-auto no-scrollbar border-t border-neutral-100">
          {[
            { id: "catalog" as AdminTab, label: `Catálogo (${stats.total})`, icon: Package },
            { id: "pdf" as AdminTab, label: "Importar PDF", icon: FileUp },
            { id: "orders" as AdminTab, label: "Pedidos", icon: ShoppingBag },
            { id: "settings" as AdminTab, label: "Configurações & CDN", icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-3.5 text-[11px] uppercase tracking-[0.16em] inline-flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? "border-black text-black font-semibold"
                    : "border-transparent text-neutral-500 hover:text-black"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-8 space-y-6">
        {/* Schema Migration Helper Banner (shown only if V2 migration not applied yet in Supabase) */}
        {(!tableAvailable || !supportsColorColumn) && (
          <div className="bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                  Atualize a estrutura do banco no Supabase (1 clique)
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Para salvar cores por modelo, histórico de pedidos e configurações do Cloudinary/WhatsApp, copie o SQL e execute em <strong>Supabase → SQL Editor</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(V2_SQL_SNIPPET);
                setCopiedSql(true);
                toast.success("SQL copiado! Cole no SQL Editor do Supabase e clique em Run.");
                setTimeout(() => setCopiedSql(false), 2500);
              }}
              className="px-4 py-2 bg-amber-900 text-white text-[10px] uppercase tracking-[0.16em] font-semibold inline-flex items-center gap-1.5 shrink-0 hover:bg-amber-950"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSql ? "SQL Copiado" : "Copiar SQL V2"}
            </button>
          </div>
        )}

        {/* TAB 1: CATALOG MANAGEMENT */}
        {activeTab === "catalog" && (
          <div className="space-y-6">
            {/* Compact Metrics Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-neutral-200 p-5">
                <span className="text-[10px] uppercase tracking-[0.18em] text-neutral-400">
                  Total de Modelos
                </span>
                <p className="font-display text-3xl text-black mt-1 tabular-nums">
                  {stats.total}
                </p>
              </div>
              <div className="bg-white border border-neutral-200 p-5">
                <span className="text-[10px] uppercase tracking-[0.18em] text-neutral-400">
                  Disponíveis
                </span>
                <p className="font-display text-3xl text-emerald-700 mt-1 tabular-nums">
                  {stats.available}
                </p>
              </div>
              <div className="bg-white border border-neutral-200 p-5">
                <span className="text-[10px] uppercase tracking-[0.18em] text-neutral-400">
                  Fotos no Cloudinary (CDN)
                </span>
                <p className="font-display text-3xl text-black mt-1 tabular-nums">
                  {stats.onCloudinary}
                </p>
              </div>
              <div className="bg-white border border-neutral-200 p-5">
                <span className="text-[10px] uppercase tracking-[0.18em] text-neutral-400">
                  Ainda no Supabase Storage
                </span>
                <p
                  className={`font-display text-3xl mt-1 tabular-nums ${
                    stats.onSupabase > 0 ? "text-amber-600" : "text-neutral-400"
                  }`}
                >
                  {stats.onSupabase}
                </p>
              </div>
            </div>

            {/* Auto-Detected Duplicate Reference Groups Banner */}
            {(() => {
              const duplicateGroups = detectDuplicateModelGroups(frames);
              if (duplicateGroups.length === 0) return null;

              const handleAutoMergeAllGroups = async () => {
                if (!supportsColorColumn) {
                  toast.error(
                    "Execute primeiro o 'Copiar SQL V2' no Supabase SQL Editor para habilitar múltiplas cores antes de unificar."
                  );
                  return;
                }
                if (
                  !confirm(
                    `Unificar automaticamente ${duplicateGroups.length} grupos de referências repetidas (mantendo cada foto como uma cor selecionável)? Você poderá renomear os nomes das cores depois.`
                  )
                ) {
                  return;
                }
                setAutoMergingAll(true);
                let mergedCount = 0;
                try {
                  for (const group of duplicateGroups) {
                    const primary = group.frames[0];
                    const duplicates = group.frames.slice(1).map((f) => f.id);
                    const colors: FrameColorVariant[] = group.frames.map((f, idx) => {
                      const { colorCode } = splitBaseReferenceAndColorCode(f.reference_code);
                      const guessed = guessColorFromText(f.reference_code);
                      const preset =
                        DEFAULT_COLOR_PALETTE[idx % DEFAULT_COLOR_PALETTE.length];
                      return {
                        id: `${createColorId(colorCode || `cor-${idx + 1}`)}-${idx + 1}`,
                        name:
                          guessed?.name ||
                          (colorCode ? `Cor ${colorCode}` : preset.name),
                        hex: guessed?.hex || preset.hex,
                        code: colorCode || `C${idx + 1}`,
                        image_url: f.image_url,
                        in_stock: f.quantity > 0,
                      };
                    });

                    // 1. Save color variants on primary first (no data loss if DB fails)
                    await updateFrame(primary.id, {
                      image_url: primary.image_url,
                      colors,
                      quantity: Math.max(
                        1,
                        group.frames.reduce((s, f) => s + (f.quantity || 0), 0)
                      ),
                    });
                    // 2. Remove merged duplicates
                    await bulkDeleteFrames(duplicates);
                    // 3. Rename primary to clean base reference
                    await updateFrame(primary.id, {
                      reference_code: group.baseReference,
                    });
                    mergedCount++;
                  }
                  toast.success(
                    `${mergedCount} modelos unificados com suas cores e fotos!`
                  );
                } catch (err: any) {
                  toast.error(err?.message || "Erro ao unificar grupos.");
                } finally {
                  setAutoMergingAll(false);
                }
              };

              return (
                <div className="bg-white border border-neutral-900 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Layers className="w-5 h-5 text-black shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-black">
                          {duplicateGroups.length}{" "}
                          {duplicateGroups.length === 1
                            ? "modelo repetido detectado"
                            : "modelos repetidos detectados"}{" "}
                          (cores separadas)
                        </p>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          Clique em qualquer referência abaixo para revisar e dar nome às cores, ou unifique todos de uma vez mantendo cada foto intacta.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={autoMergingAll}
                      onClick={handleAutoMergeAllGroups}
                      className="px-4 py-2 bg-black text-white text-[10px] uppercase tracking-[0.16em] font-semibold hover:bg-neutral-800 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
                    >
                      {autoMergingAll ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Layers className="w-3.5 h-3.5" />
                      )}
                      Unificar Todos ({duplicateGroups.length})
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {duplicateGroups.slice(0, 18).map((group) => (
                      <button
                        key={group.baseReference}
                        type="button"
                        onClick={() => {
                          setMergeTargets(group.frames);
                          setMergeDialogOpen(true);
                        }}
                        className="px-3 py-1.5 text-[11px] border border-neutral-300 hover:border-black hover:bg-neutral-50 transition-colors inline-flex items-center gap-1.5"
                      >
                        <span className="font-semibold uppercase tracking-wider">
                          {group.baseReference}
                        </span>
                        <span className="text-neutral-400">
                          ({group.frames.length} cores)
                        </span>
                      </button>
                    ))}
                    {duplicateGroups.length > 18 && (
                      <span className="text-[11px] text-neutral-400 self-center pl-1">
                        +{duplicateGroups.length - 18} grupos
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Filter & Bulk Action Toolbar */}
            <div className="bg-white border border-neutral-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar referência, linha ou cor..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 focus:border-black focus:outline-none"
                  />
                </div>

                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="px-3 py-2 text-xs border border-neutral-200 bg-white"
                >
                  <option value="Todas">Todas as Coleções</option>
                  {Object.keys(MENU_STRUCTURE).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={storageFilter}
                  onChange={(e) => setStorageFilter(e.target.value as any)}
                  className="px-3 py-2 text-xs border border-neutral-200 bg-white"
                >
                  <option value="all">Todas as Origens</option>
                  <option value="cloudinary">Cloudinary CDN</option>
                  <option value="supabase">Supabase Storage</option>
                </select>

                <button
                  type="button"
                  onClick={() => refreshFrames()}
                  className="p-2 border border-neutral-200 hover:border-black text-neutral-600"
                  title="Recarregar lista"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-neutral-100">
                  <span className="text-[11px] font-medium text-neutral-600 mr-1">
                    {selectedIds.length} selecionados:
                  </span>
                  {selectedIds.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = frames.filter((f) => selectedIds.includes(f.id));
                        setMergeTargets(chosen);
                        setMergeDialogOpen(true);
                      }}
                      className="px-3 py-1.5 text-[10px] uppercase tracking-wider bg-black text-white hover:bg-neutral-800 inline-flex items-center gap-1.5"
                    >
                      <Layers className="w-3 h-3" />
                      Unificar Cores ({selectedIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await bulkSetStock(selectedIds, 1);
                      setSelectedIds([]);
                      toast.success("Marcados como disponíveis.");
                    }}
                    className="px-3 py-1.5 text-[10px] uppercase tracking-wider border border-neutral-300 hover:border-black"
                  >
                    Disponível
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await bulkSetStock(selectedIds, 0);
                      setSelectedIds([]);
                      toast.success("Marcados como esgotados.");
                    }}
                    className="px-3 py-1.5 text-[10px] uppercase tracking-wider border border-neutral-300 hover:border-black"
                  >
                    Esgotar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Excluir ${selectedIds.length} modelos definitivamente?`)) return;
                      await bulkDeleteFrames(selectedIds);
                      setSelectedIds([]);
                      toast.success("Modelos excluídos.");
                    }}
                    className="px-3 py-1.5 text-[10px] uppercase tracking-wider bg-red-600 text-white hover:bg-red-700"
                  >
                    Excluir
                  </button>
                </div>
              )}
            </div>

            {/* Catalog Table */}
            <div className="bg-white border border-neutral-200 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#FAFAFA] text-[10px] uppercase tracking-[0.18em] text-neutral-500">
                    <th className="p-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={
                          filteredFrames.length > 0 &&
                          selectedIds.length === filteredFrames.length
                        }
                        onChange={(e) =>
                          setSelectedIds(
                            e.target.checked ? filteredFrames.map((f) => f.id) : []
                          )
                        }
                        className="accent-black"
                      />
                    </th>
                    <th className="p-3.5">Foto</th>
                    <th className="p-3.5">Referência</th>
                    <th className="p-3.5">Coleção / Linha</th>
                    <th className="p-3.5">Cores</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Imagem</th>
                    <th className="p-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {framesLoading ? (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-neutral-400">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                      </td>
                    </tr>
                  ) : filteredFrames.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-neutral-400">
                        Nenhum modelo encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredFrames.map((frame) => {
                      const isSoldOut = frame.quantity === 0;
                      const isSelected = selectedIds.includes(frame.id);
                      const onCdn = isCloudinaryUrl(frame.image_url);

                      return (
                        <tr key={frame.id} className="hover:bg-neutral-50/80 transition-colors">
                          <td className="p-3.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) =>
                                setSelectedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, frame.id]
                                    : prev.filter((id) => id !== frame.id)
                                )
                              }
                              className="accent-black"
                            />
                          </td>
                          <td className="p-3.5">
                            <div className="w-16 h-12 bg-studio flex items-center justify-center p-1">
                              <img
                                src={getOptimizedImageUrl(frame.image_url, 180)}
                                alt={frame.reference_code}
                                className="w-full h-full object-contain"
                              />
                            </div>
                          </td>
                          <td className="p-3.5">
                            <p className="font-semibold uppercase tracking-wider text-black">
                              {frame.reference_code}
                            </p>
                            <p className="text-[10px] text-neutral-400">
                              {frame.gender || "Unissex"}
                            </p>
                          </td>
                          <td className="p-3.5 text-neutral-600">
                            {frame.category}
                            {frame.subcategory ? ` · ${frame.subcategory}` : ""}
                          </td>
                          <td className="p-3.5">
                            {frame.colors?.length > 0 ? (
                              <div className="flex items-center gap-1.5 flex-wrap max-w-[180px]">
                                {frame.colors.map((c) => (
                                  <span
                                    key={c.id}
                                    title={c.name}
                                    className="w-4 h-4 rounded-full border border-black/20"
                                    style={{ backgroundColor: c.hex }}
                                  />
                                ))}
                              </div>
                            ) : (
                              <span className="text-[10px] text-neutral-400">Padrão</span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await updateFrame(frame.id, {
                                  quantity: isSoldOut ? 1 : 0,
                                });
                                toast.success(
                                  isSoldOut
                                    ? `${frame.reference_code} disponível novamente`
                                    : `${frame.reference_code} marcado como esgotado`
                                );
                              }}
                              className={`px-2.5 py-1 text-[10px] uppercase tracking-wider font-medium border transition-colors ${
                                isSoldOut
                                  ? "bg-neutral-100 text-neutral-500 border-neutral-200 hover:border-black"
                                  : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-500"
                              }`}
                            >
                              {isSoldOut ? "Esgotado" : `Disp. (${frame.quantity})`}
                            </button>
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] uppercase tracking-wider ${
                                onCdn ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              {onCdn ? (
                                <>
                                  <Cloud className="w-3 h-3" /> Cloudinary
                                </>
                              ) : (
                                <>
                                  <Database className="w-3 h-3" /> Supabase
                                </>
                              )}
                            </span>
                          </td>
                          <td className="p-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFrame(frame);
                                setDialogOpen(true);
                              }}
                              className="p-2 text-neutral-500 hover:text-black transition-colors"
                              title="Editar modelo"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm(`Excluir modelo ${frame.reference_code}?`)) return;
                                await deleteFrame(frame.id);
                                toast.success("Modelo excluído.");
                              }}
                              className="p-2 text-neutral-400 hover:text-red-600 transition-colors"
                              title="Excluir modelo"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: PDF IMPORTER */}
        {activeTab === "pdf" && (
          <PdfCatalogImporter
            settings={settingsDraft}
            onCreateFrame={createFrame}
          />
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === "orders" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg uppercase tracking-[0.18em]">
                  Pedidos Recebidos pelo Catálogo
                </h2>
                <p className="text-xs text-neutral-500">
                  Histórico de relatórios enviados via WhatsApp (referências, cores e quantidades, sem valores).
                </p>
              </div>
              <button
                type="button"
                onClick={fetchOrders}
                className="px-4 py-2 border border-neutral-300 text-[10px] uppercase tracking-[0.16em] hover:border-black inline-flex items-center gap-1.5 bg-white"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Atualizar
              </button>
            </div>

            {ordersLoading ? (
              <div className="bg-white border border-neutral-200 p-12 text-center">
                <Loader2 className="w-5 h-5 animate-spin mx-auto" />
              </div>
            ) : orders.length === 0 ? (
              <div className="bg-white border border-neutral-200 p-12 text-center text-xs text-neutral-500">
                Nenhum pedido registrado ainda. Quando um cliente enviar um pedido pelo catálogo, ele aparecerá aqui.
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white border border-neutral-200 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-semibold text-sm uppercase tracking-wider">
                            #{order.order_code}
                          </span>
                          <span className="text-xs text-neutral-500">
                            {new Intl.DateTimeFormat("pt-BR", {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(order.created_at))}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-800 mt-1">
                          <strong>{order.customer_name}</strong>
                          {order.store_name ? ` · ${order.store_name}` : ""}
                          {order.customer_phone ? ` · ${order.customer_phone}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-medium bg-studio px-3 py-1.5 border border-neutral-200">
                          {order.total_models} modelos · {order.total_pieces} peças
                        </span>
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleUpdateOrderStatus(
                              order.id,
                              e.target.value as OrderRecord["status"]
                            )
                          }
                          className="px-2.5 py-1.5 text-xs border border-neutral-300 bg-white"
                        >
                          <option value="novo">Novo</option>
                          <option value="em_separacao">Em Separação</option>
                          <option value="enviado">Enviado</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                        {order.customer_phone && (
                          <a
                            href={buildWhatsAppUrl(
                              order.customer_phone,
                              `Olá ${order.customer_name}! Recebemos seu pedido #${order.order_code} no catálogo ${settings.store_name}.`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 border border-neutral-300 hover:border-black"
                            title="Responder cliente no WhatsApp"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {(order.items || []).map((item, idx) => (
                        <div
                          key={`${order.id}-${idx}`}
                          className="flex items-center justify-between gap-2 bg-studio/70 px-3 py-2 text-xs border border-neutral-100"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: item.color_hex || "#141414" }}
                            />
                            <span className="font-semibold uppercase">
                              {item.reference_code}
                            </span>
                            <span className="text-neutral-500 truncate">
                              {item.color_name}
                            </span>
                          </div>
                          <span className="font-semibold tabular-nums shrink-0">
                            {item.quantity} un.
                          </span>
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <p className="text-xs text-neutral-500 italic">
                        Obs.: {order.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: SETTINGS, WHATSAPP & CLOUDINARY CDN */}
        {activeTab === "settings" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Store & WhatsApp + Cloudinary Config Form */}
            <form
              onSubmit={handleSaveSettings}
              className="lg:col-span-7 bg-white border border-neutral-200 p-6 space-y-6"
            >
              <div>
                <h2 className="font-display text-lg uppercase tracking-[0.18em]">
                  Configurações da Loja & WhatsApp
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  O número abaixo recebe todos os relatórios de pedido enviados pela sacola do catálogo.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Nome da Marca
                  </label>
                  <input
                    value={settingsDraft.store_name}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, store_name: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    WhatsApp de Pedidos (com DDI 55)
                  </label>
                  <input
                    value={settingsDraft.whatsapp_number}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        whatsapp_number: e.target.value.replace(/\D/g, ""),
                      }))
                    }
                    placeholder="5584996386557"
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Título do Banner Principal
                  </label>
                  <input
                    value={settingsDraft.hero_title}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, hero_title: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                    Subtítulo do Banner
                  </label>
                  <textarea
                    rows={2}
                    value={settingsDraft.hero_subtitle}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, hero_subtitle: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none resize-none"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-200 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-[0.18em] flex items-center gap-2">
                      <Cloud className="w-4 h-4" />
                      Cloudinary CDN (Fotos nunca pausam)
                    </h3>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Plano gratuito com 25 GB de tráfego/armazenamento e otimização automática WebP.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-[10px] uppercase tracking-wider font-semibold ${
                      cloudinaryStatus.isConfigured
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-neutral-100 text-neutral-500 border border-neutral-200"
                    }`}
                  >
                    {cloudinaryStatus.isConfigured ? "Ativo" : "Não configurado"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                      Cloudinary Cloud Name
                    </label>
                    <input
                      value={settingsDraft.cloudinary_cloud_name}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          cloudinary_cloud_name: e.target.value.trim(),
                        }))
                      }
                      placeholder="ex: dxy123abc"
                      className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-500 block mb-1">
                      Upload Preset (Unsigned)
                    </label>
                    <input
                      value={settingsDraft.cloudinary_upload_preset}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          cloudinary_upload_preset: e.target.value.trim(),
                        }))
                      }
                      placeholder="ex: bohnke_catalog"
                      className="w-full px-3 py-2 text-xs border border-neutral-300 focus:border-black focus:outline-none font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="px-8 py-3 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.2em] hover:bg-neutral-800 disabled:opacity-60 inline-flex items-center gap-2"
              >
                {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
                Salvar Configurações
              </button>
            </form>

            {/* Right Column: Migration Tool & Quick Setup Guide */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-neutral-200 p-6 space-y-4">
                <h3 className="font-display text-base uppercase tracking-[0.18em]">
                  Migrar Fotos Existentes
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Você possui <strong>{stats.onSupabase}</strong> modelos com fotos ainda hospedadas no Supabase Storage e <strong>{stats.onCloudinary}</strong> no Cloudinary.
                </p>
                <button
                  type="button"
                  disabled={
                    migrating ||
                    stats.onSupabase === 0 ||
                    !cloudinaryStatus.isConfigured
                  }
                  onClick={handleMigrateSupabaseToCloudinary}
                  className="w-full py-3 bg-black text-white text-[10px] font-semibold uppercase tracking-[0.2em] hover:bg-neutral-800 disabled:opacity-40 inline-flex items-center justify-center gap-2"
                >
                  {migrating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Migrando {migrateProgress.done}/{migrateProgress.total}...
                    </>
                  ) : (
                    <>
                      <Cloud className="w-4 h-4" />
                      Migrar {stats.onSupabase} Fotos para Cloudinary
                    </>
                  )}
                </button>
              </div>

              <div className="bg-white border border-neutral-200 p-6 space-y-3 text-xs text-neutral-600 leading-relaxed">
                <h3 className="font-display text-sm uppercase tracking-[0.18em] text-black">
                  Como configurar o Cloudinary (grátis em 2 min)
                </h3>
                <ol className="list-decimal pl-4 space-y-1.5">
                  <li>
                    Crie uma conta gratuita em <strong>cloudinary.com</strong> e copie o seu <strong>Cloud Name</strong> no Dashboard.
                  </li>
                  <li>
                    Vá em <strong>Settings → Upload → Upload presets → Add upload preset</strong>.
                  </li>
                  <li>
                    Em <strong>Signing Mode</strong>, selecione <strong>Unsigned</strong>, dê um nome (ex: <code>bohnke_catalog</code>) e salve.
                  </li>
                  <li>
                    Cole ambos ao lado e clique em <strong>Salvar Configurações</strong>. A partir daí, todas as fotos novas (e as migradas) ficarão na CDN eterna!
                  </li>
                </ol>
              </div>
            </div>
          </div>
        )}
      </main>

      <FrameFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialFrame={editingFrame}
        settings={settingsDraft}
        onSave={async (payload, editingId) => {
          if (editingId) {
            await updateFrame(editingId, payload);
          } else {
            await createFrame(payload);
          }
        }}
      />

      <MergeFramesDialog
        open={mergeDialogOpen}
        onOpenChange={setMergeDialogOpen}
        framesToMerge={mergeTargets}
        onMergeConfirm={async (primaryId, duplicateIds, mergedPayload) => {
          if (!supportsColorColumn) {
            throw new Error(
              "Execute primeiro o 'Copiar SQL V2' no Supabase SQL Editor para habilitar múltiplas cores."
            );
          }
          const { reference_code, ...safeData } = mergedPayload;
          await updateFrame(primaryId, safeData);
          await bulkDeleteFrames(duplicateIds);
          if (reference_code) {
            await updateFrame(primaryId, { reference_code });
          }
          setSelectedIds([]);
        }}
      />
    </div>
  );
}
