#!/usr/bin/env python3
"""
Böhnke Vision — Automated PDF Catalog Importer
----------------------------------------------
Extracts eyewear photos, reference codes, and color variants from a supplier PDF,
uploads images to Cloudinary (or Supabase Storage fallback), and upserts records
into Supabase `frames`.

Usage examples:
  # Preview extraction without uploading (writes cropped WebP images + manifest.json):
  python3 scripts/import_pdf_catalog.py catalogo.pdf --category Bohnke --subcategory Acetato --dry-run

  # Extract and upload directly to Cloudinary + Supabase:
  python3 scripts/import_pdf_catalog.py catalogo.pdf \
      --category Bohnke --subcategory Solar --gender Feminino --group-colors

  # For flattened PDFs (e.g. Canva) where images are baked into the page:
  python3 scripts/import_pdf_catalog.py catalogo.pdf --mode grid --cols 2 --rows 3 --dry-run
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import re
import sys
from collections import defaultdict
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import List, Optional, Tuple

import fitz  # PyMuPDF
from PIL import Image
import requests


COLOR_PRESETS = [
    ("Preto", "#141414", ["preto", "preta", "black", "blk", "nero"]),
    ("Tartaruga", "#6E4528", ["tartaruga", "havana", "tortoise", "demi", "mesclado"]),
    ("Marrom", "#4A3222", ["marrom", "brown", "cafe", "café", "chocolate"]),
    ("Dourado", "#C5A25D", ["dourado", "dourada", "gold", "ouro"]),
    ("Prata", "#BFC3C7", ["prata", "silver", "grafite", "chumbo"]),
    ("Rosé Gold", "#D4A29C", ["rose", "rosé", "rosa", "rose gold"]),
    ("Cristal", "#EAECEF", ["cristal", "transparente", "clear", "crystal"]),
    ("Cinza Fumê", "#6B7280", ["cinza", "fume", "fumê", "gray", "grey"]),
    ("Azul Marinho", "#1E324B", ["azul", "marinho", "navy", "blue"]),
    ("Verde Musgo", "#354F3E", ["verde", "musgo", "green", "oliva"]),
    ("Bordô", "#5C1D24", ["bordo", "bordô", "vinho", "burgundy", "marsala"]),
    ("Off-White", "#F5F3EE", ["branco", "off-white", "creme", "marfim", "white"]),
    ("Bege Nude", "#D8C3A5", ["bege", "nude", "areia", "caramelo", "champagne"]),
]


@dataclass
class ExtractedPiece:
    page: int
    reference_code: str
    base_reference: str
    color_name: str
    color_hex: str
    color_code: str
    nearby_text: str
    image_path: str


def load_dotenv_file(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


def guess_color(text: str) -> Tuple[str, str]:
    lower = text.lower()
    for name, hex_code, aliases in COLOR_PRESETS:
        for alias in aliases:
            if re.search(rf"\b{re.escape(alias)}\b", lower):
                return name, hex_code
    return "Preto", "#141414"


def parse_ref_and_color(raw_text: str, fallback: str) -> Tuple[str, str, str, str, str]:
    cleaned = re.sub(r"R\$\s*[\d.,]+", "", raw_text, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    match = re.search(
        r"(?:REF\.?|MOD\.?|C[ÓO]D\.?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9\-_/.]{2,20})",
        cleaned,
        flags=re.IGNORECASE,
    )
    if not match:
        match = re.search(
            r"\b([A-Z]{1,4}[\s-]?\d{2,6}[A-Z0-9-]{0,5}|\d{3,6}[A-Z]{0,3})\b",
            cleaned,
            flags=re.IGNORECASE,
        )

    ref = (match.group(1) if match else fallback).upper()
    ref = re.sub(r"\s+", "-", ref)
    ref = re.sub(r"[^A-Z0-9\-/.]", "", ref)
    if len(ref) < 2:
        ref = fallback

    color_code_match = re.search(r"\b(?:COR|COL|C)\s*[-#:]?\s*(\d{1,3}[A-Z]?)\b", cleaned, flags=re.IGNORECASE)
    color_code = f"C{color_code_match.group(1).upper()}" if color_code_match else ""

    base_ref = re.sub(r"[-_/\s]?C\d{1,3}[A-Z]?$", "", ref, flags=re.IGNORECASE).strip() or ref
    color_name, color_hex = guess_color(cleaned)
    if color_name == "Preto" and color_code and "preto" not in cleaned.lower():
        color_name = f"Cor {color_code}"

    return ref, base_ref, color_name, color_hex, color_code


def find_nearby_text(page: fitz.Page, rect: fitz.Rect) -> str:
    words = page.get_text("words")  # (x0, y0, x1, y1, word, block, line, word_no)
    cx = (rect.x0 + rect.x1) / 2
    cy = (rect.y0 + rect.y1) / 2
    margin_x = max(rect.width * 0.3, page.rect.width * 0.05)
    margin_y = max(rect.height * 0.6, page.rect.height * 0.12)

    nearby = []
    for w in words:
        wx = (w[0] + w[2]) / 2
        wy = (w[1] + w[3]) / 2
        if (
            rect.x0 - margin_x <= wx <= rect.x1 + margin_x
            and rect.y0 - margin_y * 0.5 <= wy <= rect.y1 + margin_y
        ):
            dist = math.hypot(wx - cx, wy - cy)
            nearby.append((dist, w[4]))

    nearby.sort(key=lambda item: item[0])
    return " ".join(w for _, w in nearby[:12])


def optimize_and_save_webp(img: Image.Image, out_path: Path, max_dim: int = 1400) -> Path:
    rgb = img.convert("RGB")
    if max(rgb.size) > max_dim:
        rgb.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    rgb.save(out_path, format="WEBP", quality=88)
    return out_path


def extract_pdf(
    pdf_path: Path,
    out_dir: Path,
    mode: str = "auto",
    cols: int = 2,
    rows: int = 3,
) -> List[ExtractedPiece]:
    out_dir.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(str(pdf_path))
    pieces: List[ExtractedPiece] = []

    for page_idx, page in enumerate(doc, start=1):
        page_area = page.rect.width * page.rect.height
        page_pieces: List[ExtractedPiece] = []

        if mode == "auto":
            img_list = page.get_images(full=True)
            seen_xrefs = set()
            for img_i, img_info in enumerate(img_list, start=1):
                xref = img_info[0]
                if xref in seen_xrefs:
                    continue
                seen_xrefs.add(xref)

                rects = page.get_image_rects(xref)
                if not rects:
                    continue
                rect = rects[0]
                ratio = (rect.width * rect.height) / page_area if page_area else 0
                if rect.width < 55 or rect.height < 40 or ratio < 0.015 or ratio > 0.78:
                    continue

                base_img = doc.extract_image(xref)
                pil_img = Image.open(io.BytesIO(base_img["image"]))
                if pil_img.width < 80 or pil_img.height < 60:
                    continue

                nearby = find_nearby_text(page, rect)
                ref, base_ref, color_name, color_hex, color_code = parse_ref_and_color(
                    nearby, f"P{page_idx}-{img_i}"
                )

                safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", f"p{page_idx}_{img_i}_{ref}")
                saved = optimize_and_save_webp(pil_img, out_dir / f"{safe_name}.webp")
                page_pieces.append(
                    ExtractedPiece(
                        page=page_idx,
                        reference_code=ref,
                        base_reference=base_ref,
                        color_name=color_name,
                        color_hex=color_hex,
                        color_code=color_code,
                        nearby_text=nearby,
                        image_path=str(saved),
                    )
                )

        # Fallback to grid slicing if mode == grid or no embedded photos found
        if mode == "grid" or not page_pieces:
            pix = page.get_pixmap(dpi=180)
            full_img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
            cell_w = full_img.width / cols
            cell_h = full_img.height / rows
            pdf_cell_w = page.rect.width / cols
            pdf_cell_h = page.rect.height / rows

            cell_idx = 1
            for r in range(rows):
                for c in range(cols):
                    crop = full_img.crop(
                        (int(c * cell_w), int(r * cell_h), int((c + 1) * cell_w), int((r + 1) * cell_h))
                    )
                    # Skip mostly blank cells
                    small = crop.resize((32, 32))
                    non_white = sum(
                        1 for px in small.getdata() if px[0] < 240 or px[1] < 240 or px[2] < 240
                    )
                    if non_white / (32 * 32) < 0.03:
                        continue

                    rect = fitz.Rect(
                        c * pdf_cell_w,
                        r * pdf_cell_h,
                        (c + 1) * pdf_cell_w,
                        (r + 1) * pdf_cell_h,
                    )
                    nearby = find_nearby_text(page, rect)
                    ref, base_ref, color_name, color_hex, color_code = parse_ref_and_color(
                        nearby, f"P{page_idx}-{cell_idx}"
                    )
                    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", f"p{page_idx}_g{cell_idx}_{ref}")
                    saved = optimize_and_save_webp(crop, out_dir / f"{safe_name}.webp")
                    page_pieces.append(
                        ExtractedPiece(
                            page=page_idx,
                            reference_code=ref,
                            base_reference=base_ref,
                            color_name=color_name,
                            color_hex=color_hex,
                            color_code=color_code,
                            nearby_text=nearby,
                            image_path=str(saved),
                        )
                    )
                    cell_idx += 1

        pieces.extend(page_pieces)

    doc.close()
    return pieces


def upload_to_cloudinary(image_path: Path, cloud_name: str, upload_preset: str, folder: str) -> str:
    url = f"https://api.cloudinary.com/v1_1/{cloud_name}/image/upload"
    with image_path.open("rb") as fh:
        res = requests.post(
            url,
            files={"file": (image_path.name, fh, "image/webp")},
            data={"upload_preset": upload_preset, "folder": f"bohnke-vision/{folder.lower()}"},
            timeout=60,
        )
    res.raise_for_status()
    return res.json()["secure_url"]


def upsert_frame_supabase(
    supabase_url: str,
    supabase_key: str,
    payload: dict,
    bearer_token: Optional[str] = None,
) -> None:
    endpoint = f"{supabase_url.rstrip('/')}/rest/v1/frames?on_conflict=reference_code"
    headers = {
        "apikey": supabase_key,
        "Authorization": f"Bearer {bearer_token or supabase_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    res = requests.post(endpoint, headers=headers, json=payload, timeout=30)
    res.raise_for_status()


def main() -> int:
    parser = argparse.ArgumentParser(description="Importa catálogos em PDF para o Böhnke Vision.")
    parser.add_argument("pdf", type=Path, help="Caminho para o arquivo PDF do catálogo")
    parser.add_argument("--category", default="Bohnke", help="Coleção (Bohnke, Swiss, Davisory)")
    parser.add_argument("--subcategory", default="Acetato", help="Subcategoria/Linha")
    parser.add_argument("--gender", default="Unissex", choices=["Feminino", "Masculino", "Unissex"])
    parser.add_argument("--quantity", type=int, default=1, help="Estoque inicial")
    parser.add_argument("--mode", choices=["auto", "grid"], default="auto")
    parser.add_argument("--cols", type=int, default=2, help="Colunas no modo grid")
    parser.add_argument("--rows", type=int, default=3, help="Linhas no modo grid")
    parser.add_argument("--group-colors", action="store_true", help="Agrupa fotos da mesma referência base em cores")
    parser.add_argument("--out-dir", type=Path, default=Path("./extracted_catalog"))
    parser.add_argument("--dry-run", action="store_true", help="Apenas extrai imagens e salva manifest.json")
    args = parser.parse_args()

    load_dotenv_file(Path(".env"))

    if not args.pdf.exists():
        print(f"Erro: arquivo não encontrado: {args.pdf}", file=sys.stderr)
        return 1

    print(f"Extraindo '{args.pdf.name}' (modo={args.mode})...")
    pieces = extract_pdf(args.pdf, args.out_dir, mode=args.mode, cols=args.cols, rows=args.rows)
    manifest_path = args.out_dir / "manifest.json"
    manifest_path.write_text(
        json.dumps([asdict(p) for p in pieces], indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Extraídas {len(pieces)} fotos -> {manifest_path}")

    if args.dry_run:
        print("Modo --dry-run finalizado. Revise manifest.json e as fotos extraídas.")
        return 0

    cloud_name = os.getenv("VITE_CLOUDINARY_CLOUD_NAME", "").strip()
    upload_preset = os.getenv("VITE_CLOUDINARY_UPLOAD_PRESET", "").strip()
    supabase_url = os.getenv("VITE_SUPABASE_URL", "").strip()
    supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("VITE_SUPABASE_PUBLISHABLE_KEY", "").strip()

    if not (cloud_name and upload_preset):
        print("Erro: defina VITE_CLOUDINARY_CLOUD_NAME e VITE_CLOUDINARY_UPLOAD_PRESET no .env", file=sys.stderr)
        return 1
    if not (supabase_url and supabase_key):
        print("Erro: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no .env", file=sys.stderr)
        return 1

    grouped = defaultdict(list)
    for piece in pieces:
        key = piece.base_reference if args.group_colors else piece.reference_code
        grouped[key].append(piece)

    print(f"Enviando {len(grouped)} modelos para Cloudinary + Supabase...")
    for ref, variants in grouped.items():
        colors = []
        primary_url = ""
        for idx, v in enumerate(variants, start=1):
            img_url = upload_to_cloudinary(Path(v.image_path), cloud_name, upload_preset, args.category)
            if idx == 1:
                primary_url = img_url
            colors.append(
                {
                    "id": f"cor-{idx}",
                    "name": v.color_name,
                    "hex": v.color_hex,
                    "code": v.color_code or f"C{idx}",
                    "image_url": img_url,
                    "in_stock": True,
                }
            )

        upsert_frame_supabase(
            supabase_url,
            supabase_key,
            {
                "reference_code": ref,
                "image_url": primary_url,
                "category": args.category,
                "subcategory": args.subcategory,
                "gender": args.gender,
                "quantity": args.quantity,
                "colors": colors,
            },
        )
        print(f"  [OK] {ref} ({len(colors)} cor(es))")

    print("Importação concluída!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
