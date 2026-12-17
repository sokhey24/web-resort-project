import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { mountKhqrSvgSafely } from '../khqr.js';

const SAFE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <g><rect width="40" height="40" x="5" y="5"/><path d="M10 10 L50 50"/></g>
</svg>`;

describe('KHQR SVG sanitization', () => {
  /** @type {import('linkedom').window} */
  let windowRef;

  beforeEach(() => {
    windowRef = parseHTML('<!DOCTYPE html><html><body></body></html>').window;
    globalThis.document = windowRef.document;
    globalThis.DOMParser = windowRef.DOMParser;
  });

  afterEach(() => {
    delete globalThis.document;
    delete globalThis.DOMParser;
  });

  function mountHost(svgString) {
    const host = document.createElement('div');
    const ok = mountKhqrSvgSafely(host, svgString);
    return { ok, host };
  }

  it('renders allowed svg, path, rect, and g elements', () => {
    const { ok, host } = mountHost(SAFE_SVG);
    assert.equal(ok, true);
    const svg = host.querySelector('svg');
    assert.ok(svg);
    assert.ok(host.querySelector('rect'));
    assert.ok(host.querySelector('path'));
    assert.ok(host.querySelector('g'));
    assert.match(svg.getAttribute('class') || '', /pointer-events-none/);
  });

  it('removes embedded script tags', () => {
    const malicious = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="1" height="1"/></svg>`;
    const { ok, host } = mountHost(malicious);
    assert.equal(ok, true);
    assert.equal(host.querySelector('script'), null);
    assert.ok(host.querySelector('rect'));
  });

  it('purges foreignObject nodes', () => {
    const malicious = `<svg xmlns="http://www.w3.org/2000/svg">
      <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></body></foreignObject>
      <rect width="2" height="2"/>
    </svg>`;
    const { ok, host } = mountHost(malicious);
    assert.equal(ok, true);
    assert.equal(host.querySelector('foreignObject'), null);
    assert.ok(host.querySelector('rect'));
  });

  it('preserves circle and polygon QR geometry primitives', () => {
    const qrDots = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
      <circle cx="5" cy="5" r="5" fill="#000"/>
      <polygon points="0,0 10,0 5,10" fill="#000"/>
      <polyline points="0,0 5,5 10,0" fill="none" stroke="#000"/>
      <line x1="0" y1="0" x2="10" y2="10" stroke="#000"/>
    </svg>`;
    const { ok, host } = mountHost(qrDots);
    assert.equal(ok, true);
    assert.ok(host.querySelector('circle'));
    assert.ok(host.querySelector('polygon'));
    assert.ok(host.querySelector('polyline'));
    assert.ok(host.querySelector('line'));
    assert.equal(host.querySelector('circle')?.getAttribute('cx'), '5');
  });

  it('purges use and image xlink vectors', () => {
    const malicious = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
      <image href="javascript:alert(1)" xlink:href="javascript:alert(1)" width="10" height="10"/>
      <use href="#evil" xlink:href="#evil"/>
      <rect width="4" height="4"/>
    </svg>`;
    const { ok, host } = mountHost(malicious);
    assert.equal(ok, true);
    assert.equal(host.querySelector('image'), null);
    assert.equal(host.querySelector('use'), null);
    assert.ok(host.querySelector('rect'));
  });

  it('strips onload, onerror, and onmouseover attributes', () => {
    const malicious = `<svg xmlns="http://www.w3.org/2000/svg" onload="evil()" onerror="evil()">
      <rect width="3" height="3" onmouseover="evil()"/>
    </svg>`;
    const { ok, host } = mountHost(malicious);
    assert.equal(ok, true);
    const svg = host.querySelector('svg');
    const rect = host.querySelector('rect');
    assert.ok(svg);
    assert.ok(rect);
    assert.equal(svg.hasAttribute('onload'), false);
    assert.equal(svg.hasAttribute('onerror'), false);
    assert.equal(rect.hasAttribute('onmouseover'), false);
  });
});