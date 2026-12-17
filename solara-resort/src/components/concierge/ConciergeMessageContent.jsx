import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Phone, ExternalLink } from 'lucide-react';

/** Only these URL shapes may become clickable: http(s), same-origin paths, hash anchors, tel:. */
const SAFE_URL = /^(https?:\/\/|\/(?!\/)|#|tel:)/i;

/** Branch-detail URL shapes the model (or legacy links) may emit: /<prefix>/<id|slug|name>[?query][#hash]. */
const BRANCH_PATH = /^\/(?:branches|facilities|branch|resort|locations)\/([^/?#]+)(.*)$/i;

const ALL_BRANCHES_PATH = '/facilities';

const slugifyName = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Validates a concierge-supplied branch link against the real, loaded branches.
 * - Known branch (by ID, real slug, or slugified name): canonical `/facilities/{id}` (query/hash preserved,
 *   `#rooms` normalised to `#available-rooms`).
 * - Unknown branch: falls back to the all-branches directory instead of a dead page.
 * - Non-branch links are returned untouched.
 */
export function normalizeConciergeHref(url, branches = []) {
  if (typeof url !== 'string') return url;
  const m = url.match(BRANCH_PATH);
  if (!m) return url; // Non-branch link, leave untouched

  const [, key, rest] = m;
  const k = safeDecode(key).toLowerCase();
  const normalizedRest = rest.replace(/#rooms$/i, '#available-rooms');

  const list = Array.isArray(branches) ? branches : [];

  // Branches not loaded yet: we cannot disprove the link, so keep it (the detail page handles misses gracefully).
  if (list.length === 0) {
    return `/facilities/${key}${normalizedRest}`;
  }

  const hit = list.find((b) => {
    const id = b?.id ?? b?.branchId;
    return (
      (id != null && String(id) === k) ||
      (b?.slug && String(b.slug).toLowerCase() === k) ||
      (b?.name && slugifyName(b.name) === slugifyName(k))
    );
  });

  if (!hit) return ALL_BRANCHES_PATH;

  return `/facilities/${hit.id ?? hit.branchId}${normalizedRest}`;
}

/**
 * Inline markdown: **bold**, *italic*, `code`. Everything else stays plain text
 * (React escapes it, so model output can never inject markup).
 */
const INLINE_TOKEN = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\s][^*\n]*?\*)/g;

function renderInlineFormatting(text) {
  if (!text) return null;

  return text.split(INLINE_TOKEN).map((part, index) => {
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={index} className="font-semibold text-stone-900 dark:text-white tracking-wide">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={index}
          className="px-1.5 py-0.5 rounded font-mono text-[12px] bg-stone-100 border border-stone-200 text-amber-900 dark:bg-stone-800 dark:border-stone-700/70 dark:text-amber-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*') && !part.startsWith('**')) {
      return (
        <em key={index} className="italic text-stone-700 dark:text-slate-100">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

/**
 * Parses inline links [text](url) and delegates text content to inline bold parser.
 */
function renderSegmentWithLinks(segment, onNavigate, branches = []) {
  if (!segment) return null;

  const linkRegex = /\[(.*?)\]\((.*?)\)/g;
  const elements = [];
  let lastIndex = 0;
  let match;

  while ((match = linkRegex.exec(segment)) !== null) {
    const [fullMatch, label, rawUrl] = match;
    const url = rawUrl.trim();
    const matchIndex = match.index;

    if (matchIndex > lastIndex) {
      elements.push(
        <span key={`text-${lastIndex}`}>
          {renderInlineFormatting(segment.slice(lastIndex, matchIndex))}
        </span>,
      );
    }

    // Drop javascript:, data:, protocol-relative (//host) and any other unexpected scheme: keep only the label.
    if (!SAFE_URL.test(url)) {
      elements.push(<span key={`bad-${matchIndex}`}>{label}</span>);
      lastIndex = matchIndex + fullMatch.length;
      continue;
    }

    const isTel = url.toLowerCase().startsWith('tel:');
    const isInternal = url.startsWith('/') || url.startsWith('#');

    if (isTel) {
      elements.push(
        <a
          key={`tel-${matchIndex}`}
          href={url}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 my-0.5 rounded-lg text-xs font-medium transition-colors bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
        >
          <Phone className="w-3 h-3 shrink-0" aria-hidden />
          <span>{label}</span>
        </a>,
      );
    } else if (isInternal) {
      const safeUrl = normalizeConciergeHref(url, branches);
      elements.push(
        <Link
          key={`link-${matchIndex}`}
          to={safeUrl}
          onClick={() => onNavigate?.(safeUrl)}
          className="inline-flex items-center gap-1.5 px-3 py-1 my-1 rounded-lg text-xs font-semibold transition-all shadow-sm group bg-amber-500/15 border border-amber-500/40 text-amber-900 hover:bg-amber-500 hover:text-stone-950 dark:text-amber-300"
        >
          <span>{label}</span>
          <ArrowRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden />
        </Link>,
      );
    } else {
      elements.push(
        <a
          key={`ext-${matchIndex}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-amber-700 hover:underline text-xs font-medium dark:text-amber-400"
        >
          <span>{label}</span>
          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden />
        </a>,
      );
    }

    lastIndex = matchIndex + fullMatch.length;
  }

  if (lastIndex < segment.length) {
    elements.push(
      <span key={`text-${lastIndex}`}>
        {renderInlineFormatting(segment.slice(lastIndex))}
      </span>,
    );
  }

  if (elements.length === 0) {
    return renderInlineFormatting(segment);
  }

  return elements;
}

/**
 * Master message content renderer: paragraphs, headers, bullet/numbered lists, bold, italic, inline code,
 * horizontal rules, and sanitized action links.
 */
export function ConciergeMessageContent({
  content,
  text,
  onNavigate,
  onInternalNavigate,
  branches = [],
  className = '',
}) {
  const body = (content ?? text ?? '').trim();
  if (!body) return null;

  const navigate = onNavigate ?? onInternalNavigate;
  const lines = body.split('\n');
  const renderedBlocks = [];
  /** @type {{ type: 'ul' | 'ol', start: number, items: string[] } | null} */
  let currentList = null;

  const flushList = () => {
    if (!currentList) return;
    const { type, start, items } = currentList;
    currentList = null;

    if (type === 'ol') {
      renderedBlocks.push(
        <ol
          key={`list-${renderedBlocks.length}`}
          start={start}
          className="my-2 space-y-1.5 pl-5 list-decimal marker:text-amber-400 marker:font-semibold"
        >
          {items.map((item, idx) => (
            <li key={idx} className="pl-1 text-stone-800 dark:text-slate-200 leading-relaxed">
              {renderSegmentWithLinks(item, navigate, branches)}
            </li>
          ))}
        </ol>,
      );
      return;
    }

    renderedBlocks.push(
      <ul key={`list-${renderedBlocks.length}`} className="my-2 space-y-1.5 pl-1">
        {items.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2 text-stone-800 dark:text-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-2 shrink-0 shadow-sm" aria-hidden />
            <div className="flex-1 leading-relaxed">{renderSegmentWithLinks(item, navigate, branches)}</div>
          </li>
        ))}
      </ul>,
    );
  };

  const pushListItem = (type, itemText, start = 1) => {
    if (currentList && currentList.type !== type) flushList();
    if (!currentList) currentList = { type, start, items: [] };
    currentList.items.push(itemText);
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    const ruleMatch = /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed);
    const headerMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    const orderedMatch = trimmed.match(/^(\d{1,3})[.)]\s+(.*)$/);
    const bulletMatch = trimmed.match(/^[*-]\s+(.*)$/);

    if (ruleMatch) {
      flushList();
      renderedBlocks.push(
        <hr key={`hr-${index}`} className="border-stone-300 dark:border-stone-700 my-2" />,
      );
    } else if (headerMatch) {
      flushList();
      const level = (trimmed.match(/^#+/) || ['#'])[0].length;
      const Tag = level <= 2 ? 'h3' : 'h4';
      renderedBlocks.push(
        <Tag
          key={`h-${index}`}
          className="font-serif font-semibold text-stone-900 dark:text-white text-sm mt-2.5 mb-1 first:mt-0 tracking-wide"
        >
          {renderSegmentWithLinks(headerMatch[1], navigate, branches)}
        </Tag>,
      );
    } else if (orderedMatch) {
      pushListItem('ol', orderedMatch[2], Number(orderedMatch[1]));
    } else if (bulletMatch) {
      pushListItem('ul', bulletMatch[1]);
    } else if (trimmed === '') {
      flushList();
    } else {
      flushList();
      renderedBlocks.push(
        <p key={`p-${index}`} className="leading-relaxed text-stone-800 dark:text-slate-200 mb-2 last:mb-0">
          {renderSegmentWithLinks(trimmed, navigate, branches)}
        </p>,
      );
    }
  });

  flushList();

  return <div className={`space-y-1 text-[13px] leading-relaxed ${className}`.trim()}>{renderedBlocks}</div>;
}
