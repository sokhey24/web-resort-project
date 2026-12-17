import React from 'react';

/**
 * Prefix allowlist only — no complex regex (avoids ReDoS).
 * Blocks javascript:, data:, vbscript:, and other non-web schemes.
 */
export function isSafeUrl(url) {
  if (!url) return false;
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  ) {
    return true;
  }
  return false;
}

/** Upgrades plain HTTP to HTTPS when safe; otherwise returns a vetted href or null. */
export function resolveLegalMarkdownHref(rawHref) {
  if (!rawHref) return null;
  const href = rawHref.trim();
  const lower = href.toLowerCase();
  if (lower.startsWith('http://')) {
    const upgraded = `https://${href.slice('http://'.length)}`;
    return isSafeUrl(upgraded) ? upgraded : null;
  }
  return isSafeUrl(href) ? href : null;
}

/**
 * Same parser as admin CMS — styled for Solara guest legal pages (design tokens).
 */
export function CleanMarkdownView({ content }) {
  if (!content) return null;

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements = [];
  let currentList = [];

  const parseInlineFormatting = (text) => {
    if (!text) return '';
    // Bounded alternation with character-class limits — linear in input length.
    const tokens = text.split(/(\*\*[^*]+?\*\*|\*[^*\s][^*]*\*|\[[^\]]+?\]\([^)]+?\))/g);

    return tokens.map((token, idx) => {
      if (token.startsWith('**') && token.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-text">
            {token.slice(2, -2)}
          </strong>
        );
      }
      if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
        return (
          <em key={idx} className="italic text-text-secondary">
            {token.slice(1, -1)}
          </em>
        );
      }
      const linkMatch = token.match(/^\[([^\]]+?)\]\(([^)]+?)\)$/);
      if (linkMatch) {
        const label = linkMatch[1];
        const href = linkMatch[2];
        const safeHref = resolveLegalMarkdownHref(href);
        if (safeHref) {
          return (
            <a
              key={idx}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-gold hover:underline font-medium"
            >
              {label}
            </a>
          );
        }
        // Drop malicious javascript:/data: payloads to safe plain text.
        return <span key={idx}>{label}</span>;
      }
      return token;
    });
  };

  const flushList = (key) => {
    if (currentList.length > 0) {
      elements.push(
        <ul key={`list-${key}`} className="my-3 space-y-1.5 pl-2">
          {currentList.map((item, i) => (
            <li key={i} className="flex items-start gap-2.5 text-sm sm:text-[15px] leading-relaxed text-text-secondary">
              <span className="text-gold font-bold select-none leading-none mt-1.5">•</span>
              <span>{parseInlineFormatting(item)}</span>
            </li>
          ))}
        </ul>
      );
      currentList = [];
    }
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    if (trimmed.startsWith('- ') || (trimmed.startsWith('* ') && !trimmed.startsWith('**'))) {
      currentList.push(trimmed.slice(2));
      return;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      currentList.push(trimmed.replace(/^\d+\.\s+/, ''));
      return;
    }

    flushList(index);

    if (!trimmed) {
      return;
    }

    if (trimmed.startsWith('### ')) {
      elements.push(
        <h3
          key={`h3-${index}`}
          className="font-serif text-lg text-text font-semibold tracking-tight mt-4 mb-2"
        >
          {parseInlineFormatting(trimmed.slice(4))}
        </h3>
      );
      return;
    }

    if (trimmed.startsWith('## ')) {
      elements.push(
        <h2
          key={`h2-${index}`}
          className="font-serif text-xl text-text font-semibold tracking-tight mt-8 mb-3 border-b border-border pb-2"
        >
          {parseInlineFormatting(trimmed.slice(3))}
        </h2>
      );
      return;
    }

    elements.push(
      <p key={`p-${index}`} className="text-sm sm:text-[15px] leading-relaxed my-2 text-text-secondary">
        {parseInlineFormatting(trimmed)}
      </p>
    );
  });

  flushList('final');
  return <div className="space-y-1 legal-cms-clean">{elements}</div>;
}