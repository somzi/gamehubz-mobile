import i18n from '../i18n';
/**
 * The only widths the app ever asks Cloudinary for.
 *
 * Every distinct width is its own derived image: generated once (billed as a transformation),
 * stored, and cached separately on the CDN and on the phone. Callers used to pass whatever their
 * box measured ×2 — 48, 56, 64, 76, 80, 84, 100, 112, 136, 144, 160… — so one avatar was generated
 * and downloaded again for nearly every screen it appeared on. Snapping to a short ladder means a
 * picture is fetched once per step and then reused everywhere that step fits.
 *
 * Always snapped UP, so nothing is ever drawn from a smaller image than it asked for. 80 / 160 /
 * 400 are the sizes the list avatar, the large avatar and the evidence thumbnail already used, so
 * those keep the exact URLs (and cached files) they had. 800 is the stored original's cap.
 */
const CLOUDINARY_WIDTHS = [80, 160, 400, 800] as const;

export const snapCloudinaryWidth = (width: number): number => {
    for (const step of CLOUDINARY_WIDTHS) {
        if (width <= step) return step;
    }
    // Wider than the ladder, or not a usable number: the largest step is the safe answer.
    return CLOUDINARY_WIDTHS[CLOUDINARY_WIDTHS.length - 1];
};

/**
 * Optimizes a Cloudinary URL by injecting transformation parameters.
 * If the URL is not a Cloudinary image, it returns the original URL.
 *
 * @param url The original image URL
 * @param width Width the image is drawn at, in pixels (default: 400). Snapped up to the next
 *              step of the ladder above — pass what you need, not a step.
 * @returns Optimized URL string
 */
export const getOptimizedCloudinaryUrl = (url: string | undefined, width: number = 400): string => {
    if (!url) return '';

    // Check if it's a Cloudinary URL
    if (url.includes('cloudinary.com') && url.includes('/image/upload/')) {
        // Transformation string: width, limit fit, auto quality, auto format.
        // Kept byte-identical to the server's CloudinaryUrl.Resized, so a size both ask for is
        // one derived image rather than two.
        const transformation = `w_${snapCloudinaryWidth(width)},c_limit,q_auto,f_auto`;

        // Inject transformation after '/upload/'
        return url.replace('/image/upload/', `/image/upload/${transformation}/`);
    }

    return url;
};
export const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB in bytes

/**
 * Checks if the file size of an ImagePickerAsset is within the allowed limit.
 * 
 * @param asset The ImagePickerAsset to check
 * @param maxSize The maximum allowed size in bytes (default: MAX_FILE_SIZE)
 * @returns boolean True if size is valid or unknown, false otherwise
 */
export const isFileSizeValid = (asset: { fileSize?: number | null }, maxSize: number = MAX_FILE_SIZE): boolean => {
    if (asset.fileSize === undefined || asset.fileSize === null) {
        // If fileSize is not available, we assume it's valid to avoid blocking users
        // though usually on mobile it should be available.
        return true;
    }
    return asset.fileSize <= maxSize;
};

/**
 * Formats a byte size into a human-readable string (e.g., "1.2 MB").
 */
export const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return i18n.t('common:zeroBytes');
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};
