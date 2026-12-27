export function realProfilePhotoUrl(value: string | null | undefined) {
  const url = String(value || '').trim();
  if (!url) return null;
  const lower = url.toLowerCase();
  if (lower.includes('ui-avatars.com')) return null;
  if (lower.includes('/avatars/')) return url;
  return null;
}
