import { supabase } from "@/lib/supabase";

export interface CloudinaryConfig {
  cloudName?: string;
  uploadPreset?: string;
}

export interface UploadResult {
  url: string;
  provider: "cloudinary" | "supabase";
}

export function getEffectiveCloudinaryConfig(override?: CloudinaryConfig): {
  cloudName: string;
  uploadPreset: string;
  isConfigured: boolean;
} {
  const cloudName = (
    override?.cloudName ||
    import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ||
    ""
  ).trim();
  const uploadPreset = (
    override?.uploadPreset ||
    import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET ||
    ""
  ).trim();

  return {
    cloudName,
    uploadPreset,
    isConfigured: Boolean(cloudName && uploadPreset),
  };
}

export function isCloudinaryUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes("res.cloudinary.com");
}

export function isSupabaseStorageUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes("supabase.co/storage");
}

/**
 * Injects Cloudinary automatic format/quality/resize transformations for fast catalog rendering.
 */
export function getOptimizedImageUrl(url?: string | null, width = 900): string {
  if (!url) return "/placeholder.svg";
  if (!isCloudinaryUrl(url)) return url;
  if (url.includes("/upload/f_auto")) return url;
  return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width},c_limit/`);
}

/**
 * Compresses and resizes an image client-side so uploads are fast and light on storage.
 */
export async function optimizeImageBlob(
  fileOrBlob: File | Blob,
  maxDimension = 1400,
  quality = 0.88
): Promise<Blob> {
  if (typeof window === "undefined") return fileOrBlob;

  try {
    const objectUrl = URL.createObjectURL(fileOrBlob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    let { width, height } = img;
    if (width <= maxDimension && height <= maxDimension && fileOrBlob.size < 450_000) {
      return fileOrBlob;
    }

    if (width > height && width > maxDimension) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else if (height >= width && height > maxDimension) {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fileOrBlob;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality)
    );
    return blob || fileOrBlob;
  } catch {
    return fileOrBlob;
  }
}

function sanitizeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/(^-|-$)/g, "") || "frame"
  );
}

/**
 * Uploads an image to Cloudinary (preferred, never pauses) or falls back to Supabase Storage.
 */
export async function uploadCatalogImage(
  fileOrBlob: File | Blob,
  options: {
    folder?: string;
    fileBaseName?: string;
    cloudinary?: CloudinaryConfig;
  } = {}
): Promise<UploadResult> {
  const optimized = await optimizeImageBlob(fileOrBlob);
  const folder = sanitizeSlug(options.folder || "catalogo");
  const baseName = sanitizeSlug(options.fileBaseName || "modelo");
  const { cloudName, uploadPreset, isConfigured } = getEffectiveCloudinaryConfig(
    options.cloudinary
  );

  if (isConfigured) {
    const formData = new FormData();
    formData.append("file", optimized, `${baseName}.webp`);
    formData.append("upload_preset", uploadPreset);
    formData.append("folder", `bohnke-vision/${folder}`);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: "POST",
        body: formData,
      }
    );

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(
        errData?.error?.message ||
          `Falha ao enviar imagem para o Cloudinary (HTTP ${response.status})`
      );
    }

    const data = await response.json();
    return {
      url: data.secure_url,
      provider: "cloudinary",
    };
  }

  // Fallback to Supabase Storage if Cloudinary is not configured yet
  const ext = optimized.type === "image/webp" ? "webp" : "jpg";
  const storagePath = `${folder}/${baseName}-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("frame-images")
    .upload(storagePath, optimized, {
      contentType: optimized.type || "image/webp",
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const {
    data: { publicUrl },
  } = supabase.storage.from("frame-images").getPublicUrl(storagePath);

  return {
    url: publicUrl,
    provider: "supabase",
  };
}

/**
 * Migrates an existing external/Supabase image URL directly into Cloudinary.
 * Cloudinary supports remote URL ingestion natively via its unsigned upload endpoint.
 */
export async function migrateImageUrlToCloudinary(
  sourceUrl: string,
  options: {
    folder?: string;
    cloudinary?: CloudinaryConfig;
  }
): Promise<string> {
  const { cloudName, uploadPreset, isConfigured } = getEffectiveCloudinaryConfig(
    options.cloudinary
  );

  if (!isConfigured) {
    throw new Error("Configure o Cloud Name e Upload Preset do Cloudinary primeiro.");
  }

  const folder = sanitizeSlug(options.folder || "migrados");
  const formData = new FormData();
  formData.append("file", sourceUrl);
  formData.append("upload_preset", uploadPreset);
  formData.append("folder", `bohnke-vision/${folder}`);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: "POST",
      body: formData,
    }
  );

  if (!response.ok) {
    // If Cloudinary remote fetch is blocked, fallback to browser fetch -> blob upload
    const imgRes = await fetch(sourceUrl);
    if (!imgRes.ok) {
      throw new Error("Não foi possível baixar a imagem original do Supabase.");
    }
    const blob = await imgRes.blob();
    const uploaded = await uploadCatalogImage(blob, {
      folder,
      cloudinary: options.cloudinary,
    });
    return uploaded.url;
  }

  const data = await response.json();
  return data.secure_url;
}
