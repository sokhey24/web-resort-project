/**
 * Parse Laravel concierge SSE frames: data: {"text":"delta"} or data: {"error":"..."}
 * Server sends incremental text chunks; client accumulates.
 */

export function parseConciergeSseDataLine(dataLine) {
  const data = dataLine.trim();
  if (data === '' || data === '[DONE]') {
    return { type: 'done' };
  }

  try {
    const parsed = JSON.parse(data);
    if (
      parsed &&
      (typeof parsed.error === 'string' || typeof parsed.message === 'string')
    ) {
      return { type: 'error', code: parsed.error || 'concierge_unavailable' };
    }
    const piece = parsed?.text;
    if (typeof piece === 'string' && piece !== '') {
      return { type: 'text', piece };
    }
  } catch {
    return { type: 'ignore' };
  }

  return { type: 'ignore' };
}

/**
 * @param {string} buffer
 * @returns {{ events: Array<ReturnType<typeof parseConciergeSseDataLine>>, rest: string }}
 */
export function extractSseEventsFromBuffer(buffer) {
  const events = [];
  let rest = buffer;
  let boundary = rest.indexOf('\n\n');

  while (boundary !== -1) {
    const rawEvent = rest.slice(0, boundary).trim();
    rest = rest.slice(boundary + 2);
    boundary = rest.indexOf('\n\n');

    const dataLine = rawEvent
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('data:'));

    if (!dataLine) {
      continue;
    }

    events.push(parseConciergeSseDataLine(dataLine.slice(5)));
  }

  return { events, rest };
}

/**
 * Apply parsed SSE events to accumulated reply text.
 * @returns {{ fullText: string, streamError: boolean }}
 */
export function applyConciergeSseEvents(fullText, events) {
  let text = fullText;
  let streamError = false;

  for (const event of events) {
    if (event.type === 'error') {
      streamError = true;
      continue;
    }
    if (event.type === 'text') {
      text += event.piece;
    }
  }

  return { fullText: text, streamError };
}
