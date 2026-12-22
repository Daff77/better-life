import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { getCurrentLanguage } from "@/lib/i18n";

const msg = (id: string, en: string) => (getCurrentLanguage() === "en" ? en : id);

export interface PickedImageResult {
  uri?: string;
  canceled?: boolean;
  error?: string;
}

const MAX_WEB_DIMENSION = 900;
const JPEG_QUALITY = 0.78;

/**
 * Checks whether an image string came from device gallery / local upload
 * rather than an HTTP/HTTPS URL.
 */
export function isLocalUploadedUri(uri: string): boolean {
  const trimmed = uri.trim();
  return (
    trimmed.startsWith("data:") ||
    trimmed.startsWith("file:") ||
    trimmed.startsWith("content:") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("ph:") ||
    trimmed.startsWith("assets-library:")
  );
}

/**
 * On Web, expo-image-picker returns ephemeral `blob:` URLs that break after refresh.
 * This resizes and converts the picked image into a compact persistent JPEG data URL.
 */
async function convertWebAssetToPersistentDataUrl(
  asset: ImagePicker.ImagePickerAsset,
  maxDimension = MAX_WEB_DIMENSION
): Promise<string> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return asset.uri;
  }

  return new Promise((resolve) => {
    const ImgConstructor = window.Image;
    if (!ImgConstructor) {
      resolve(
        asset.base64
          ? `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`
          : asset.uri
      );
      return;
    }

    const img = new ImgConstructor();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width || maxDimension;
        const srcH = img.naturalHeight || img.height || maxDimension;
        const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");

        if (!ctx) {
          resolve(
            asset.base64
              ? `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`
              : asset.uri
          );
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
        resolve(dataUrl);
      } catch {
        resolve(
          asset.base64
            ? `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`
            : asset.uri
        );
      }
    };

    img.onerror = () => {
      resolve(
        asset.base64
          ? `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`
          : asset.uri
      );
    };

    img.src = asset.uri;
  });
}

async function normalizePickedResult(
  result: ImagePicker.ImagePickerResult,
  options?: { maxDimension?: number; preferDataUrl?: boolean }
): Promise<PickedImageResult> {
  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true };
  }

  const asset = result.assets[0];
  if (!asset?.uri) {
    return { error: msg("Foto tidak dapat dibaca. Coba pilih gambar lain.", "Could not read photo. Please pick another image.") };
  }

  if (Platform.OS === "web") {
    const dataUrl = await convertWebAssetToPersistentDataUrl(
      asset,
      options?.maxDimension ?? MAX_WEB_DIMENSION
    );
    return { uri: dataUrl };
  }

  if (options?.preferDataUrl) {
    const b64 = asset.base64 ?? "";
    if (!b64) {
      return { error: msg("Foto tidak dapat diproses. Pilih gambar JPG, PNG, atau WebP.", "Could not process photo. Choose a JPG, PNG, or WebP image.") };
    }
    const mime = b64.startsWith("/9j/")
      ? "image/jpeg"
      : b64.startsWith("iVBORw0KGgo")
      ? "image/png"
      : b64.startsWith("UklGR")
      ? "image/webp"
      : null;
    if (!mime) {
      return { error: msg("Pilih foto JPG, PNG, atau WebP.", "Choose a JPG, PNG, or WebP photo.") };
    }
    const dataUrl = `data:${mime};base64,${b64}`;
    if (dataUrl.length > 940_000) {
      return {
        error: msg(
          "Ukuran foto terlalu besar. Pilih foto yang lebih kecil atau potong ulang.",
          "Photo file is too large. Choose a smaller image or crop it."
        ),
      };
    }
    return { uri: dataUrl };
  }

  return { uri: asset.uri };
}

/**
 * Opens the device photo gallery (Android, iOS, and Web file picker).
 */
export async function pickImageFromGallery(): Promise<PickedImageResult> {
  try {
    if (Platform.OS !== "web") {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted && permission.accessPrivileges !== "limited") {
        return {
          error: msg(
            "Izin akses galeri foto ditolak. Aktifkan izin galeri di pengaturan perangkat untuk mengunggah foto resep.",
            "Photo library access was denied. Enable gallery permissions in device settings to upload recipe photos."
          ),
        };
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [16, 10],
      quality: JPEG_QUALITY,
      base64: Platform.OS === "web",
    });

    return await normalizePickedResult(result);
  } catch {
    return {
      error: msg(
        "Gagal membuka galeri foto. Pastikan perangkat memiliki galeri yang aktif.",
        "Failed to open photo gallery. Make sure a photo app is available."
      ),
    };
  }
}

/**
 * Opens the device camera to photograph a recipe dish.
 */
export async function takePhotoWithCamera(): Promise<PickedImageResult> {
  try {
    if (Platform.OS !== "web") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return {
          error: msg(
            "Izin akses kamera ditolak. Aktifkan izin kamera di pengaturan perangkat untuk memotret resep.",
            "Camera access was denied. Enable camera permission in device settings to photograph recipes."
          ),
        };
      }
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [16, 10],
      quality: JPEG_QUALITY,
      base64: Platform.OS === "web",
    });

    return await normalizePickedResult(result);
  } catch {
    return {
      error: msg("Gagal membuka kamera perangkat.", "Failed to open device camera."),
    };
  }
}

export async function pickAvatarFromGallery(): Promise<PickedImageResult> {
  try {
    if (Platform.OS !== "web") {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted && permission.accessPrivileges !== "limited") {
        return {
          error: msg(
            "Izin akses galeri foto ditolak. Aktifkan izin galeri di pengaturan perangkat untuk memilih foto profil.",
            "Photo library access was denied. Enable gallery permissions in device settings to pick a profile photo."
          ),
        };
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.55,
      base64: true,
    });

    return await normalizePickedResult(result, { maxDimension: 360, preferDataUrl: true });
  } catch {
    return {
      error: msg(
        "Gagal membuka galeri foto. Pastikan perangkat memiliki galeri yang aktif.",
        "Failed to open photo gallery. Make sure a photo app is available."
      ),
    };
  }
}

export async function takeAvatarPhotoWithCamera(): Promise<PickedImageResult> {
  try {
    if (Platform.OS !== "web") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return {
          error: msg(
            "Izin akses kamera ditolak. Aktifkan izin kamera di pengaturan perangkat untuk memotret foto profil.",
            "Camera access was denied. Enable camera permission in device settings to take a profile photo."
          ),
        };
      }
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.55,
      base64: true,
    });

    return await normalizePickedResult(result, { maxDimension: 360, preferDataUrl: true });
  } catch {
    return {
      error: msg("Gagal membuka kamera perangkat.", "Failed to open device camera."),
    };
  }
}

