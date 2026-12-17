import axiosClient from './axiosClient.js';
import { resolveApiBaseUrl } from '../../config/resolveBackendUrl.js';
import { getAccessToken } from '../../store/authStore.js';
import {
  applyConciergeSseEvents,
  extractSseEventsFromBuffer,
} from '../../components/ai/parseConciergeSse.js';

const viteEnv =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

function resolvedStreamUrl() {
  const apiBase = resolveApiBaseUrl(viteEnv.VITE_API_URL).replace(/\/$/, '');
  return `${apiBase}/customer/ai/chat/stream`;
}

function isAbortError(error, signal) {
  return signal?.aborted || error?.name === 'AbortError';
}

function isFetchUnreachableError(error) {
  return (
    error instanceof TypeError &&
    /failed to fetch|networkerror when attempting to fetch resource|load failed/i.test(
      String(error?.message || ''),
    )
  );
}

/**
 * @param {{ messages: Array<{ role: 'user' | 'model', text: string }>, branchId?: number | null, language?: string, catalogContext?: string | null }} payload
 * @returns {Promise<{ reply: string }>}
 */
export async function postAiChat({
  messages,
  branchId = null,
  branchName = null,
  language = 'en',
  catalogContext = null,
  signal = null,
}) {
  try {
    const { data } = await axiosClient.post(
      'customer/ai/chat',
      {
        messages,
        branch_id: branchId,
        branch_name: branchName,
        language,
        catalog_context: catalogContext,
      },
      signal ? { signal } : undefined,
    );
    return data;
  } catch (error) {
    if (!error.response && error.request) {
      const networkErr = new Error('AI chat network error');
      networkErr.response = { status: undefined };
      throw networkErr;
    }
    throw error;
  }
}

/**
 * Stream SSE tokens from the secure concierge proxy.
 * @param {object} payload
 * @param {(chunk: string) => void} onChunk
 * @returns {Promise<{ text: string, streamError: boolean }>}
 */
export async function streamAiChat(
  { messages, branchId = null, branchName = null, language = 'en', catalogContext = null },
  onChunk,
  { signal = null } = {},
) {
  const token = getAccessToken();
  const streamUrl = resolvedStreamUrl();

  if (viteEnv.DEV) {
    console.debug('[Concierge Stream] Connecting to:', streamUrl);
  }

  let response;
  try {
    response = await fetch(streamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        messages,
        branch_id: branchId,
        branch_name: branchName,
        language,
        catalog_context: catalogContext,
      }),
      signal,
    });
  } catch (error) {
    if (isAbortError(error, signal)) {
      throw error;
    }
    if (isFetchUnreachableError(error)) {
      const unreachable = new Error('AI stream unreachable');
      unreachable.name = 'ConciergeStreamUnreachable';
      unreachable.response = { status: undefined };
      unreachable.cause = error;
      throw unreachable;
    }
    const networkErr = new Error('AI stream network error');
    networkErr.response = { status: undefined };
    networkErr.cause = error;
    throw networkErr;
  }

  if (!response.ok) {
    const err = new Error('AI stream failed');
    err.response = { status: response.status };
    throw err;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Streaming not supported');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let streamError = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = extractSseEventsFromBuffer(buffer);
      buffer = rest;

      const applied = applyConciergeSseEvents(fullText, events);
      fullText = applied.fullText;
      if (applied.streamError) {
        streamError = true;
      }

      if (fullText) {
        onChunk(fullText);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      const { events } = extractSseEventsFromBuffer(`${buffer}\n\n`);
      const applied = applyConciergeSseEvents(fullText, events);
      fullText = applied.fullText;
      if (applied.streamError) {
        streamError = true;
      }
      if (fullText) {
        onChunk(fullText);
      }
    }

    return { text: fullText, streamError };
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    if (isAbortError(error, signal)) {
      const aborted = new Error('Stream aborted');
      aborted.name = 'AbortError';
      throw aborted;
    }
    throw error;
  }
}
