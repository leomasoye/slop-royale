/**
 * Copies text to the clipboard using the async Clipboard API in secure contexts,
 * falling back to a hidden textarea + execCommand('copy') on HTTP LAN origins.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') return false;

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  let ok = false;
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

/**
 * Extracts a room code from either a raw code ("k7m2") or a full invite URL ("http://.../?room=K7M2").
 */
export function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  const match = /[?&]room=([A-Za-z0-9]+)/i.exec(trimmed);
  if (match && match[1]) {
    return match[1].toUpperCase().slice(0, 6);
  }
  return trimmed.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
}
