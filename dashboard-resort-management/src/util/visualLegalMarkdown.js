function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineMarkdownToHtml(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+?)\]\(([^)]+?)\)/g, '<a href="$2">$1</a>');
}

/** Markdown stored in API → HTML for contentEditable */
export function formatMarkdownToHTML(markdown) {
  if (!markdown || !String(markdown).trim()) {
    return '<p><br></p>';
  }

  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const parts = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      parts.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    if (trimmed.startsWith('### ')) {
      closeList();
      parts.push(`<h3>${inlineMarkdownToHtml(trimmed.slice(4))}</h3>`);
      continue;
    }

    if (trimmed.startsWith('## ')) {
      closeList();
      parts.push(`<h2>${inlineMarkdownToHtml(trimmed.slice(3))}</h2>`);
      continue;
    }

    if (trimmed.startsWith('- ') || (trimmed.startsWith('* ') && !trimmed.startsWith('**'))) {
      if (!inList) {
        parts.push('<ul>');
        inList = true;
      }
      parts.push(`<li>${inlineMarkdownToHtml(trimmed.slice(2))}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (!inList) {
        parts.push('<ul>');
        inList = true;
      }
      parts.push(`<li>${inlineMarkdownToHtml(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }

    closeList();
    parts.push(`<p>${inlineMarkdownToHtml(trimmed)}</p>`);
  }

  closeList();
  return parts.join('') || '<p><br></p>';
}

function inlineElementToMarkdown(node) {
  if (!node) return '';
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  const name = node.nodeName;
  if (name === 'BR') return '\n';
  if (name === 'STRONG' || name === 'B') {
    return `**${node.textContent ?? ''}**`;
  }
  if (name === 'EM' || name === 'I') {
    return `*${node.textContent ?? ''}*`;
  }
  if (name === 'A') {
    const href = node.getAttribute('href') || '';
    return `[${node.textContent ?? ''}](${href})`;
  }
  return Array.from(node.childNodes).map(inlineElementToMarkdown).join('');
}

function blockElementToMarkdown(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) {
    return el?.textContent?.trim() ? `${el.textContent.trim()}\n\n` : '';
  }

  const tag = el.nodeName;

  if (tag === 'H2') {
    return `## ${inlineElementToMarkdown(el).trim()}\n\n`;
  }
  if (tag === 'H3') {
    return `### ${inlineElementToMarkdown(el).trim()}\n\n`;
  }
  if (tag === 'P') {
    const line = inlineElementToMarkdown(el).trim();
    return line ? `${line}\n\n` : '';
  }
  if (tag === 'UL' || tag === 'OL') {
    const items = Array.from(el.children).filter((c) => c.nodeName === 'LI');
    if (!items.length) return '';
    return `${items.map((li) => `- ${inlineElementToMarkdown(li).trim()}`).join('\n')}\n\n`;
  }
  if (tag === 'DIV') {
    const nestedBlocks = Array.from(el.children).filter((c) => c.nodeType === Node.ELEMENT_NODE);
    if (nestedBlocks.length > 0) {
      return nestedBlocks.map(blockElementToMarkdown).join('');
    }
    const line = inlineElementToMarkdown(el).trim();
    return line ? `${line}\n\n` : '';
  }

  return '';
}

/** contentEditable HTML → markdown for API storage */
export function formatHTMLToMarkdown(html) {
  if (!html || !String(html).trim()) {
    return '';
  }

  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const body = doc.body;

  let md = '';
  for (const child of body.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      const line = (child.textContent ?? '').trim();
      if (line) md += `${line}\n\n`;
      continue;
    }
    md += blockElementToMarkdown(child);
  }

  return md.replace(/\n{3,}/g, '\n\n').trim();
}