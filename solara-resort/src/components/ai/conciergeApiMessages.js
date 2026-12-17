const NETWORK_APOLOGY_EN =
  'Please accept my apologies—Reaksa could not reach our concierge network. Kindly try again or contact our front desk.';
const NETWORK_APOLOGY_KM =
  'សូមទោស រក្សាមិនអាចតភ្ជាប់បានបណ្តោះអាសន្ន។ សូមព្យាយាមម្តងទៀត ឬទាក់ទងផ្នែកទទួលភ្ញៀវរបស់យើង។';

export function isSystemConciergeUiMessage(message) {
  if (!message || message.sender !== 'ai') {
    return false;
  }
  if (message.system === true) {
    return true;
  }
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  if (text === '' || text === NETWORK_APOLOGY_EN || text === NETWORK_APOLOGY_KM) {
    return text !== '';
  }
  return false;
}

/** Multi-turn Gemini history (excludes welcome and system UI bubbles). */
export function buildApiMessages(priorMessages, userText) {
  const contents = priorMessages
    .filter((msg) => msg.id !== 1)
    .filter((msg) => !isSystemConciergeUiMessage(msg))
    .filter((msg) => typeof msg.text === 'string' && msg.text.trim() !== '')
    .map((msg) => ({
      role: msg.sender === 'user' ? 'user' : 'model',
      text: msg.text.trim(),
    }));
  contents.push({ role: 'user', text: userText });
  return contents;
}

export { NETWORK_APOLOGY_EN, NETWORK_APOLOGY_KM };
