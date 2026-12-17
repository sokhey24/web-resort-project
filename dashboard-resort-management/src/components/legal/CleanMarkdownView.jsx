import React from 'react';

/**
 * Zero-dependency legal markdown → React typography (admin preview).
 */
export function CleanMarkdownView({ content }) {
  if (!content) return null;

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements = [];
  let currentList = [];

  const parseInlineFormatting = (text) => {
    if (!text) return '';
    const tokens = text.split(/(\*\*[^*]+?\*\*|\*[^*\s][^*]*\*|\[[^\]]+?\]\([^)]+?\))/g);

    return tokens.map((token, idx) => {
      if (token.startsWith('**') && token.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-stone-900 dark:text-amber-200">
            {token.slice(2, -2)}
          </strong>
        );
      }
      if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
        return (
          <em key={idx} className="italic text-stone-800 dark:text-stone-300">
            {token.slice(1, -1)}
          </em>
        );
      }
      const linkMatch = token.match(/^\[([^\]]+?)\]\(([^)]+?)\)$/);
      if (linkMatch) {
        return (
          <a
            key={idx}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-600 dark:text-amber-400 hover:underline font-medium"
          >
            {linkMatch[1]}
          </a>
        );
      }
      return token;
    });
  };

  const flushList = (key) => {
    if (currentList.length > 0) {
      elements.push(
        <ul key={`list-${key}`} className="my-3 space-y-1.5 pl-2">
          {currentList.map((item, i) => (
            <li
              key={i}
              className="flex items-start gap-2.5 text-sm leading-relaxed text-stone-700 dark:text-stone-300"
            >
              <span className="text-amber-500 font-bold select-none leading-none mt-1.5">•</span>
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
          className="text-base font-serif font-medium mt-4 mb-2 transition-colors text-amber-700 dark:text-amber-400"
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
          className="text-lg md:text-xl font-serif font-normal tracking-wide mt-6 mb-2.5 transition-colors text-amber-800 dark:text-amber-300 border-b border-stone-200 dark:border-stone-800/80 pb-1"
        >
          {parseInlineFormatting(trimmed.slice(3))}
        </h2>
      );
      return;
    }

    elements.push(
      <p key={`p-${index}`} className="text-sm leading-relaxed my-2 text-stone-700 dark:text-stone-300">
        {parseInlineFormatting(trimmed)}
      </p>
    );
  });

  flushList('final');
  return <div className="space-y-1">{elements}</div>;
}