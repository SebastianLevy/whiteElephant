/**
 * Clipboard, Web Share and file download helpers. All feature-detect and never throw.
 * Clipboard and share need a secure context (localhost or https).
 */

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '-9999px';
  area.style.opacity = '0';
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(area);
  try {
    area.select();
    // Deprecated but still the only fallback over insecure origins.
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    previous?.focus({ preventScroll: true });
  }
}

/** Copies text to the clipboard. Resolves true on success, false otherwise. */
export async function copyText(text: string): Promise<boolean> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // Permission denied or insecure context: fall through to the legacy path.
    }
  }
  return legacyCopy(text);
}

function isAbort(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';
}

/**
 * navigator.share when available, else copy.
 * - 'shared': the share sheet completed.
 * - 'copied': no share API (or it failed), and the text was copied instead.
 * - 'failed': the user dismissed the share sheet (AbortError), or nothing worked.
 *   Dismissal is not an error, so keep any 'failed' feedback gentle.
 */
export async function shareOrCopy(data: { title?: string; text: string }): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const payload: ShareData = data.title ? { title: data.title, text: data.text } : { text: data.text };
    try {
      await navigator.share(payload);
      return 'shared';
    } catch (err) {
      if (isAbort(err)) return 'failed';
    }
  }
  return (await copyText(data.text)) ? 'copied' : 'failed';
}

/** Triggers a download of `json` as `filename` (no network; Blob URL, or a data URL when unsupported). */
export function downloadJson(filename: string, json: string): void {
  if (typeof document === 'undefined' || !document.body) return;
  const canBlob = typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  const href = canBlob
    ? URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    : `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    if (canBlob) setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
}
