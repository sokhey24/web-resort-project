import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Input, Segmented, Tabs, Upload, message } from 'antd';
import { EyeOutlined, SaveOutlined } from '@ant-design/icons';
import { MdGavel, MdUpload } from 'react-icons/md';
import { Monitor, Smartphone } from 'lucide-react';
import dayjs from 'dayjs';
import { useDarkMode } from '../../util/DarkModeContext';
import usePermission from '../../util/usePermission';
import config from '../../util/config';
import { fetchLegalDocuments, saveLegalDocument, uploadLegalDocumentCover } from '../../util/request';
import { CleanMarkdownView } from '../../components/legal/CleanMarkdownView.jsx';
import { VisualRichEditor } from './VisualRichEditor.jsx';

const { TextArea } = Input;

const TAB_ITEMS = [
  { key: 'privacy-policy', label: 'Privacy Charter', slug: 'privacy-policy' },
  { key: 'terms-conditions', label: 'Terms & Conditions', slug: 'terms-conditions' },
  { key: 'cancellation-policy', label: 'Cancellation & Refund Rules', slug: 'cancellation-policy' },
];

function emptyDoc(slug) {
  return {
    slug,
    title_en: '',
    title_km: '',
    summary_en: '',
    summary_km: '',
    content_en: '',
    content_km: '',
    cover_image: '',
    is_published: true,
    updated_at: null,
    last_updated_by_user: null,
  };
}

function resolveLegalCoverSrc(doc) {
  const raw = doc?.cover_image_url || doc?.cover_image || '';
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = config.image_path.replace(/\/$/, '');
  return `${base}/${String(raw).replace(/^\/+/, '')}`;
}

export default function LegalPolicySettings() {
  const dark = useDarkMode();
  const { can } = usePermission();
  const canEdit = can('settings.update') || can('admin.settings.manage');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeSlug, setActiveSlug] = useState('privacy-policy');
  const [locale, setLocale] = useState('en');
  const [docs, setDocs] = useState({});
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [bodyWriteMode, setBodyWriteMode] = useState('visual');
  const [uploadingCover, setUploadingCover] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchLegalDocuments();
    if (res?.errors) {
      message.error(res.errors?.message ?? 'Unable to load legal policies');
      setLoading(false);
      return;
    }
    const rows = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    const map = {};
    TAB_ITEMS.forEach((tab) => {
      map[tab.slug] = emptyDoc(tab.slug);
    });
    rows.forEach((row) => {
      if (row?.slug) map[row.slug] = { ...emptyDoc(row.slug), ...row };
    });
    setDocs(map);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const current = docs[activeSlug] ?? emptyDoc(activeSlug);

  const titleField = locale === 'km' ? 'title_km' : 'title_en';
  const summaryField = locale === 'km' ? 'summary_km' : 'summary_en';
  const contentField = locale === 'km' ? 'content_km' : 'content_en';

  const currentContent = current[contentField] ?? '';
  const currentTitle = current[titleField] ?? '';
  const currentSubtitle = current[summaryField] ?? '';
  const coverPreviewSrc = resolveLegalCoverSrc(current);

  const handleContentChange = (newText) => {
    patchCurrent({ [contentField]: newText });
  };

  const patchCurrent = (patch) => {
    setDocs((prev) => ({
      ...prev,
      [activeSlug]: { ...prev[activeSlug], ...patch },
    }));
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    const payload = {
      title_en: current.title_en,
      title_km: current.title_km,
      summary_en: current.summary_en,
      summary_km: current.summary_km,
      content_en: current.content_en,
      content_km: current.content_km,
      cover_image: (current.cover_image || '').trim() || null,
      is_published: current.is_published !== false,
    };
    const res = await saveLegalDocument(activeSlug, payload);
    setSaving(false);
    if (res?.errors) {
      message.error(res.errors?.message ?? 'Failed to save policy');
      return;
    }
    const row = res?.data ?? res;
    if (row?.slug) {
      setDocs((prev) => ({ ...prev, [row.slug]: { ...prev[row.slug], ...row } }));
    }
    message.success('Legal policy published to guest website.');
  };

  const handleCoverUpload = async (file) => {
    if (!canEdit || !file) return;
    setUploadingCover(true);
    const res = await uploadLegalDocumentCover(activeSlug, file);
    setUploadingCover(false);
    if (res?.errors) {
      message.error(
        res.errors?.message ?? 'Failed to upload image to R2. Check file size (max 5MB) and R2 credentials.'
      );
      return;
    }
    const row = res?.data ?? res;
    if (row?.slug) {
      setDocs((prev) => ({ ...prev, [row.slug]: { ...prev[row.slug], ...row } }));
    }
    message.success('Cover image uploaded to Cloudflare R2 successfully!');
  };

  const updatedLine = current.updated_at
    ? dayjs(current.updated_at).format('DD MMM YYYY, HH:mm')
    : '—';
  const editorName = current.last_updated_by_user?.name ?? '—';

  const rootBg = dark ? 'bg-slate-900' : 'bg-slate-50';

  return (
    <div
      className={`w-full -mx-5 flex flex-col overflow-hidden ${rootBg}`}
      style={{ width: 'calc(100% + 2.5rem)', height: 'calc(100vh - 5.5rem)' }}
    >
      <header
        className={`shrink-0 z-10 px-6 py-4 border-b ${
          dark ? 'border-slate-700 bg-slate-900/95' : 'border-slate-200 bg-slate-50/95'
        } backdrop-blur-sm`}
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="space-y-3 min-w-0 flex-1">
            <div>
              <h2
                className={`flex items-center gap-2 text-xl sm:text-2xl font-bold ${
                  dark ? 'text-white' : 'text-slate-900'
                }`}
              >
                <MdGavel size={26} className="text-amber-500 shrink-0" />
                Legal & Resort Policy Management
              </h2>
              <p className={`text-sm mt-1 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                Update official privacy charter, terms of stay, and cancellation rules for the guest website.
              </p>
            </div>
            <Tabs
              activeKey={activeSlug}
              onChange={setActiveSlug}
              items={TAB_ITEMS.map((t) => ({ key: t.slug, label: t.label }))}
              className="legal-policy-tabs !mb-0"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 xl:pt-1">
            <Segmented
              value={locale}
              onChange={setLocale}
              options={[
                { label: 'EN', value: 'en' },
                { label: 'KM', value: 'km' },
              ]}
            />
            <Badge
              status={current.is_published ? 'success' : 'default'}
              text={current.is_published ? 'Published' : 'Draft'}
            />
            <span className={`text-xs hidden sm:inline ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              Updated {updatedLine} · {editorName}
            </span>
            <Button
              type="primary"
              icon={<SaveOutlined />}
              size="large"
              loading={saving}
              disabled={!canEdit || loading}
              onClick={handleSave}
              className="!bg-amber-600 hover:!bg-amber-500 !border-amber-600 font-medium px-6 shadow-sm"
            >
              {canEdit ? 'Save & Publish Changes' : 'Read-only'}
            </Button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 min-h-0 px-6 pt-3 pb-4 h-[calc(100vh-240px)] lg:h-auto lg:min-h-0">
        <section
          className={`flex flex-col min-h-[420px] lg:min-h-0 lg:h-full rounded-xl border shadow-sm overflow-hidden p-5 ${
            dark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'
          }`}
        >
          <div className="space-y-3 shrink-0">
            <div className="space-y-2 mb-1">
              <label className={`block text-xs font-medium ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                Cover / Hero Image (URL or upload)
              </label>
              <div className="flex items-start gap-4">
                {coverPreviewSrc ? (
                  <div className="relative w-36 h-20 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 group shrink-0">
                    <img
                      src={coverPreviewSrc}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => patchCurrent({ cover_image: '', cover_image_url: null })}
                      className="absolute inset-0 bg-black/60 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-xs disabled:cursor-not-allowed"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="w-36 h-20 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-slate-400 text-xs shrink-0">
                    No image
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-2">
                  <Input
                    placeholder="https://images.unsplash.com/... or uploaded media path"
                    value={current.cover_image ?? ''}
                    onChange={(e) =>
                      patchCurrent({ cover_image: e.target.value, cover_image_url: undefined })
                    }
                    disabled={!canEdit}
                    className="w-full text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Upload
                      showUploadList={false}
                      accept="image/jpeg,image/png,image/webp,image/jpg"
                      disabled={!canEdit || uploadingCover}
                      beforeUpload={(file) => {
                        handleCoverUpload(file);
                        return false;
                      }}
                    >
                      <Button
                        size="small"
                        icon={<MdUpload />}
                        loading={uploadingCover}
                        disabled={!canEdit}
                      >
                        Upload image
                      </Button>
                    </Upload>
                    <p className={`text-[11px] ${dark ? 'text-slate-500' : 'text-slate-500'}`}>
                      1920×800 landscape recommended; dark ambient images blend best.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className={`text-xs font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                Title ({locale.toUpperCase()})
              </label>
              <Input
                className="mt-1"
                value={currentTitle}
                onChange={(e) => patchCurrent({ [titleField]: e.target.value })}
                disabled={!canEdit}
                maxLength={255}
              />
            </div>
            <div>
              <label className={`text-xs font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                Summary / subtitle ({locale.toUpperCase()})
              </label>
              <TextArea
                className="mt-1"
                rows={2}
                value={currentSubtitle}
                onChange={(e) => patchCurrent({ [summaryField]: e.target.value })}
                disabled={!canEdit}
                maxLength={2000}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className={`text-xs font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                Policy body
              </span>
              <Segmented
                size="small"
                value={bodyWriteMode}
                onChange={setBodyWriteMode}
                options={[
                  { label: 'Visual', value: 'visual' },
                  { label: 'Source', value: 'source' },
                ]}
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col mt-3">
            {bodyWriteMode === 'visual' ? (
              <VisualRichEditor
                key={`${activeSlug}-${locale}-visual`}
                value={currentContent}
                onChange={handleContentChange}
                disabled={!canEdit}
                dark={dark}
                placeholder="Start typing — use the toolbar for headings, bold, and lists."
              />
            ) : (
              <TextArea
                value={currentContent}
                onChange={(e) => handleContentChange(e.target.value)}
                disabled={!canEdit}
                placeholder={'## Section heading\n\nParagraph text…'}
                className={`flex-1 !min-h-[350px] font-mono text-sm leading-relaxed resize-none custom-scrollbar ${
                  dark ? '!bg-slate-900/50' : ''
                }`}
                style={{ height: '100%' }}
              />
            )}
          </div>
        </section>

        <section
          className="flex flex-col min-h-[420px] lg:min-h-0 lg:h-full rounded-xl border shadow-lg overflow-hidden transition-colors duration-200 bg-stone-50 border-stone-200 text-stone-900 dark:bg-stone-950 dark:border-stone-800 dark:text-stone-100"
        >
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b transition-colors bg-stone-100/80 border-stone-200 text-stone-600 dark:bg-stone-900/80 dark:border-stone-800 dark:text-stone-400">
            <span className="inline-flex items-center gap-2 text-xs font-medium">
              <EyeOutlined className="text-amber-600 dark:text-amber-400" />
              Live Guest View (Solara Luxury Preview)
            </span>
            <Segmented
              size="small"
              value={previewDevice}
              onChange={setPreviewDevice}
              options={[
                {
                  label: (
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      <Monitor className="w-3.5 h-3.5" /> Desktop
                    </span>
                  ),
                  value: 'desktop',
                },
                {
                  label: (
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      <Smartphone className="w-3.5 h-3.5" /> Mobile
                    </span>
                  ),
                  value: 'mobile',
                },
              ]}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-6 sm:p-8">
            <div
              className={`mx-auto space-y-6 transition-all duration-200 ${
                previewDevice === 'mobile' ? 'max-w-[390px]' : 'max-w-none w-full'
              }`}
            >
              <LegalPreviewHeader
                title={currentTitle}
                subtitle={currentSubtitle}
                coverImage={coverPreviewSrc}
              />
              <CleanMarkdownView content={currentContent} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function LegalPreviewHeader({ title, subtitle, coverImage }) {
  return (
    <div className="rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800">
      <div
        className="relative py-10 px-4 text-center overflow-hidden bg-stone-950"
        style={
          coverImage
            ? {
                backgroundImage: `url(${coverImage})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      >
        <div
          className={
            coverImage
              ? 'absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/85 to-stone-950/60'
              : 'absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-[#1a1510]'
          }
          aria-hidden
        />
        {coverImage && (
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(217,119,6,0.12)_0%,transparent_70%)] pointer-events-none"
            aria-hidden
          />
        )}
        <div className="relative z-10 space-y-2 max-w-md mx-auto">
          <p className="text-[10px] uppercase tracking-[0.28em] text-amber-400/90 font-semibold">Legal</p>
          <h1 className="font-serif text-xl font-normal tracking-wide text-stone-100">
            {title || 'Document Title'}
          </h1>
          {subtitle?.trim() && (
            <p className="text-xs text-stone-300 font-light leading-relaxed">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}