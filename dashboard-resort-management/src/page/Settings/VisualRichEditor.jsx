import { useCallback, useEffect, useRef, useState } from 'react';
import { Input, Modal, message } from 'antd';
import { formatHTMLToMarkdown, formatMarkdownToHTML } from '../../util/visualLegalMarkdown.js';

/**
 * In-place visual editor (contentEditable). Persists as markdown via parent onChange.
 */
export function VisualRichEditor({ value, onChange, disabled = false, placeholder, dark = false }) {
  const editorRef = useRef(null);
  const lastEmitted = useRef(value ?? '');
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');

  const syncFromMarkdown = useCallback(
    (markdown) => {
      const el = editorRef.current;
      if (!el) return;
      const html = formatMarkdownToHTML(markdown);
      if (el.innerHTML !== html) {
        el.innerHTML = html;
      }
    },
    []
  );

  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value ?? '';
    syncFromMarkdown(value ?? '');
  }, [value, syncFromMarkdown]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const markdown = formatHTMLToMarkdown(el.innerHTML);
    lastEmitted.current = markdown;
    onChange(markdown);
  }, [onChange]);

  const applyFormat = (command, val = null) => {
    if (disabled) return;
    editorRef.current?.focus();
    try {
      document.execCommand(command, false, val);
    } catch {
      // execCommand may fail on some block types — ignore
    }
    emitChange();
  };

  const applyHeading = (level) => {
    applyFormat('formatBlock', level);
  };

  const openLinkDialog = () => {
    if (disabled) return;
    setLinkUrl('https://');
    setLinkModalOpen(true);
  };

  const handleConfirmLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed || trimmed === 'https://') {
      message.warning('Please enter a destination URL');
      return;
    }
    if (!/^https?:\/\//i.test(trimmed) && !/^mailto:/i.test(trimmed)) {
      message.error('Only https://, http://, and mailto: links are supported for security');
      return;
    }
    editorRef.current?.focus();
    document.execCommand('createLink', false, trimmed);
    emitChange();
    setLinkModalOpen(false);
  };

  const surface =
    'visual-rich-editor flex-1 min-h-[280px] p-6 overflow-y-auto custom-scrollbar focus:outline-none text-sm leading-relaxed ' +
    (dark ? 'text-slate-200' : 'text-slate-800');

  return (
    <div
      className={`flex flex-col flex-1 min-h-0 border rounded-lg overflow-hidden ${
        dark ? 'border-slate-700 bg-slate-900/40' : 'border-slate-200 bg-white'
      }`}
    >
      <div
        className={`flex flex-wrap items-center gap-1.5 p-2 border-b text-xs ${
          dark ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => applyFormat('bold')}
          className="px-2.5 py-1 font-bold rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Bold"
        >
          B
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => applyFormat('italic')}
          className="px-2.5 py-1 italic rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Italic"
        >
          I
        </button>
        <span className={`w-px h-4 mx-1 ${dark ? 'bg-slate-700' : 'bg-slate-300'}`} />
        <button
          type="button"
          disabled={disabled}
          onClick={() => applyHeading('h2')}
          className="px-2.5 py-1 font-serif font-bold rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Heading 2"
        >
          H2
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => applyHeading('h3')}
          className="px-2.5 py-1 font-serif font-semibold rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Heading 3"
        >
          H3
        </button>
        <span className={`w-px h-4 mx-1 ${dark ? 'bg-slate-700' : 'bg-slate-300'}`} />
        <button
          type="button"
          disabled={disabled}
          onClick={() => applyFormat('insertUnorderedList')}
          className="px-2.5 py-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Bullet list"
        >
          • List
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => applyFormat('insertOrderedList')}
          className="px-2.5 py-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Numbered list"
        >
          1. List
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={openLinkDialog}
          className="px-2.5 py-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40"
          title="Insert link"
        >
          Link
        </button>
      </div>

      <div
        ref={editorRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
        className={`${surface} legal-visual-editor`}
      />

      <Modal
        title="Insert Link"
        open={linkModalOpen}
        onOk={handleConfirmLink}
        onCancel={() => setLinkModalOpen(false)}
        okText="Insert"
        destroyOnHidden
      >
        <div className="py-2">
          <label className="text-xs font-medium block mb-1 text-slate-500">Destination URL</label>
          <Input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com/privacy-policy"
            onPressEnter={handleConfirmLink}
            autoFocus
          />
        </div>
      </Modal>
    </div>
  );
}