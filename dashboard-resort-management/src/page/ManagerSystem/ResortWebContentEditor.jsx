import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, message, Radio, Space, Spin, Tabs, Tag, Typography } from "antd";
import {
  MdContactMail,
  MdExplore,
  MdHistoryEdu,
  MdHome,
  MdMenu,
  MdOpenInNew,
  MdRestaurant,
  MdSpa,
  MdVerified,
  MdPlace,
} from "react-icons/md";
import {
  AUTH_PORTAL_TAB_META,
  AUTH_TAB_PREVIEW_OPTIONS,
  AUTH_TAB_PREVIEW_PATH,
  AuthPortalTab,
} from "../resort/WebsiteContent/WebsiteContentPage";
import { request } from "../../util/request";
import { JsonListEditor } from "../../components/cms/JsonListEditor";
import { CmsBilingualScalarGroup, CmsScalarField } from "../../components/cms/CmsScalarField";
import { CmsMediaUpload } from "../../components/cms/CmsMediaUpload";
import { useCmsTheme } from "../../components/cms/cmsTheme";
import { getCmsRow, getCmsValue } from "../../components/cms/websiteContentUtils";
import usePermission from "../../util/usePermission";
import { resolveGuestSiteUrl } from "../../util/resolveGuestSiteUrl";
import NavigationMenuTab from "./components/NavigationMenuTab";

export { resolveGuestSiteUrl } from "../../util/resolveGuestSiteUrl";

export const SITE_URL = resolveGuestSiteUrl();

export const TAB_PREVIEW = {
  hero: "/",
  trust: "/",
  activities: "/activities",
  services: "/services",
  dining: "/dining",
  about: "/about",
  contact: "/contact",
  navigation: "/",
  auth: AUTH_TAB_PREVIEW_PATH,
  branches: "/facilities",
};

/** Default masonry gallery — mirrors solara-resort `DINING_SPACE_GALLERY` (CMS uses `image` not `src`). */
export const DINING_SPACE_DEFAULT_PRESET = [
  {
    id: "space-pavilion",
    title: "Oceanfront Pavilion",
    layout: "feature",
    alt: "Open-air teak dining pavilion overlooking tropical gardens and ocean breeze",
    image:
      "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "space-terrace",
    title: "Sunset Teak Terrace",
    layout: "wide",
    alt: "Teak wood dining terrace framed by tropical palms and ambient sunset lighting",
    image:
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80",
  },
  {
    id: "space-candlelight",
    title: "Candlelit Salon Table",
    layout: "square",
    alt: "Intimate candlelit dining table with elegant linen and warm glassware",
    image:
      "https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "space-garden",
    title: "Verdant Courtyard",
    layout: "square",
    alt: "Lush tropical garden pathway connecting dining pavilions",
    image:
      "https://images.unsplash.com/photo-1525610553991-2bede1a236e2?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "space-lounge",
    title: "Ocean Breeze Lounge",
    layout: "wide",
    alt: "Relaxed open lounge area with soft ambient lanterns and ocean breeze",
    image:
      "https://images.unsplash.com/photo-1578474846511-04ba529f0b88?auto=format&fit=crop&w=800&q=80",
  },
  {
    id: "space-architecture",
    title: "Colonial Pillars & Lanterns",
    layout: "wide",
    alt: "Architectural teak pillars and high vaulted ceilings illuminated by warm evening lamps",
    image:
      "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80",
  },
];

export const TAB_PREVIEW_OPTIONS = {
  hero: [{ path: "/", label: "Open Guest Website" }],
  trust: [{ path: "/", label: "Preview on Home" }],
  activities: [
    { path: "/", label: "Preview on Home" },
    { path: "/activities", label: "Preview on Activities page" },
  ],
  services: [
    { path: "/", label: "Preview on Home" },
    { path: "/services", label: "Preview on Services page" },
  ],
  dining: [
    { path: "/", label: "Preview on Home" },
    { path: "/dining", label: "Preview on Dining page" },
  ],
  about: [{ path: "/about", label: "Preview on About page" }],
  contact: [{ path: "/contact", label: "Preview on Contact page" }],
  navigation: [{ path: "/", label: "Preview header menu on Home" }],
  auth: AUTH_TAB_PREVIEW_OPTIONS,
  branches: [{ path: "/facilities", label: "Preview on Locations page" }],
};

export function getTabPreviewPath(tabKey) {
  return TAB_PREVIEW[tabKey] || "/";
}

export function getTabPreviewOptions(tabKey) {
  return (
    TAB_PREVIEW_OPTIONS[tabKey] || [
      { path: getTabPreviewPath(tabKey), label: "Open Guest Website" },
    ]
  );
}

export function GuestSitePreviewActions({ tabKey, size = "middle", primaryClassName }) {
  const options = getTabPreviewOptions(tabKey);

  return (
    <Space wrap>
      {options.map((opt, index) => (
        <Button
          key={`${opt.path}-${opt.label}`}
          type={index === 0 ? "primary" : "default"}
          size={size}
          icon={<MdOpenInNew />}
          href={`${SITE_URL}${opt.path}`}
          target="_blank"
          rel="noopener noreferrer"
          className={index === 0 ? primaryClassName : undefined}
        >
          {opt.label} ↗
        </Button>
      ))}
    </Space>
  );
}

const CMS_TAB_META = [
  {
    key: "hero",
    label: "Home — Hero & Promo",
    guestNav: "Home",
    route: "/",
    icon: MdHome,
    description:
      "Main homepage hero headline, background visuals, and seasonal promo banner",
  },
  {
    key: "trust",
    label: "Home — Trust Pillars",
    guestNav: "Home (Trust Bar)",
    route: "/",
    icon: MdVerified,
    description: "Homepage accreditation, verified awards, and trust badges",
  },
  {
    key: "activities",
    label: "Curated Activities",
    guestNav: "Service → Curated Activities",
    route: "/activities",
    icon: MdExplore,
    description:
      "Adventure, cultural, and ocean tour experiences shown on /activities & Home",
  },
  {
    key: "services",
    label: "Spa & Wellness",
    guestNav: "Service → Spa & Wellness",
    route: "/services",
    icon: MdSpa,
    description:
      "Sanctuary spa treatments, wellness programs, and private butler services",
  },
  {
    key: "dining",
    label: "Dining & Lounges",
    guestNav: "Service → Dining & Lounges",
    route: "/dining",
    icon: MdRestaurant,
    description:
      "Resort restaurant venues, beach pavilions, and lounge showcase cards",
  },
  {
    key: "about",
    label: "About Us (Brand Heritage)",
    guestNav: "About Us",
    route: "/about",
    icon: MdHistoryEdu,
    description:
      "Resort founding story, philosophy, core values, and founder quote",
  },
  {
    key: "contact",
    label: "Contact Us & Footer",
    guestNav: "Contact",
    route: "/contact",
    icon: MdContactMail,
    description:
      "Direct contact numbers, resort location, social links, and global website footer",
  },
  {
    key: "navigation",
    label: "Navigation Menu",
    guestNav: "Header · Primary Nav",
    route: "/",
    icon: MdMenu,
    description:
      "Header brand name & tagline (brand / name) plus nav links (navigation / main_menu)",
  },
  AUTH_PORTAL_TAB_META,
  {
    key: "branches",
    label: "Our Locations (/facilities)",
    guestNav: "Our Locations",
    route: "/facilities",
    icon: MdPlace,
    description:
      "Top hero banner on the branch listing page. Sanctuary card thumbnails use each branch’s Cover image in Sanctuary / Branch Editor.",
  },
];

function GuestLocationHint({ meta }) {
  if (!meta) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4 p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-700 dark:text-blue-300">
      <span className="font-semibold">Guest Location:</span>
      <span className="px-2 py-0.5 rounded bg-white dark:bg-gray-800 border font-mono text-blue-800 dark:text-blue-200">
        {meta.guestNav}
      </span>
      <span className="text-gray-400 hidden sm:inline">|</span>
      <span className="font-semibold">Route:</span>
      <code className="text-blue-600 dark:text-blue-400">{meta.route}</code>
      <span className="text-gray-400 hidden sm:inline">—</span>
      <span className="text-blue-600/90 dark:text-blue-300/90 w-full sm:w-auto">{meta.description}</span>
    </div>
  );
}

function SectionHeader({ title, description }) {
  const { title: titleCls, pageMuted, sectionDivider } = useCmsTheme();
  return (
    <div className={`pb-4 mb-2 border-b ${sectionDivider}`}>
      <Typography.Title level={5} className={`!mb-0 !font-semibold ${titleCls}`}>
        {title}
      </Typography.Title>
      {description && (
        <p className={`text-xs mt-1.5 max-w-3xl ${pageMuted}`}>{description}</p>
      )}
    </div>
  );
}

const CMS_API = "admin/website-content";

function heroMediaPanelClass(mediaType, mode) {
  const active = mediaType === mode;
  if (active) {
    return "rounded-xl border ring-2 ring-amber-500/50 border-amber-500 bg-amber-500/5 p-4 sm:p-5 transition-all";
  }
  return "rounded-xl border border-gray-200 dark:border-gray-700 p-4 sm:p-5 opacity-60 transition-all";
}

function HeroPromoTab({ grouped, onReload }) {
  const { title: titleCls, pageMuted } = useCmsTheme();
  const { can, isAdmin } = usePermission();
  const canEdit = isAdmin || can("admin.resorts.update");

  const heroVideo = getCmsRow(grouped, "hero", "background_video") || getCmsRow(grouped, "hero", "video");
  const heroImage = getCmsRow(grouped, "hero", "background_image");
  const promoImage = getCmsRow(grouped, "promo", "image");

  const storedMediaType = getCmsValue(grouped, "hero", "media_type");
  const [mediaType, setMediaType] = useState(storedMediaType === "video" ? "video" : "image");
  const [savingMediaType, setSavingMediaType] = useState(false);

  useEffect(() => {
    setMediaType(storedMediaType === "video" ? "video" : "image");
  }, [storedMediaType]);

  const heroVideoUrl = heroVideo?.image_url?.trim() || "";
  const hasHeroVideo = Boolean(heroVideoUrl);

  const persistMediaType = async (next, { skipVideoCheck = false } = {}) => {
    const value = next === "video" ? "video" : "image";
    if (!skipVideoCheck && value === "video" && !hasHeroVideo) {
      message.error("Please upload a video file or switch back to Image cover.");
      return false;
    }
    if (!canEdit) return false;
    setSavingMediaType(true);
    const fd = new FormData();
    fd.append("section", "hero");
    fd.append("key", "media_type");
    fd.append("value", value);
    const res = await request(CMS_API, "post", fd);
    setSavingMediaType(false);
    if (!res?.errors) {
      setMediaType(value);
      message.success("Hero cover mode saved");
      onReload?.();
      return true;
    }
    message.error(res.errors?.message || "Failed to save cover mode");
    return false;
  };

  const handleMediaTypeChange = (e) => {
    const next = e.target.value;
    if (next === mediaType) return;
    void persistMediaType(next);
  };

  const handleHeroVideoSaved = () => {
    onReload?.();
    if (canEdit && mediaType !== "video") {
      void persistMediaType("video", { skipVideoCheck: true });
    }
  };

  return (
    <div className="space-y-10">
      <section>
        <SectionHeader
          title="Homepage hero"
          description="Eyebrow, headline, subtitle, and background media for the guest homepage."
        />
        <div className="space-y-0">
          <CmsBilingualScalarGroup section="hero" enKey="badge" kmKey="badge_km" label="Eyebrow / badge" grouped={grouped} onSaved={onReload} />
          <CmsBilingualScalarGroup section="hero" enKey="title" kmKey="title_km" label="Headline" grouped={grouped} onSaved={onReload} />
          <CmsBilingualScalarGroup
            section="hero"
            enKey="subtitle"
            kmKey="subtitle_km"
            label="Subtitle"
            grouped={grouped}
            onSaved={onReload}
            textarea
            rows={3}
          />
          <div className="pt-6 space-y-4">
            <div className="space-y-3">
              <label className={`block text-sm font-semibold ${titleCls}`}>Homepage hero shows as</label>
              <Radio.Group
                optionType="button"
                buttonStyle="solid"
                className="flex flex-wrap gap-0"
                value={mediaType}
                disabled={!canEdit || savingMediaType}
                onChange={handleMediaTypeChange}
                options={[
                  { label: "Image cover", value: "image" },
                  { label: "Video cover", value: "video" },
                ]}
              />
              <p className={`text-[11px] max-w-3xl leading-relaxed m-0 ${pageMuted}`}>
                {mediaType === "video"
                  ? "Guests see a muted looping video on the homepage hero. The image is the poster and fallback."
                  : "Guests see the hero image as the full-width background (no video playback)."}
              </p>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div className={heroMediaPanelClass(mediaType, "image")}>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className={`text-sm font-semibold ${titleCls}`}>Hero background image</span>
                  {mediaType === "image" ? (
                    <Tag color="orange" className="!m-0 !text-[10px]">
                      Shown on homepage
                    </Tag>
                  ) : (
                    <Tag className="!m-0 !text-[10px]">Poster & fallback</Tag>
                  )}
                </div>
                <CmsMediaUpload
                  section="hero"
                  fieldKey="background_image"
                  label="Hero background image"
                  currentUrl={heroImage?.image_url}
                  currentId={heroImage?.id}
                  onSaved={onReload}
                  readOnly={!canEdit}
                  embedded
                />
              </div>
              <div className={heroMediaPanelClass(mediaType, "video")}>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className={`text-sm font-semibold ${titleCls}`}>Hero background video</span>
                  {mediaType === "video" ? (
                    <Tag color="orange" className="!m-0 !text-[10px]">
                      Shown on homepage
                    </Tag>
                  ) : (
                    <Tag className="!m-0 !text-[10px]">Stored until Video cover is selected</Tag>
                  )}
                </div>
                <CmsMediaUpload
                  section="hero"
                  fieldKey="background_video"
                  label="Hero background video"
                  currentUrl={heroVideo?.image_url}
                  currentId={heroVideo?.id}
                  onSaved={handleHeroVideoSaved}
                  accept="video/mp4,video/webm,video/quicktime"
                  isVideo
                  hint="mp4 / webm / mov · max 200MB"
                  readOnly={!canEdit}
                  embedded
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <SectionHeader
          title="Seasonal promo banner"
          description="Homepage promo strip — copy, CTA, validity, and side image."
        />
        <div className="space-y-0">
          <CmsBilingualScalarGroup section="promo" enKey="tag" kmKey="tag_km" label="Promo tag" grouped={grouped} onSaved={onReload} />
          <CmsBilingualScalarGroup section="promo" enKey="title" kmKey="title_km" label="Promo headline" grouped={grouped} onSaved={onReload} />
          <CmsBilingualScalarGroup
            section="promo"
            enKey="description"
            kmKey="description_km"
            label="Promo description"
            grouped={grouped}
            onSaved={onReload}
            textarea
            rows={4}
          />
          <CmsBilingualScalarGroup section="promo" enKey="cta_label" kmKey="cta_label_km" label="CTA button" grouped={grouped} onSaved={onReload} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 py-6 border-b border-gray-200 dark:border-gray-700">
            <CmsScalarField
              section="promo"
              fieldKey="valid_until"
              label="Validity note (English)"
              grouped={grouped}
              onSaved={onReload}
              placeholder="Valid for stays through December 2026."
              langTag="EN"
              embedded
            />
            <CmsScalarField
              section="promo"
              fieldKey="valid_until_km"
              label="Validity note (Khmer)"
              grouped={grouped}
              onSaved={onReload}
              langTag="🇰🇭 KM"
              embedded
            />
          </div>
          <CmsScalarField
            section="promo"
            fieldKey="cta_path"
            label="CTA link path"
            grouped={grouped}
            onSaved={onReload}
            placeholder="/booking"
          />
          <CmsMediaUpload
            section="promo"
            fieldKey="image"
            label="Promo side image"
            currentUrl={promoImage?.image_url}
            currentId={promoImage?.id}
            onSaved={onReload}
          />
        </div>
      </section>
    </div>
  );
}

function DiningAmbianceSpaceSection({ grouped, onReload }) {
  const { sectionDivider } = useCmsTheme();

  return (
    <section className={`pt-10 mt-6 border-t ${sectionDivider}`}>
      <SectionHeader
        title="Ambiance — The Space (Dining page gallery)"
        description="Bilingual section copy and up to six masonry photos on the guest /dining page (below the live menu)."
      />
      <div className="flex flex-wrap justify-end mb-4">
        <Button
          type="default"
          size="middle"
          icon={<MdOpenInNew />}
          href={`${SITE_URL}/dining`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Preview on Dining page ↗
        </Button>
      </div>
      <CmsBilingualScalarGroup
        section="dining"
        enKey="space_eyebrow"
        kmKey="space_eyebrow_km"
        label="Section eyebrow"
        grouped={grouped}
        onSaved={onReload}
      />
      <CmsBilingualScalarGroup
        section="dining"
        enKey="space_title"
        kmKey="space_title_km"
        label="Section title"
        grouped={grouped}
        onSaved={onReload}
      />
      <CmsBilingualScalarGroup
        section="dining"
        enKey="space_subtitle"
        kmKey="space_subtitle_km"
        label="Section description"
        grouped={grouped}
        onSaved={onReload}
        textarea
        rows={3}
      />
      <Alert
        type="info"
        showIcon
        className="my-6"
        message="Recommended 6-photo masonry balance"
        description={
          <span>
            For a full grid on the guest site, aim for <strong>12 grid cells</strong> total — for example{" "}
            <strong>1 feature</strong> (4 cells) + <strong>3 wide</strong> (6 cells) + <strong>2 square</strong> (2
            cells). Too few photos or mismatched layouts can leave visible gaps in the collage.
          </span>
        }
      />
      <JsonListEditor
        variant="diningSpace"
        section="dining"
        fieldKey="space_gallery"
        maxItems={6}
        allowReorder
        defaultPresetItems={DINING_SPACE_DEFAULT_PRESET}
        grouped={grouped}
        onReload={onReload}
        title="Masonry photo gallery"
        description="Stored as dining / space_gallery — powers the Ambiance section on /dining."
        emptyHint="No gallery photos yet. Load the default six photos or add your own."
      />
    </section>
  );
}

function TrustTab({ grouped, onReload }) {
  return (
    <JsonListEditor
      variant="trust"
      section="trust_bar"
      grouped={grouped}
      onReload={onReload}
      title="Trust & excellence pillars"
      description="Shown on the homepage trust bar. Recommended: 4 items with icons Award, Shield, Clock, Waves."
      emptyHint="Add trust pillars to replace default i18n trust copy on the guest homepage."
    />
  );
}

function BrandHeritageTab({ grouped, onReload }) {
  const { sectionDivider } = useCmsTheme();
  const aboutHeroImage =
    getCmsRow(grouped, "about", "hero_image") || getCmsRow(grouped, "about", "image");

  return (
    <div className="space-y-10">
      <section>
        <SectionHeader
          title="About page hero"
          description="Badge, headline, and banner image for /about on the guest website."
        />
        <CmsBilingualScalarGroup section="about" enKey="hero_badge" kmKey="hero_badge_km" label="Hero badge" grouped={grouped} onSaved={onReload} />
        <CmsBilingualScalarGroup section="about" enKey="hero_title" kmKey="hero_title_km" label="Hero title" grouped={grouped} onSaved={onReload} />
        <CmsBilingualScalarGroup section="about" enKey="hero_subtitle" kmKey="hero_subtitle_km" label="Hero subtitle" grouped={grouped} onSaved={onReload} textarea />
        <CmsMediaUpload
          section="about"
          fieldKey="hero_image"
          label="About hero banner"
          currentUrl={aboutHeroImage?.image_url}
          currentId={aboutHeroImage?.id}
          onSaved={onReload}
          hint="jpeg / png / webp / gif · max 10MB — shown as the /about page hero background"
        />
      </section>

      <section>
        <SectionHeader title="Genesis story" />
        <CmsBilingualScalarGroup section="about" enKey="genesis_tag" kmKey="genesis_tag_km" label="Section tag" grouped={grouped} onSaved={onReload} />
        <CmsBilingualScalarGroup section="about" enKey="genesis_title" kmKey="genesis_title_km" label="Section title" grouped={grouped} onSaved={onReload} />
        <CmsBilingualScalarGroup section="about" enKey="p1" kmKey="p1_km" label="Paragraph 1" grouped={grouped} onSaved={onReload} textarea rows={4} />
        <CmsBilingualScalarGroup section="about" enKey="p2" kmKey="p2_km" label="Paragraph 2" grouped={grouped} onSaved={onReload} textarea rows={4} />
        <CmsBilingualScalarGroup section="about" enKey="p3" kmKey="p3_km" label="Paragraph 3" grouped={grouped} onSaved={onReload} textarea rows={4} />
      </section>

      <section>
        <SectionHeader
          title="Core values (3 cards)"
          description="Optional icon keys per card: leaf, heart, award, sparkles, shield, compass, feather."
        />
        {[1, 2, 3].map((n) => (
          <div key={n} className={`mb-6 pb-6 border-b last:border-0 ${sectionDivider}`}>
            <Typography.Text strong className="block mb-4">Value {n}</Typography.Text>
            <CmsScalarField
              section="about"
              fieldKey={`value${n}_icon`}
              label="Icon key"
              grouped={grouped}
              onSaved={onReload}
              placeholder="leaf · heart · award · sparkles · shield · compass · feather"
            />
            <CmsBilingualScalarGroup section="about" enKey={`value${n}_title`} kmKey={`value${n}_title_km`} label="Title" grouped={grouped} onSaved={onReload} />
            <CmsBilingualScalarGroup section="about" enKey={`value${n}_desc`} kmKey={`value${n}_desc_km`} label="Description" grouped={grouped} onSaved={onReload} textarea />
          </div>
        ))}
      </section>

      <section>
        <SectionHeader title="Closing quote" />
        <CmsBilingualScalarGroup section="about" enKey="quote_text" kmKey="quote_text_km" label="Quote" grouped={grouped} onSaved={onReload} textarea rows={3} />
        <CmsBilingualScalarGroup section="about" enKey="quote_author" kmKey="quote_author_km" label="Attribution" grouped={grouped} onSaved={onReload} />
      </section>
    </div>
  );
}

function BranchesListingTab({ grouped, onReload }) {
  const listingHero = getCmsRow(grouped, "branches", "hero_image");

  return (
    <div className="space-y-10">
      <section>
        <SectionHeader
          title="Locations page hero banner"
          description="Full-width cover at the top of /facilities only — not the thumbnail on each sanctuary card."
        />
        <CmsMediaUpload
          section="branches"
          fieldKey="hero_image"
          label="Facilities page cover image"
          currentUrl={listingHero?.image_url}
          currentId={listingHero?.id}
          onSaved={onReload}
          hint="Recommended 1920×800 · jpeg / png / webp · max 10MB"
        />
        <p className="text-xs text-stone-500 mt-3 max-w-3xl leading-relaxed">
          📌 <strong>ចំណាំ៖</strong> រូប Cover នៅលើ <strong>កាតសាខា</strong> (Sanctuary Cards) ក្នុងបញ្ជី និងរូបក្បាលទំព័រ Detail — កែនៅ{" "}
          <strong>Manage Resort → Sanctuary / Branch Editor → Cover image</strong>។
        </p>
      </section>
    </div>
  );
}

function ContactFooterTab({ grouped, onReload }) {
  const contactHeroImage = getCmsRow(grouped, "contact", "hero_image");
  const footerLogo = getCmsRow(grouped, "footer", "logo");
  const { sectionDivider } = useCmsTheme();

  return (
    <div className="space-y-10">
      <section>
        <SectionHeader
          title="Contact page hero banner"
          description="Full-width cover background at the top of /contact on the guest website."
        />
        <CmsMediaUpload
          section="contact"
          fieldKey="hero_image"
          label="Contact hero cover image"
          currentUrl={contactHeroImage?.image_url}
          currentId={contactHeroImage?.id}
          onSaved={onReload}
          hint="Recommended 1920×600 · jpeg / png / webp · max 10MB"
        />
      </section>

      <section>
        <SectionHeader title="Contact channels" />
        <CmsBilingualScalarGroup section="contact" enKey="phone_primary" kmKey="phone_primary_km" label="Primary phone label" grouped={grouped} onSaved={onReload} />
        <CmsScalarField section="contact" fieldKey="phone_primary_value" label="Primary phone number" grouped={grouped} onSaved={onReload} placeholder="+855 (0) 23 999 123" />
        <CmsScalarField section="contact" fieldKey="phone_secondary" label="Secondary phone" grouped={grouped} onSaved={onReload} />
        <CmsScalarField section="contact" fieldKey="email_primary" label="Primary email" grouped={grouped} onSaved={onReload} />
        <CmsScalarField section="contact" fieldKey="email_secondary" label="Secondary email" grouped={grouped} onSaved={onReload} />
        <CmsBilingualScalarGroup section="contact" enKey="address" kmKey="address_km" label="Mailing address" grouped={grouped} onSaved={onReload} textarea rows={2} />
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-6 py-6 border-b ${sectionDivider}`}>
          <CmsScalarField section="contact" fieldKey="hours_label" label="Hours label" grouped={grouped} onSaved={onReload} langTag="EN" embedded />
          <CmsScalarField section="contact" fieldKey="hours_label_km" label="Hours label" grouped={grouped} onSaved={onReload} langTag="🇰🇭 KM" embedded />
        </div>
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-6 py-6 border-b ${sectionDivider}`}>
          <CmsScalarField section="contact" fieldKey="hours_value" label="Hours value" grouped={grouped} onSaved={onReload} langTag="EN" embedded />
          <CmsScalarField section="contact" fieldKey="hours_value_km" label="Hours value" grouped={grouped} onSaved={onReload} langTag="🇰🇭 KM" embedded />
        </div>
      </section>

      <section>
        <SectionHeader title="Social links" />
        <CmsScalarField section="contact" fieldKey="facebook_url" label="Facebook URL" grouped={grouped} onSaved={onReload} />
        <CmsScalarField section="contact" fieldKey="telegram_url" label="Telegram URL" grouped={grouped} onSaved={onReload} />
        <CmsScalarField section="contact" fieldKey="instagram_url" label="Instagram URL" grouped={grouped} onSaved={onReload} />
      </section>

      <section>
        <SectionHeader title="Footer & brand" />
        <CmsMediaUpload
          section="footer"
          fieldKey="logo"
          label="Footer / navbar logo"
          currentUrl={footerLogo?.image_url}
          currentId={footerLogo?.id}
          onSaved={onReload}
        />
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-b ${sectionDivider}`}>
          <CmsScalarField section="footer" fieldKey="checkin" label="Check-in time" grouped={grouped} onSaved={onReload} placeholder="14:00" embedded />
          <CmsScalarField section="footer" fieldKey="checkout" label="Check-out time" grouped={grouped} onSaved={onReload} placeholder="12:00" embedded />
        </div>
        <CmsBilingualScalarGroup section="footer" enKey="copyright" kmKey="copyright_km" label="Copyright line" grouped={grouped} onSaved={onReload} />
      </section>
    </div>
  );
}

function cmsTabLabel({ label, icon: Icon, route }) {
  const routeBadge = route || "/";
  return (
    <span className="inline-flex items-center gap-2 py-0.5">
      <Icon className="text-base opacity-80 shrink-0" aria-hidden />
      <span className="whitespace-nowrap">{label}</span>
      <span className="cms-tab-route-badge hidden md:inline font-mono text-[10px] font-medium opacity-60">
        {routeBadge}
      </span>
    </span>
  );
}

/**
 * CMS tab panels for the Solara guest site (hero, trust, activities, etc.).
 */
export default function ResortWebContentEditor({ activeTab, onActiveTabChange }) {
  const { panel } = useCmsTheme();
  const [content, setContent] = useState({});
  const [loading, setLoading] = useState(true);
  const [internalTab, setInternalTab] = useState("hero");

  const tabKey = activeTab ?? internalTab;
  const setTabKey = onActiveTabChange ?? setInternalTab;

  const load = useCallback(() => {
    setLoading(true);
    request("admin/website-content", "get")
      .then((res) => {
        if (res?.data) setContent(res.data);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tabPanels = useMemo(
    () => ({
      hero: <HeroPromoTab grouped={content} onReload={load} />,
      trust: <TrustTab grouped={content} onReload={load} />,
      activities: (
        <div className="space-y-4">
          <Alert
            type="info"
            showIcon
            message={
              <span className="inline-flex items-center gap-2 flex-wrap">
                <Tag color="blue" className="!m-0">Synced</Tag>
                Activities are synchronized with Activities Catalog (Schedules & Rates).
              </span>
            }
            description={
              <span>
                Saving here writes the same <code>activities / items</code> list used by{" "}
                <Link to="/manager/solara-activities" className="font-semibold underline">
                  Activities Catalog (Schedules & Rates)
                </Link>
                . Required schema: id, title, title_km, category, image, duration, price.
              </span>
            }
          />
          <JsonListEditor
            variant="activities"
            section="activities"
            grouped={content}
            onReload={load}
            title="Guest experiences"
            description="Stored as activities / items — powers homepage preview and /activities when the guest site is wired to CMS."
            emptyHint="No activities yet. Add experiences for the Solara guest website."
          />
        </div>
      ),
      services: (
        <JsonListEditor
          variant="services"
          section="services"
          grouped={content}
          onReload={load}
          title="Sanctuary services"
          description="Stored as services / items JSON."
          emptyHint="Add services to show on the guest homepage services section."
        />
      ),
      dining: (
        <div className="space-y-4">
          <Alert
            type="warning"
            showIcon
            message="Venue showcase cards"
            description={
              <span>
                This section configures Venue Showcase Cards. To update kitchen food items and restaurant menus, please visit{" "}
                <Link to="/restaurant/menu" className="font-semibold underline">
                  Restaurant Menu Management
                </Link>
                .
              </span>
            }
          />
          <JsonListEditor
            variant="dining"
            section="dining"
            grouped={content}
            onReload={load}
            title="Restaurants & lounges"
            description="Homepage and dining-page venue cards only — not the kitchen POS menu."
            emptyHint="Add dining venues for the homepage dining cards."
          />
          <DiningAmbianceSpaceSection grouped={content} onReload={load} />
        </div>
      ),
      about: <BrandHeritageTab grouped={content} onReload={load} />,
      contact: <ContactFooterTab grouped={content} onReload={load} />,
      navigation: <NavigationMenuTab grouped={content} onReload={load} />,
      auth: <AuthPortalTab grouped={content} onReload={load} />,
      branches: <BranchesListingTab grouped={content} onReload={load} />,
    }),
    [content, load]
  );

  const tabItems = useMemo(
    () =>
      CMS_TAB_META.map((meta) => ({
        key: meta.key,
        label: cmsTabLabel({ label: meta.label, icon: meta.icon, route: meta.route }),
        children: (
          <>
            <GuestLocationHint meta={meta} />
            {tabPanels[meta.key]}
          </>
        ),
      })),
    [tabPanels]
  );

  return (
    <Spin spinning={loading}>
      <div className={`w-full ${panel} p-6 lg:p-8`}>
        <Tabs
          activeKey={tabKey}
          onChange={setTabKey}
          items={tabItems}
          type="line"
          className="cms-tabs cms-tabs-line"
          size="large"
          tabBarGutter={28}
        />
      </div>
    </Spin>
  );
}
