import { useMemo, useState } from "react";
import {
  CheckSquare,
  FileUp,
  Grid,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  DEFAULT_COLOR_PALETTE,
  FrameColorVariant,
  GENDERS,
  MENU_STRUCTURE,
  StoreSettings,
  createColorId,
} from "@/types/catalog";
import {
  ExtractedCatalogItem,
  extractCatalogFromPdf,
} from "@/lib/pdfCatalogExtractor";
import { uploadCatalogImage } from "@/lib/imageUpload";
import { FrameMutationInput } from "@/hooks/useFrames";
import { toast } from "sonner";

interface PdfCatalogImporterProps {
  settings: StoreSettings;
  onCreateFrame: (payload: FrameMutationInput) => Promise<void>;
}

export function PdfCatalogImporter({
  settings,
  onCreateFrame,
}: PdfCatalogImporterProps) {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [extractMode, setExtractMode] = useState<"auto" | "grid">("auto");
  const [gridCols, setGridCols] = useState(2);
  const [gridRows, setGridRows] = useState(3);
  const [groupByBaseRef, setGroupByBaseRef] = useState(true);

  // Batch defaults applied to all imported items
  const [defaultCategory, setDefaultCategory] = useState("Bohnke");
  const [defaultSubcategory, setDefaultSubcategory] = useState(
    MENU_STRUCTURE.Bohnke[0]
  );
  const [defaultGender, setDefaultGender] = useState<string>("Unissex");
  const [defaultQuantity, setDefaultQuantity] = useState(1);

  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState({ current: 0, total: 0 });
  const [items, setItems] = useState<ExtractedCatalogItem[]>([]);

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });

  const selectedItems = useMemo(
    () => items.filter((item) => item.selected),
    [items]
  );

  // Preview how many models will be created when grouping by base reference
  const groupedPreviewCount = useMemo(() => {
    if (!groupByBaseRef) return selectedItems.length;
    const keys = new Set(
      selectedItems.map((i) => (i.baseReference || i.referenceCode).toUpperCase())
    );
    return keys.size;
  }, [selectedItems, groupByBaseRef]);

  const handleRunExtraction = async (fileToProcess?: File) => {
    const targetFile = fileToProcess || pdfFile;
    if (!targetFile) return;

    // Revoke previous previews
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setItems([]);
    setExtracting(true);
    setExtractProgress({ current: 0, total: 0 });

    try {
      const result = await extractCatalogFromPdf(targetFile, {
        mode: extractMode,
        gridCols,
        gridRows,
        onProgress: (current, total) => setExtractProgress({ current, total }),
      });

      setItems(result.items);
      if (result.items.length === 0) {
        toast.warning(
          "Nenhuma foto foi detectada automaticamente. Tente o modo Grade (2×3 ou 3×3)."
        );
      } else {
        toast.success(
          `${result.items.length} fotos extraídas de ${result.totalPages} páginas! Revise os códigos antes de salvar.`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao ler o arquivo PDF.");
    } finally {
      setExtracting(false);
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Envie um arquivo PDF válido.");
      return;
    }
    setPdfFile(file);
    handleRunExtraction(file);
  };

  const updateItem = (id: string, patch: Partial<ExtractedCatalogItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleImportAll = async () => {
    if (selectedItems.length === 0) {
      toast.error("Selecione ao menos uma peça para importar.");
      return;
    }

    setImporting(true);
    let successCount = 0;
    let errorCount = 0;

    try {
      if (groupByBaseRef) {
        // Group extracted photos sharing the same baseReference into ONE model with color variants
        const groups = new Map<string, ExtractedCatalogItem[]>();
        for (const item of selectedItems) {
          const key = (item.baseReference || item.referenceCode).trim().toUpperCase();
          const list = groups.get(key) || [];
          list.push(item);
          groups.set(key, list);
        }

        const entries = Array.from(groups.entries());
        setImportProgress({ done: 0, total: entries.length });

        for (let idx = 0; idx < entries.length; idx++) {
          const [baseRef, variants] = entries[idx];
          try {
            const uploadedVariants: FrameColorVariant[] = [];
            let primaryUrl = "";

            for (let vIdx = 0; vIdx < variants.length; vIdx++) {
              const v = variants[vIdx];
              const upload = await uploadCatalogImage(v.blob, {
                folder: defaultCategory,
                fileBaseName: `${baseRef}-${v.colorCode || vIdx + 1}`,
                cloudinary: {
                  cloudName: settings.cloudinary_cloud_name,
                  uploadPreset: settings.cloudinary_upload_preset,
                },
              });
              if (vIdx === 0) primaryUrl = upload.url;
              uploadedVariants.push({
                id: `${createColorId(v.colorName)}-${vIdx + 1}`,
                name: v.colorName || `Cor ${vIdx + 1}`,
                hex: v.colorHex || "#141414",
                code: v.colorCode || `C${vIdx + 1}`,
                image_url: upload.url,
                in_stock: true,
              });
            }

            await onCreateFrame({
              reference_code: baseRef,
              image_url: primaryUrl,
              category: defaultCategory,
              subcategory: defaultSubcategory || null,
              quantity: defaultQuantity,
              gender: defaultGender,
              colors: uploadedVariants,
            });
            successCount++;
          } catch (err: any) {
            console.error(`Falha ao importar ${baseRef}:`, err);
            errorCount++;
          }
          setImportProgress({ done: idx + 1, total: entries.length });
        }
      } else {
        setImportProgress({ done: 0, total: selectedItems.length });
        for (let idx = 0; idx < selectedItems.length; idx++) {
          const item = selectedItems[idx];
          try {
            const upload = await uploadCatalogImage(item.blob, {
              folder: defaultCategory,
              fileBaseName: item.referenceCode,
              cloudinary: {
                cloudName: settings.cloudinary_cloud_name,
                uploadPreset: settings.cloudinary_upload_preset,
              },
            });

            await onCreateFrame({
              reference_code: item.referenceCode.trim().toUpperCase(),
              image_url: upload.url,
              category: defaultCategory,
              subcategory: defaultSubcategory || null,
              quantity: defaultQuantity,
              gender: defaultGender,
              colors: [
                {
                  id: createColorId(item.colorName),
                  name: item.colorName || "Preto",
                  hex: item.colorHex || "#141414",
                  code: item.colorCode || "C1",
                  image_url: upload.url,
                  in_stock: true,
                },
              ],
            });
            successCount++;
          } catch (err: any) {
            console.error(`Falha ao importar ${item.referenceCode}:`, err);
            errorCount++;
          }
          setImportProgress({ done: idx + 1, total: selectedItems.length });
        }
      }

      if (successCount > 0) {
        toast.success(`${successCount} modelos cadastrados automaticamente!`);
      }
      if (errorCount > 0) {
        toast.warning(
          `${errorCount} modelos não foram salvos (possivelmente código de referência já existente no catálogo).`
        );
      }

      // Clear imported items that succeeded
      if (errorCount === 0) {
        items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
        setItems([]);
        setPdfFile(null);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro & Upload Dropzone */}
      <div className="bg-white border border-neutral-200 p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg uppercase tracking-[0.18em] text-black flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              Importador Automático de Catálogo PDF
            </h2>
            <p className="text-xs text-neutral-500 mt-1 max-w-2xl">
              Envie o PDF do fornecedor para extrair automaticamente as fotos das armações e identificar os códigos de referência e cores sem precisar tirar print ou recortar manualmente.
            </p>
          </div>

          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em]">
            <button
              type="button"
              onClick={() => setExtractMode("auto")}
              className={`px-3 py-2 border inline-flex items-center gap-1.5 ${
                extractMode === "auto"
                  ? "bg-black text-white border-black"
                  : "border-neutral-200 text-neutral-600 hover:border-black"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Automático (Fotos do PDF)
            </button>
            <button
              type="button"
              onClick={() => setExtractMode("grid")}
              className={`px-3 py-2 border inline-flex items-center gap-1.5 ${
                extractMode === "grid"
                  ? "bg-black text-white border-black"
                  : "border-neutral-200 text-neutral-600 hover:border-black"
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              Recorte por Grade
            </button>
          </div>
        </div>

        {/* Grid Controls (shown if Grid mode selected) */}
        {extractMode === "grid" && (
          <div className="flex flex-wrap items-center gap-4 bg-studio p-3.5 border border-neutral-200 text-xs">
            <span className="text-[10px] uppercase tracking-[0.16em] font-semibold text-neutral-600">
              Grade por página:
            </span>
            <label className="flex items-center gap-2">
              Colunas:
              <select
                value={gridCols}
                onChange={(e) => setGridCols(Number(e.target.value))}
                className="px-2 py-1 border border-neutral-300 bg-white"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              Linhas:
              <select
                value={gridRows}
                onChange={(e) => setGridRows(Number(e.target.value))}
                className="px-2 py-1 border border-neutral-300 bg-white"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {pdfFile && (
              <button
                type="button"
                onClick={() => handleRunExtraction()}
                className="px-4 py-1.5 bg-black text-white text-[10px] uppercase tracking-[0.16em] hover:bg-neutral-800"
              >
                Reprocessar PDF
              </button>
            )}
          </div>
        )}

        {/* File Dropzone */}
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-neutral-300 hover:border-black bg-studio/70 py-10 px-6 cursor-pointer transition-colors">
          {extracting ? (
            <div className="text-center space-y-2">
              <Loader2 className="w-7 h-7 animate-spin mx-auto text-black" />
              <p className="text-xs uppercase tracking-[0.18em] font-medium text-black">
                Lendo PDF... Página {extractProgress.current} de{" "}
                {extractProgress.total || "?"}
              </p>
              <p className="text-[11px] text-neutral-500">
                Extraindo imagens e identificando referências próximas
              </p>
            </div>
          ) : (
            <div className="text-center space-y-2">
              <FileUp className="w-8 h-8 text-neutral-400 mx-auto" />
              <p className="text-xs uppercase tracking-[0.18em] font-semibold text-black">
                {pdfFile
                  ? `PDF carregado: ${pdfFile.name} (clique para trocar)`
                  : "Clique ou arraste um catálogo em PDF aqui"}
              </p>
              <p className="text-[11px] text-neutral-500">
                Processado direto no seu navegador · Suporta catálogos do Canva, InDesign e fornecedores
              </p>
            </div>
          )}
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFilePicked}
            className="hidden"
          />
        </label>
      </div>

      {/* Extracted Items Review Queue */}
      {items.length > 0 && (
        <div className="bg-white border border-neutral-200 p-6 space-y-6">
          {/* Batch Defaults Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pb-5 border-b border-neutral-200">
            <div>
              <label className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 block mb-1">
                Coleção Padrão
              </label>
              <select
                value={defaultCategory}
                onChange={(e) => {
                  const cat = e.target.value;
                  setDefaultCategory(cat);
                  setDefaultSubcategory(MENU_STRUCTURE[cat]?.[0] || "");
                }}
                className="w-full px-3 py-2 text-xs border border-neutral-300 bg-white"
              >
                {Object.keys(MENU_STRUCTURE).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 block mb-1">
                Tipo / Linha
              </label>
              <select
                value={defaultSubcategory}
                onChange={(e) => setDefaultSubcategory(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-neutral-300 bg-white"
              >
                {(MENU_STRUCTURE[defaultCategory] || []).map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 block mb-1">
                Gênero
              </label>
              <select
                value={defaultGender}
                onChange={(e) => setDefaultGender(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-neutral-300 bg-white"
              >
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 block mb-1">
                Estoque Inicial
              </label>
              <input
                type="number"
                min={0}
                value={defaultQuantity}
                onChange={(e) => setDefaultQuantity(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-xs border border-neutral-300"
              />
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex items-start gap-2 text-[11px] text-neutral-700 cursor-pointer pb-1">
                <input
                  type="checkbox"
                  checked={groupByBaseRef}
                  onChange={(e) => setGroupByBaseRef(e.target.checked)}
                  className="accent-black mt-0.5"
                />
                <span>
                  Agrupar cores da mesma referência (ex: C1, C2 em 1 modelo)
                </span>
              </label>
            </div>
          </div>

          {/* Selection Actions + Import CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => prev.map((i) => ({ ...i, selected: true })))
                }
                className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-neutral-600 hover:text-black"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Selecionar todas ({items.length})
              </button>
              <span className="text-neutral-300">|</span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => prev.map((i) => ({ ...i, selected: false })))
                }
                className="text-[11px] uppercase tracking-wider text-neutral-500 hover:text-black"
              >
                Desmarcar todas
              </button>
            </div>

            <button
              type="button"
              disabled={importing || selectedItems.length === 0}
              onClick={handleImportAll}
              className="px-7 py-3 bg-black text-white text-[11px] font-semibold uppercase tracking-[0.2em] hover:bg-neutral-800 disabled:opacity-50 inline-flex items-center gap-2.5"
            >
              {importing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Importando {importProgress.done}/{importProgress.total}...
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  Cadastrar {groupedPreviewCount}{" "}
                  {groupedPreviewCount === 1 ? "Modelo" : "Modelos"} ({selectedItems.length} fotos)
                </>
              )}
            </button>
          </div>

          {/* Extracted Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {items.map((item) => (
              <div
                key={item.id}
                className={`border transition-all flex flex-col ${
                  item.selected
                    ? "border-neutral-300 bg-white"
                    : "border-neutral-100 bg-neutral-50 opacity-50"
                }`}
              >
                {/* Image Header */}
                <div className="relative aspect-[4/3] bg-studio p-3 flex items-center justify-center">
                  <img
                    src={item.previewUrl}
                    alt={item.referenceCode}
                    className="w-full h-full object-contain"
                  />
                  <label className="absolute top-2 left-2 bg-white/95 border border-neutral-200 px-2 py-1 flex items-center gap-1.5 text-[10px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) =>
                        updateItem(item.id, { selected: e.target.checked })
                      }
                      className="accent-black"
                    />
                    Pág. {item.pageNumber}
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(item.previewUrl);
                      setItems((prev) => prev.filter((i) => i.id !== item.id));
                    }}
                    className="absolute top-2 right-2 p-1.5 bg-white/90 text-neutral-400 hover:text-red-600 border border-neutral-200"
                    title="Descartar imagem"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Editable Fields */}
                <div className="p-3 space-y-2.5 text-xs">
                  <div>
                    <label className="text-[9px] uppercase tracking-[0.15em] text-neutral-400 block">
                      {groupByBaseRef ? "Referência Base (Modelo)" : "Referência"}
                    </label>
                    <input
                      value={groupByBaseRef ? item.baseReference : item.referenceCode}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        updateItem(
                          item.id,
                          groupByBaseRef
                            ? { baseReference: val, referenceCode: val }
                            : { referenceCode: val, baseReference: val }
                        );
                      }}
                      className="w-full px-2 py-1.5 text-xs font-semibold uppercase tracking-wider border border-neutral-200 focus:border-black focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="col-span-2">
                      <label className="text-[9px] uppercase tracking-[0.15em] text-neutral-400 block">
                        Cor
                      </label>
                      <select
                        value={item.colorName}
                        onChange={(e) => {
                          const name = e.target.value;
                          const preset = DEFAULT_COLOR_PALETTE.find(
                            (p) => p.name === name
                          );
                          updateItem(item.id, {
                            colorName: name,
                            colorHex: preset?.hex || item.colorHex,
                          });
                        }}
                        className="w-full px-1.5 py-1.5 text-[11px] border border-neutral-200 bg-white"
                      >
                        {!DEFAULT_COLOR_PALETTE.some(
                          (p) => p.name === item.colorName
                        ) && <option value={item.colorName}>{item.colorName}</option>}
                        {DEFAULT_COLOR_PALETTE.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[9px] uppercase tracking-[0.15em] text-neutral-400 block">
                        Cód. Cor
                      </label>
                      <input
                        value={item.colorCode}
                        placeholder="C1"
                        onChange={(e) =>
                          updateItem(item.id, {
                            colorCode: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full px-1.5 py-1.5 text-[11px] uppercase border border-neutral-200 focus:border-black focus:outline-none"
                      />
                    </div>
                  </div>

                  {item.rawTextNearby && (
                    <p
                      className="text-[10px] text-neutral-400 truncate"
                      title={item.rawTextNearby}
                    >
                      PDF: {item.rawTextNearby}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
