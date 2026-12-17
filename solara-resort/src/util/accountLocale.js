export function dateLocaleForLanguage(language) {
  return language === 'km' ? 'km-KH' : 'en-US';
}

export function formatMemberSinceDate(dateString, language = 'en') {
  if (!dateString) return null;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(dateLocaleForLanguage(language), {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatOrderDate(iso, language) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(dateLocaleForLanguage(language), {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}