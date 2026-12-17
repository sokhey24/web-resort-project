import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyConciergeSseEvents,
  extractSseEventsFromBuffer,
  parseConciergeSseDataLine,
} from './parseConciergeSse.js';
import { buildApiMessages, isSystemConciergeUiMessage } from './conciergeApiMessages.js';
import {
  getAiChatHttpStatus,
  guestConciergeErrorMessage,
  isAiProxyUnavailableStatus,
  isConciergeConnectionFailure,
} from './conciergeHttpStatus.js';
import {
  adaptApiBaseUrlForBrowserHost,
  isPublicProductionApiHost,
  isRfc1918Host,
} from '../../config/resolveBackendUrl.js';

describe('parseConciergeSse', () => {
  it('parses incremental text chunks', () => {
    const line = parseConciergeSseDataLine(' {"text":"Hello"}');
    assert.equal(line.type, 'text');
    assert.equal(line.piece, 'Hello');
    const applied = applyConciergeSseEvents('', [line]);
    assert.equal(applied.fullText, 'Hello');
    assert.equal(applied.streamError, false);
  });

  it('handles events split across buffer boundaries', () => {
    let buffer = 'data: {"text":"Hel';
    let { events, rest } = extractSseEventsFromBuffer(buffer);
    assert.equal(events.length, 0);
    buffer = rest + 'lo"}\n\ndata: {"text":" world"}\n\n';
    ({ events, rest } = extractSseEventsFromBuffer(buffer));
    assert.equal(events.length, 2);
    let full = '';
    ({ fullText: full } = applyConciergeSseEvents(full, events));
    assert.equal(full, 'Hello world');
  });

  it('flags stream error events from Laravel proxy', () => {
    const errLine = parseConciergeSseDataLine(' {"error":"concierge_unavailable"}');
    assert.equal(errLine.type, 'error');
    const applied = applyConciergeSseEvents('', [errLine]);
    assert.equal(applied.streamError, true);
    assert.equal(applied.fullText, '');
  });
});

describe('buildApiMessages', () => {
  it('excludes welcome and system UI messages from API history', () => {
    const api = buildApiMessages(
      [
        { id: 1, sender: 'ai', text: 'Welcome' },
        { id: 2, sender: 'user', text: 'Hi' },
        { id: 3, sender: 'ai', text: 'Sorry', system: true },
      ],
      'Next question',
    );
    assert.deepEqual(api, [
      { role: 'user', text: 'Hi' },
      { role: 'user', text: 'Next question' },
    ]);
  });

  it('detects system concierge UI messages', () => {
    assert.equal(isSystemConciergeUiMessage({ sender: 'ai', system: true, text: 'x' }), true);
    assert.equal(isSystemConciergeUiMessage({ sender: 'user', text: 'hi' }), false);
  });
});

describe('conciergeHttpStatus', () => {
  it('classifies recoverable proxy failures', () => {
    assert.equal(isAiProxyUnavailableStatus(502), true);
    assert.equal(isAiProxyUnavailableStatus(503), true);
    assert.equal(isAiProxyUnavailableStatus(undefined), true);
    assert.equal(isAiProxyUnavailableStatus(429), false);
    assert.equal(isAiProxyUnavailableStatus(422), false);
  });

  it('maps guest-facing messages by status', () => {
    assert.match(guestConciergeErrorMessage('en', 429), /wait/i);
    assert.match(guestConciergeErrorMessage('km', 422), /សូម/);
  });

  it('reads axios-like error status', () => {
    assert.equal(getAiChatHttpStatus({ response: { status: 502 } }), 502);
  });

  it('detects fetch and proxy connection failures', () => {
    assert.equal(isConciergeConnectionFailure({ response: { status: 502 } }), true);
    assert.equal(
      isConciergeConnectionFailure(new TypeError('Failed to fetch')),
      true,
    );
    assert.equal(
      isConciergeConnectionFailure(new Error('AI stream network error')),
      true,
    );
    const unreachable = new Error('AI stream unreachable');
    unreachable.name = 'ConciergeStreamUnreachable';
    assert.equal(isConciergeConnectionFailure(unreachable), true);
    assert.equal(isConciergeConnectionFailure({ response: { status: 429 } }), false);
    const aborted = new Error('Stream aborted');
    aborted.name = 'AbortError';
    assert.equal(isConciergeConnectionFailure(aborted), false);
  });
});

describe('resolveBackendUrl LAN adaptation', () => {
  it('recognizes RFC1918 LAN hosts', () => {
    assert.equal(isRfc1918Host('192.168.1.4'), true);
    assert.equal(isRfc1918Host('10.0.0.5'), true);
    assert.equal(isRfc1918Host('172.16.0.1'), true);
    assert.equal(isRfc1918Host('8.8.8.8'), false);
  });

  it('rewrites loopback API URL to the browser LAN host', () => {
    const adapted = adaptApiBaseUrlForBrowserHost(
      'http://localhost:8000/api',
      '192.168.1.4',
    );
    assert.equal(adapted, 'http://192.168.1.4:8000/api');
  });

  it('rewrites stale LAN API host to current browser LAN IP', () => {
    const adapted = adaptApiBaseUrlForBrowserHost(
      'http://192.168.1.99:8000/api',
      '192.168.1.4',
    );
    assert.equal(adapted, 'http://192.168.1.4:8000/api');
  });

  it('does not rewrite production API domains', () => {
    assert.equal(isPublicProductionApiHost('api.solarawellnessresort.com'), true);
    assert.equal(isPublicProductionApiHost('guest-app.vercel.app'), true);
    const adapted = adaptApiBaseUrlForBrowserHost(
      'https://api.solarawellnessresort.com/api',
      '192.168.1.4',
    );
    assert.equal(adapted, null);
  });
});
