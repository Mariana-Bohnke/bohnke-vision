import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  DEFAULT_COLOR_PALETTE,
  guessColorFromText,
} from "@/types/catalog";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedCatalogItem {
  id: string;
  pageNumber: number;
  previewUrl: string;
  blob: Blob;
  referenceCode: string;
  baseReference: string;
  colorName: string;
  colorHex: string;
  colorCode: string;
  rawTextNearby: string;
  selected: boolean;
  sourceMethod: "embedded" | "auto-crop" | "grid";
}

interface TextBox {
  text: string;
  x: number;
  y: number; // PDF coordinate (0 = bottom)
  width: number;
  height: number;
}

interface ImagePlacement {
  objName: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

// Multiply two 2D affine transform matrices [a, b, c, d, e, f]
function multiplyTransform(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function getImageBBoxFromCTM(ctm: number[]) {
  // Unit square corners (0,0), (1,0), (0,1), (1,1) transformed by CTM
  const pts = [
    [ctm[4], ctm[5]],
    [ctm[0] + ctm[4], ctm[1] + ctm[5]],
    [ctm[2] + ctm[4], ctm[3] + ctm[5]],
    [ctm[0] + ctm[2] + ctm[4], ctm[1] + ctm[3] + ctm[5]],
  ];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Extracts eyewear reference code + color code from nearby PDF text.
 * Recognizes patterns such as: "REF: BK-102 C1", "SW2045-C2", "BH 8812 Preto", "4012 C3".
 */
export function parseReferenceAndColor(rawText: string, fallbackLabel: string): {
  referenceCode: string;
  baseReference: string;
  colorCode: string;
  colorName: string;
  colorHex: string;
} {
  const cleaned = rawText
    .replace(/\s+/g, " ")
    .replace(/R\$\s*[\d.,]+/gi, "") // Strip prices if present in supplier PDF
    .trim();

  // Pattern A: Böhnke style "91054 4737" (model number + color number)
  const bohnkePairMatch = cleaned.match(/\b(\d{4,6})\s+(\d{3,5})\b/);
  if (bohnkePairMatch) {
    const baseReference = bohnkePairMatch[1];
    const colorCode = bohnkePairMatch[2];
    const guessed = guessColorFromText(cleaned);
    return {
      referenceCode: `${baseReference} ${colorCode}`,
      baseReference,
      colorCode,
      colorName: guessed?.name || `Cor ${colorCode}`,
      colorHex: guessed?.hex || DEFAULT_COLOR_PALETTE[0].hex,
    };
  }

  // Look for explicit "REF" / "MOD" / "COD" prefix first
  let refMatch = cleaned.match(
    /(?:REF\.?|MOD\.?|C[ÓO]D\.?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9\-_/.]{2,20})/i
  );

  // Otherwise match typical eyewear codes like BK-1042, SW 203, RB3025, 8821-C1, A2045
  if (!refMatch) {
    refMatch = cleaned.match(
      /\b([A-Z]{1,4}[\s-]?\d{2,6}[A-Z0-9-]{0,5}|\d{3,6}[A-Z]{0,3})\b/i
    );
  }

  let referenceCode = (refMatch?.[1] || fallbackLabel)
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9\-/.]/g, "");

  if (referenceCode.length < 2) {
    referenceCode = fallbackLabel;
  }

  // Detect color suffix like C1, C02, COR 3, COL 04
  const colorCodeMatch = cleaned.match(/\b(?:COR|COL|C)\s*[-#:]?\s*(\d{1,3}[A-Z]?)\b/i);
  const colorCode = colorCodeMatch ? `C${colorCodeMatch[1].toUpperCase()}` : "";

  // Base reference strips trailing -C1 / C2 so variants can be grouped into one model
  const baseReference = referenceCode
    .replace(/[-_/\s]?C\d{1,3}[A-Z]?$/i, "")
    .trim() || referenceCode;

  // Try matching a known color name in Portuguese/English
  const guessed = guessColorFromText(cleaned);
  const colorName = guessed?.name || (colorCode ? `Cor ${colorCode}` : "Preto");
  const colorHex = guessed?.hex || DEFAULT_COLOR_PALETTE[0].hex;

  return {
    referenceCode,
    baseReference,
    colorCode,
    colorName,
    colorHex,
  };
}

async function pdfImageObjToBlob(imgObj: any): Promise<Blob | null> {
  if (!imgObj || !imgObj.width || !imgObj.height) return null;

  const canvas = document.createElement("canvas");
  canvas.width = imgObj.width;
  canvas.height = imgObj.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (imgObj.bitmap) {
    ctx.drawImage(imgObj.bitmap, 0, 0);
  } else if (imgObj.data) {
    const { width, height, data } = imgObj;
    const expectedRgba = width * height * 4;
    const expectedRgb = width * height * 3;
    const imageData = ctx.createImageData(width, height);

    if (data.length === expectedRgba) {
      imageData.data.set(data);
    } else if (data.length === expectedRgb) {
      for (let s = 0, d = 0; s < data.length; s += 3, d += 4) {
        imageData.data[d] = data[s];
        imageData.data[d + 1] = data[s + 1];
        imageData.data[d + 2] = data[s + 2];
        imageData.data[d + 3] = 255;
      }
    } else {
      // Grayscale or unsupported channel count
      const expectedGray = width * height;
      if (data.length === expectedGray) {
        for (let s = 0, d = 0; s < data.length; s += 1, d += 4) {
          imageData.data[d] = data[s];
          imageData.data[d + 1] = data[s];
          imageData.data[d + 2] = data[s];
          imageData.data[d + 3] = 255;
        }
      } else {
        return null;
      }
    }
    ctx.putImageData(imageData, 0, 0);
  } else {
    return null;
  }

  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
}

function getNearbyText(
  bbox: { x: number; y: number; width: number; height: number },
  textBoxes: TextBox[],
  pageWidth: number,
  pageHeight: number
): string {
  const cx = bbox.x + bbox.width / 2;
  const cy = bbox.y + bbox.height / 2;
  const marginX = Math.max(bbox.width * 0.35, pageWidth * 0.06);
  const marginY = Math.max(bbox.height * 0.65, pageHeight * 0.12);

  // Text in catalogs is usually just below, just above, or overlapping the product card
  const candidates = textBoxes
    .filter((tb) => {
      const tcx = tb.x + tb.width / 2;
      const tcy = tb.y + tb.height / 2;
      return (
        tcx >= bbox.x - marginX &&
        tcx <= bbox.x + bbox.width + marginX &&
        tcy >= bbox.y - marginY &&
        tcy <= bbox.y + bbox.height + marginY * 0.6
      );
    })
    .map((tb) => {
      const tcx = tb.x + tb.width / 2;
      const tcy = tb.y + tb.height / 2;
      const dist = Math.hypot(tcx - cx, tcy - cy);
      return { tb, dist };
    })
    .sort((a, b) => a.dist - b.dist);

  return candidates
    .slice(0, 8)
    .map((c) => c.tb.text)
    .join(" ");
}

/**
 * Slices a rendered PDF page canvas into a fixed grid (e.g., 2x3 or 3x3) for flattened PDFs.
 */
async function slicePageByGrid(
  page: any,
  pageNumber: number,
  cols: number,
  rows: number,
  textBoxes: TextBox[]
): Promise<ExtractedCatalogItem[]> {
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = 2.0;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, canvas, viewport }).promise;

  const items: ExtractedCatalogItem[] = [];
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;
  const pdfCellW = baseViewport.width / cols;
  const pdfCellH = baseViewport.height / rows;

  let cellIndex = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sx = Math.floor(c * cellW);
      const sy = Math.floor(r * cellH);
      const sw = Math.floor(cellW);
      const sh = Math.floor(cellH);

      // Skip nearly blank cells
      const pixelData = ctx.getImageData(sx, sy, sw, sh).data;
      let nonWhitePixels = 0;
      const step = 16; // sample every 16th pixel for speed
      let sampled = 0;
      for (let p = 0; p < pixelData.length; p += 4 * step) {
        sampled++;
        if (pixelData[p] < 240 || pixelData[p + 1] < 240 || pixelData[p + 2] < 240) {
          nonWhitePixels++;
        }
      }
      if (sampled > 0 && nonWhitePixels / sampled < 0.025) {
        continue;
      }

      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const cropCtx = cropCanvas.getContext("2d");
      if (!cropCtx) continue;
      cropCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);

      const blob = await new Promise<Blob | null>((resolve) =>
        cropCanvas.toBlob(resolve, "image/webp", 0.9)
      );
      if (!blob) continue;

      // Convert top-down row/col back to PDF bottom-up bbox for text matching
      const pdfBBox = {
        x: c * pdfCellW,
        y: baseViewport.height - (r + 1) * pdfCellH,
        width: pdfCellW,
        height: pdfCellH,
      };
      const nearby = getNearbyText(
        pdfBBox,
        textBoxes,
        baseViewport.width,
        baseViewport.height
      );
      const parsed = parseReferenceAndColor(nearby, `P${pageNumber}-${cellIndex}`);

      items.push({
        id: `pdf-p${pageNumber}-g${cellIndex}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        previewUrl: URL.createObjectURL(blob),
        blob,
        referenceCode: parsed.referenceCode,
        baseReference: parsed.baseReference,
        colorCode: parsed.colorCode,
        colorName: parsed.colorName,
        colorHex: parsed.colorHex,
        rawTextNearby: nearby,
        selected: true,
        sourceMethod: "grid",
      });
      cellIndex++;
    }
  }

  return items;
}

export interface PdfExtractionOptions {
  mode: "auto" | "grid";
  gridCols?: number;
  gridRows?: number;
  maxPages?: number;
  onProgress?: (currentPage: number, totalPages: number) => void;
}

/**
 * Extracts eyewear photos and matches nearby reference codes & colors from a catalog PDF.
 */
export async function extractCatalogFromPdf(
  file: File,
  options: PdfExtractionOptions = { mode: "auto", gridCols: 2, gridRows: 3 }
): Promise<{ items: ExtractedCatalogItem[]; totalPages: number }> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const totalPages = Math.min(pdf.numPages, options.maxPages || 60);
  const allItems: ExtractedCatalogItem[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    options.onProgress?.(pageNum, totalPages);
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const textBoxes: TextBox[] = (textContent.items as any[])
      .filter((item) => item?.str && item.str.trim().length > 0)
      .map((item) => ({
        text: item.str.trim(),
        x: item.transform?.[4] || 0,
        y: item.transform?.[5] || 0,
        width: item.width || 30,
        height: item.height || 12,
      }));

    if (options.mode === "grid") {
      const gridItems = await slicePageByGrid(
        page,
        pageNum,
        options.gridCols || 2,
        options.gridRows || 3,
        textBoxes
      );
      allItems.push(...gridItems);
      continue;
    }

    // Mode "auto": render page once so pdf.js resolves all XObject images cleanly
    const hiddenCanvas = document.createElement("canvas");
    const smallViewport = page.getViewport({ scale: 0.5 });
    hiddenCanvas.width = Math.max(1, Math.floor(smallViewport.width));
    hiddenCanvas.height = Math.max(1, Math.floor(smallViewport.height));
    const hiddenCtx = hiddenCanvas.getContext("2d");
    if (hiddenCtx) {
      await page.render({
        canvasContext: hiddenCtx,
        canvas: hiddenCanvas,
        viewport: smallViewport,
      }).promise;
    }

    const opList = await page.getOperatorList();
    const ctmStack: number[][] = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const placements: ImagePlacement[] = [];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];

      if (fn === pdfjsLib.OPS.save) {
        ctmStack.push([...ctm]);
      } else if (fn === pdfjsLib.OPS.restore) {
        ctm = ctmStack.pop() || [1, 0, 0, 1, 0, 0];
      } else if (fn === pdfjsLib.OPS.transform && Array.isArray(args)) {
        ctm = multiplyTransform(ctm, args);
      } else if (
        fn === pdfjsLib.OPS.paintImageXObject ||
        fn === pdfjsLib.OPS.paintImageXObjectRepeat
      ) {
        const objName = args?.[0];
        if (typeof objName === "string") {
          const bbox = getImageBBoxFromCTM(ctm);
          placements.push({ objName, ...bbox });
        }
      }
    }

    // Filter out tiny decorative icons and full-page background posters
    const pageArea = viewport.width * viewport.height;
    const validPlacements = placements.filter((p) => {
      const area = p.width * p.height;
      const ratio = area / pageArea;
      return p.width >= 55 && p.height >= 40 && ratio > 0.015 && ratio < 0.78;
    });

    const pageExtracted: ExtractedCatalogItem[] = [];
    const seenKeys = new Set<string>();

    for (let idx = 0; idx < validPlacements.length; idx++) {
      const placement = validPlacements[idx];
      const posKey = `${placement.objName}:${Math.round(placement.x)}:${Math.round(placement.y)}`;
      if (seenKeys.has(posKey)) continue;
      seenKeys.add(posKey);

      let imgObj: any = null;
      try {
        imgObj = page.objs.get(placement.objName);
      } catch {
        try {
          imgObj = page.commonObjs.get(placement.objName);
        } catch {
          imgObj = null;
        }
      }

      if (!imgObj || imgObj.width < 80 || imgObj.height < 60) continue;

      const blob = await pdfImageObjToBlob(imgObj);
      if (!blob) continue;

      const nearby = getNearbyText(
        placement,
        textBoxes,
        viewport.width,
        viewport.height
      );
      const parsed = parseReferenceAndColor(
        nearby,
        `P${pageNum}-${pageExtracted.length + 1}`
      );

      pageExtracted.push({
        id: `pdf-p${pageNum}-e${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber: pageNum,
        previewUrl: URL.createObjectURL(blob),
        blob,
        referenceCode: parsed.referenceCode,
        baseReference: parsed.baseReference,
        colorCode: parsed.colorCode,
        colorName: parsed.colorName,
        colorHex: parsed.colorHex,
        rawTextNearby: nearby,
        selected: true,
        sourceMethod: "embedded",
      });
    }

    // If page had flattened layout (0 embedded product images), automatically fall back to grid slicing
    if (pageExtracted.length === 0) {
      const gridItems = await slicePageByGrid(
        page,
        pageNum,
        options.gridCols || 2,
        options.gridRows || 3,
        textBoxes
      );
      allItems.push(...gridItems);
    } else {
      allItems.push(...pageExtracted);
    }
  }

  return { items: allItems, totalPages };
}
