export function getAiChatHttpStatus(err) {
  return err?.response?.status;
}

/** Recoverable proxy / upstream concierge failures (no canned offline reply). */
export function isAiProxyUnavailableStatus(status) {
  return status == null || status === 502 || status === 503;
}

/** Network / proxy failures that must show an honest retry UI (not canned AI text). */
export function isConciergeConnectionFailure(err) {
  if (err?.name === 'AbortError') {
    return false;
  }
  const status = getAiChatHttpStatus(err);
  if (isAiProxyUnavailableStatus(status)) {
    return true;
  }
  const message = String(err?.message || '');
  if (err?.name === 'TypeError' && /failed to fetch|network error|load failed/i.test(message)) {
    return true;
  }
  if (
    message === 'AI stream network error' ||
    message === 'AI stream unreachable' ||
    message === 'AI chat network error'
  ) {
    return true;
  }
  if (err?.name === 'ConciergeStreamUnreachable') {
    return true;
  }
  return false;
}

export function guestConciergeErrorMessage(language, status) {
  const km = language === 'km';

  if (status === 422) {
    return km
      ? 'សូមទោស — សាររបស់អ្នកមិនអាចដំណើរការបានទេ។ សូមបង្កាត់សារខ្លីជាងមុន រួចព្យាយាមម្តងទៀត។'
      : 'Please accept our apologies—your message could not be processed. Try a shorter question and send again.';
  }

  if (status === 429) {
    return km
      ? 'សូមទោស — សំណើច្រើនពេកក្នុងរយៈពេលខ្លី។ សូមរង់ចាំបន្តិច រួចសាកសួរម្តងទៀត។'
      : 'Please wait a moment—Reaksa received many requests. Kindly try again shortly.';
  }

  if (status === 500) {
    return km
      ? 'សូមទោស — មានបញ្ហាបច្ចេកទេសបណ្តោះអាសន្ន។ សូមព្យាយាមម្តងទៀត ឬទាក់ទងផ្នែកទទួលភ្ញៀវ។'
      : 'We are experiencing a temporary technical issue. Please try again or contact our front desk.';
  }

  if (status === 401 || status === 403) {
    return km
      ? 'សូមទោស — មិនអាចបន្តសំណើនេះបានទេ។ សូមចូលគណនី ឬទាក់ទងផ្នែកទទួលភ្ញៀវ។'
      : 'This request could not be completed. Sign in if needed, or contact our front desk for assistance.';
  }

  return km
    ? 'សូមទោស រក្សាមិនអាចតភ្ជាប់បានបណ្តោះអាសន្ន។ សូមព្យាយាមម្តងទៀត ឬទាក់ទងផ្នែកទទួលភ្ញៀវរបស់យើង។'
    : 'Please accept my apologies—Reaksa could not reach our concierge network. Kindly try again or contact our front desk.';
}
