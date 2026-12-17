import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Input,
  InputNumber,
  Select,
  Spin,
  Upload,
  message,
  Typography,
  Tag,
  Radio,
  Switch,
} from "antd";
import { MdClose, MdOpenInNew, MdUpload } from "react-icons/md";
import { request } from "../../util/request";
import { asList } from "../../util/asList";
import { refreshCatalogAfterMutation } from "../../store/CatalogStore";
import { useBranchStore } from "../../store/useBranchStore";
import { useCmsTheme } from "../../components/cms/cmsTheme";
import {
  BRANCH_LUXURY_AMENITY_PRESETS,
  normalizeAmenityList,
} from "../../constants/branchEditorAmenities";
import { BRANCH_REGION_GROUP_OPTIONS } from "../../constants/branchRegionGroups";
import { SITE_URL } from "./ResortWebContentEditor";
import AdminLeafletPicker from "../../components/maps/AdminLeafletPicker";
import {
  coordsFromBranchRecord,
  validateLatitude,
  validateLongitude,
  parseAndResolveGoogleUrl,
  normalizeLatLngPair,
} from "../../util/geoCoordinates";

const { TextArea } = Input;

function branchToForm(branch) {
  if (!branch) {
    return {
      name: "",
      name_km: "",
      tagline: "",
      tagline_km: "",
      description: "",
      description_km: "",
      phone: "",
      email: "",
      manager_name: "",
      stars: 5,
      city: "",
      slug: "",
      region_group: "coastal",
      latitude: "",
      longitude: "",
      google_maps_url: "",
      arrival_guide: "",
      arrival_guide_km: "",
      display_order: 0,
      checkin_time: "14:00",
      checkout_time: "12:00",
      hero_video_url: "",
      hero_media_type: "image",
      amenities: [],
      dining_showcase_enabled: true,
      dining_showcase_default_tab: "food",
    };
  }
  const showcaseConfig =
    branch.dining_showcase_config && typeof branch.dining_showcase_config === "object"
      ? branch.dining_showcase_config
      : {};
  return {
    name: branch.name ?? "",
    name_km: branch.name_km ?? "",
    tagline: branch.tagline ?? "",
    tagline_km: branch.tagline_km ?? "",
    description: branch.description ?? "",
    description_km: branch.description_km ?? "",
    phone: branch.phone ?? "",
    email: branch.email ?? "",
    manager_name: branch.manager_name ?? "",
    stars: Number(branch.stars) || 5,
    city: branch.city ?? "",
    slug: branch.slug ?? "",
    region_group: branch.region_group || "coastal",
    ...coordsFromBranchRecord(branch.latitude, branch.longitude),
    google_maps_url: branch.google_maps_url ?? "",
    arrival_guide: branch.arrival_guide ?? "",
    arrival_guide_km: branch.arrival_guide_km ?? "",
    display_order: Number(branch.display_order) || 0,
    checkin_time: branch.checkin_time || "14:00",
    checkout_time: branch.checkout_time || "12:00",
    hero_video_url: branch.hero_video_url ?? "",
    hero_media_type: branch.hero_media_type === "video" ? "video" : "image",
    amenities: normalizeAmenityList(branch.amenities),
    dining_showcase_enabled: branch.dining_showcase_enabled !== false,
    dining_showcase_default_tab: showcaseConfig.default_tab === "drink" ? "drink" : "food",
  };
}

function mediaCacheBuster(url, updatedAt) {
  if (!url || String(url).startsWith("blob:")) return url || "";
  const ts = updatedAt ? new Date(updatedAt).getTime() : "";
  if (!ts || !Number.isFinite(ts)) return url;
  const sep = String(url).includes("?") ? "&" : "?";
  return `${url}${sep}v=${ts}`;
}

function galleryEntriesFromBranch(branch) {
  if (!branch) return [];
  const paths = Array.isArray(branch.gallery_images) ? branch.gallery_images : [];
  const urls = Array.isArray(branch.gallery_image_urls) ? branch.gallery_image_urls : [];
  if (paths.length > 0) {
    return paths.map((path, index) => ({
      path,
      url: urls[index] || urls.find((u) => u?.includes(path?.split("/").pop())) || path,
    }));
  }
  return urls.map((url, index) => ({ path: `url-${index}`, url }));
}

function SectionCard({ title, description, children }) {
  const { panel, title: titleCls, pageMuted, sectionDivider } = useCmsTheme();
  return (
    <section className={`${panel} p-5 sm:p-6 lg:p-8 mb-6`}>
      <div className={`pb-4 mb-6 border-b ${sectionDivider}`}>
        <Typography.Title level={5} className={`!mb-0 !font-semibold ${titleCls}`}>
          {title}
        </Typography.Title>
        {description ? (
          <p className={`text-xs mt-1.5 max-w-3xl ${pageMuted}`}>{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function BilingualRow({ labelEn, labelKm, childrenEn, childrenKm }) {
  const { label } = useCmsTheme();
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-5">
      <div>
        <label className={`block text-xs font-semibold mb-1.5 ${label}`}>{labelEn}</label>
        {childrenEn}
      </div>
      <div>
        <label className={`block text-xs font-semibold mb-1.5 ${label}`}>{labelKm}</label>
        {childrenKm}
      </div>
    </div>
  );
}

function AmenityChipField({ value, onChange, dark }) {
  const selected = normalizeAmenityList(value);
  const toggle = (label) => {
    const next = selected.includes(label)
      ? selected.filter((a) => a !== label)
      : [...selected, label];
    onChange(next);
  };
  const chipCls = (active) =>
    `px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
      active
        ? dark
          ? "bg-[#FF6B00]/20 border-[#FF6B00]/50 text-orange-300"
          : "bg-[#FFF3E8] border-[#FF6B00]/40 text-[#102A43]"
        : dark
          ? "border-gray-600 text-gray-400 hover:border-gray-500"
          : "border-[#D9E2EC] text-[#486581] hover:border-[#FF6B00]/30"
    }`;

  return (
    <div className="flex flex-wrap gap-2">
      {BRANCH_LUXURY_AMENITY_PRESETS.map((label) => (
        <button key={label} type="button" onClick={() => toggle(label)} className={chipCls(selected.includes(label))}>
          {label}
        </button>
      ))}
    </div>
  );
}

function MediaPreview({ url, isVideo, emptyLabel, className = "" }) {
  const { mediaPreview, pageMuted } = useCmsTheme();
  return (
    <div
      className={`relative rounded-xl overflow-hidden border flex items-center justify-center min-h-[140px] ${mediaPreview} ${className}`}
    >
      {url ? (
        isVideo ? (
          <video src={url} className="w-full max-h-48 object-cover" controls muted />
        ) : (
          <img src={url} alt="" className="w-full max-h-48 object-cover" />
        )
      ) : (
        <span className={`text-xs py-8 ${pageMuted}`}>{emptyLabel}</span>
      )}
    </div>
  );
}

export default function Branch_Editor({ initialBranchId = null }) {
  const { dark, inputClass, label, pageMuted, title: titleCls, panel } = useCmsTheme();

  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(null);
  const [branchRecord, setBranchRecord] = useState(null);
  const [form, setForm] = useState(() => branchToForm(null));
  const [galleryEntries, setGalleryEntries] = useState([]);
  const [pendingGallery, setPendingGallery] = useState([]);

  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [coverMarkedRemoved, setCoverMarkedRemoved] = useState(false);
  const [heroVideoFile, setHeroVideoFile] = useState(null);
  const [heroVideoPreview, setHeroVideoPreview] = useState("");
  const [heroVideoMarkedRemoved, setHeroVideoMarkedRemoved] = useState(false);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingBranch, setLoadingBranch] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resolvingGeoUrl, setResolvingGeoUrl] = useState(false);

  const applyBranch = useCallback((branch) => {
    setBranchRecord(branch);
    setForm(branchToForm(branch));
    setGalleryEntries(galleryEntriesFromBranch(branch));
    setPendingGallery([]);
    setCoverFile(null);
    setHeroVideoFile(null);
    setCoverMarkedRemoved(false);
    setHeroVideoMarkedRemoved(false);
    setCoverPreview(mediaCacheBuster(branch?.cover_image_url, branch?.updated_at) || "");
    setHeroVideoPreview(mediaCacheBuster(branch?.hero_video_url, branch?.updated_at) || "");
  }, []);

  const loadBranches = useCallback(() => {
    setLoadingList(true);
    request("admin/branches?per_page=50", "get")
      .then((res) => {
        const list = asList(res?.data ?? res);
        setBranches(list);
        if (list.length > 0) {
          setBranchId((prev) => prev ?? list[0].id);
        }
      })
      .catch(() => message.error("Unable to load branches"))
      .finally(() => setLoadingList(false));
  }, []);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    if (initialBranchId) setBranchId(initialBranchId);
  }, [initialBranchId]);

  useEffect(() => {
    if (!branchId) return;
    setLoadingBranch(true);
    request(`admin/branches/${branchId}`, "get")
      .then((res) => {
        const row = res?.data ?? res;
        if (row?.errors) {
          message.error(row.errors.message || "Unable to load branch");
          return;
        }
        applyBranch(row);
      })
      .catch(() => message.error("Unable to load branch details"))
      .finally(() => setLoadingBranch(false));
  }, [branchId, applyBranch]);

  const branchOptions = useMemo(
    () =>
      branches.map((b) => ({
        value: b.id,
        label: b.city ? `${b.name} · ${b.city}` : b.name,
      })),
    [branches]
  );

  const previewUrl = useMemo(() => {
    const slug = (branchRecord?.slug || form.slug || "").trim();
    const routeKey = slug || (branchRecord?.id != null ? String(branchRecord.id) : "");
    if (!routeKey) return "";
    const versionTag = branchRecord?.updated_at
      ? new Date(branchRecord.updated_at).getTime()
      : "";
    const base = `${SITE_URL}/facilities/${encodeURIComponent(routeKey)}`;
    if (!versionTag || !Number.isFinite(versionTag)) return base;
    return `${base}?v=${versionTag}`;
  }, [SITE_URL, branchRecord?.slug, branchRecord?.id, branchRecord?.updated_at, form.slug]);

  const setField = (key) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: value }));
  };

  const handleGoogleMapsUrlChange = async (e) => {
    const url = e.target.value.trim();
    setForm((f) => ({ ...f, google_maps_url: url }));
    if (!url) return;

    setResolvingGeoUrl(true);
    try {
      const extracted = await parseAndResolveGoogleUrl(url);
      if (!extracted) return;
      const { latitude, longitude } = normalizeLatLngPair(
        extracted.latitude,
        extracted.longitude
      );
      if (latitude == null || longitude == null) return;
      setForm((f) => ({
        ...f,
        google_maps_url: url,
        latitude,
        longitude,
      }));
      message.success(`Verified GPS: ${latitude}, ${longitude}`);
    } finally {
      setResolvingGeoUrl(false);
    }
  };

  const handleSave = async () => {
    if (!branchRecord?.id) return;
    if (!form.name.trim()) {
      message.warning("Branch name (English) is required.");
      return;
    }

    const latCheck = validateLatitude(form.latitude);
    const lngCheck = validateLongitude(form.longitude);
    if (!latCheck.ok) {
      message.error(latCheck.message);
      return;
    }
    if (!lngCheck.ok) {
      message.error(lngCheck.message);
      return;
    }
    if (latCheck.value == null || lngCheck.value == null) {
      message.warning(
        "GPS coordinates are required. Paste a Google Maps link or set the pin on the map."
      );
      return;
    }

    const videoReadyForDetail =
      Boolean(heroVideoFile) ||
      (!heroVideoMarkedRemoved &&
        Boolean(form.hero_video_url?.trim() || (branchRecord?.hero_video_url && heroVideoPreview)));
    if (form.hero_media_type === "video" && !videoReadyForDetail) {
      message.warning(
        "Detail page is set to Video cover — add a video URL or upload a video cover, or choose Cover image."
      );
      return;
    }

    const coverReadyForDetail =
      Boolean(coverFile) ||
      (!coverMarkedRemoved && Boolean(branchRecord?.cover_image_url || coverPreview));
    if (form.hero_media_type === "image" && !coverReadyForDetail) {
      message.warning("Detail page is set to Cover image — upload a cover image first.");
      return;
    }

    setSaving(true);
    const fd = new FormData();
    fd.append("name", form.name.trim());
    fd.append("name_km", form.name_km.trim());
    fd.append("tagline", form.tagline.trim());
    fd.append("tagline_km", form.tagline_km.trim());
    fd.append("description", form.description.trim());
    fd.append("description_km", form.description_km.trim());
    fd.append("phone", form.phone.trim());
    fd.append("email", form.email.trim());
    fd.append("manager_name", form.manager_name.trim());
    fd.append("checkin_time", form.checkin_time || "14:00");
    fd.append("checkout_time", form.checkout_time || "12:00");
    fd.append("hero_video_url", form.hero_video_url.trim());
    fd.append("hero_media_type", form.hero_media_type === "video" ? "video" : "image");
    fd.append("city", form.city.trim());
    fd.append("slug", form.slug.trim());
    fd.append("region_group", form.region_group || "coastal");
    fd.append("google_maps_url", form.google_maps_url.trim());
    fd.append("arrival_guide", form.arrival_guide.trim());
    fd.append("arrival_guide_km", form.arrival_guide_km.trim());
    fd.append("display_order", String(Number(form.display_order) || 0));
    if (form.stars != null && form.stars !== "") fd.append("stars", String(form.stars));
    if (latCheck.value != null) fd.append("latitude", String(latCheck.value));
    if (lngCheck.value != null) fd.append("longitude", String(lngCheck.value));

    normalizeAmenityList(form.amenities).forEach((item, index) => {
      fd.append(`amenities[${index}]`, item);
    });

    fd.append("dining_showcase_enabled", form.dining_showcase_enabled ? "1" : "0");
    fd.append("dining_showcase_config[tabs][0]", "food");
    fd.append("dining_showcase_config[tabs][1]", "drink");
    fd.append(
      "dining_showcase_config[default_tab]",
      form.dining_showcase_default_tab === "drink" ? "drink" : "food"
    );

    const keepPaths = galleryEntries
      .map((entry) => entry.path)
      .filter((path) => path && !String(path).startsWith("url-"));
    fd.append("gallery_keep", JSON.stringify(keepPaths));

    pendingGallery.forEach((file) => fd.append("gallery_images[]", file));
    if (coverFile) fd.append("cover_image", coverFile);
    else if (coverMarkedRemoved) fd.append("remove_cover_image", "1");
    if (heroVideoFile) fd.append("hero_video", heroVideoFile);
    else if (heroVideoMarkedRemoved) fd.append("remove_hero_video", "1");

    const res = await request(`admin/branches/${branchRecord.id}`, "put", fd);
    setSaving(false);

    if (res?.errors) {
      message.error(res.errors.message || "Failed to save branch");
      return;
    }

    message.success("Branch page updated");
    refreshCatalogAfterMutation();
    useBranchStore.getState().fetchBranches();
    const updated = res?.data ?? res;
    if (updated?.id) {
      applyBranch(updated);
    } else {
      request(`admin/branches/${branchRecord.id}`, "get").then((r) => applyBranch(r?.data ?? r));
    }
  };

  const removeGalleryEntry = (path) => {
    setGalleryEntries((rows) => rows.filter((r) => r.path !== path));
  };

  const hasCoverMedia = Boolean(coverPreview) && !coverMarkedRemoved;
  const hasVideoCoverMedia =
    !heroVideoMarkedRemoved &&
    (Boolean(heroVideoPreview) || Boolean(form.hero_video_url?.trim()) || Boolean(heroVideoFile));

  const handleRemoveCover = () => {
    if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
    setCoverFile(null);
    setCoverPreview("");
    setCoverMarkedRemoved(true);
  };

  const handleRemoveVideoCover = () => {
    if (heroVideoPreview?.startsWith("blob:")) URL.revokeObjectURL(heroVideoPreview);
    setHeroVideoFile(null);
    setHeroVideoPreview("");
    setHeroVideoMarkedRemoved(true);
    setForm((f) => ({ ...f, hero_video_url: "", hero_media_type: "image" }));
  };

  const detailHeroMode = form.hero_media_type === "video" ? "video" : "image";
  const heroPanelClass = (mode) => {
    const active = detailHeroMode === mode;
    if (active) {
      return dark
        ? `${panel} border-2 border-[#FF6B00]/60 ring-1 ring-[#FF6B00]/25 p-4 sm:p-5`
        : `${panel} border-2 border-[#FF6B00]/50 ring-1 ring-[#FF6B00]/20 bg-[#FFFBF7] p-4 sm:p-5`;
    }
    return dark
      ? `${panel} border border-gray-700 p-4 sm:p-5 opacity-95`
      : `${panel} border border-[#D9E2EC] p-4 sm:p-5`;
  };

  const pendingPreviewUrls = useMemo(
    () => pendingGallery.map((file) => URL.createObjectURL(file)),
    [pendingGallery]
  );

  useEffect(() => {
    return () => {
      pendingPreviewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pendingPreviewUrls]);

  if (loadingList && branches.length === 0) {
    return (
      <div className="flex justify-center py-24">
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1400px] mx-auto pb-16">
      {branchRecord && (
        <div
          className={`mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border px-4 py-3 ${
            dark ? "border-gray-700 bg-gray-800/60" : "border-[#D9E2EC] bg-white"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-sm font-medium ${pageMuted}`}>Operational status</span>
            <Tag color={branchRecord.status === "active" ? "success" : branchRecord.status === "maintenance" ? "warning" : "default"}>
              {(branchRecord.status || "inactive").replace(/^\w/, (c) => c.toUpperCase())}
            </Tag>
            <span className={`text-xs ${pageMuted}`}>
              Toggle active/inactive under Branches Management (operational), not in this CMS editor.
            </span>
          </div>
          <Link
            to="/resort/branch"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[#FF6B00] hover:underline"
          >
            Manage status in Branches →
          </Link>
        </div>
      )}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-8">
        <div className="min-w-0 space-y-1">
          <Typography.Title level={4} className={`!mb-0 ${titleCls}`}>
            Sanctuary / Branch Editor
          </Typography.Title>
          <p className={`text-sm m-0 ${pageMuted}`}>
            Visual content for each Solara location — hero media, bilingual story, amenities, and operations.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <Select
            showSearch
            optionFilterProp="label"
            className="min-w-[240px] sm:min-w-[280px]"
            placeholder="Select branch"
            loading={loadingList}
            value={branchId}
            options={branchOptions}
            onChange={setBranchId}
          />
          <Button
            type="default"
            icon={<MdOpenInNew />}
            href={previewUrl || undefined}
            disabled={!previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="!h-10 !font-semibold"
          >
            Preview Branch Page ↗
          </Button>
          <Button
            type="primary"
            loading={saving}
            onClick={handleSave}
            className="!h-10 !font-semibold !bg-[#FF6B00] hover:!bg-[#e05e00] !border-none"
          >
            Save branch page
          </Button>
        </div>
      </div>

      {loadingBranch ? (
        <div className="flex justify-center py-20">
          <Spin />
        </div>
      ) : (
        <>
          <SectionCard
            title="Branch detail page hero"
            description="Pick what guests see at the top of this branch’s detail page (/facilities/…). Facility cards always use the cover image."
          >
            <div className="mb-8 space-y-3">
              <label className={`block text-sm font-semibold ${titleCls}`}>
                Show on detail page as (ទម្រង់បង្ហាញក្បាលទំព័រ)
              </label>
              <Radio.Group
                optionType="button"
                buttonStyle="solid"
                className="flex flex-wrap gap-0"
                value={detailHeroMode}
                onChange={(e) => setForm((f) => ({ ...f, hero_media_type: e.target.value }))}
                options={[
                  { label: "Cover image", value: "image" },
                  { label: "Video cover", value: "video" },
                ]}
              />
              <p className={`text-[11px] max-w-3xl leading-relaxed m-0 ${pageMuted}`}>
                {detailHeroMode === "video"
                  ? "Guests see a muted looping video. The cover image is the poster and fallback on mobile."
                  : "Guests see the cover image as the full-width hero (no video playback)."}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className={`space-y-3 ${heroPanelClass("image")}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-sm font-semibold ${titleCls}`}>Cover image</span>
                  {detailHeroMode === "image" ? (
                    <Tag color="orange" className="!m-0 !text-[10px]">
                      Shown on detail page
                    </Tag>
                  ) : (
                    <Tag className="!m-0 !text-[10px]">Poster & cards only</Tag>
                  )}
                </div>
                <p className={`text-[11px] m-0 -mt-1 ${pageMuted}`}>
                  Facility grid thumbnails, hero still mode, and video poster.
                </p>
                <MediaPreview
                  url={hasCoverMedia ? coverPreview : ""}
                  emptyLabel="No cover uploaded"
                />
                <div className="flex flex-wrap gap-2">
                  <Upload
                    showUploadList={false}
                    accept="image/*"
                    beforeUpload={(file) => {
                      setCoverMarkedRemoved(false);
                      setCoverFile(file);
                      setCoverPreview(URL.createObjectURL(file));
                      return false;
                    }}
                  >
                    <Button size="small" icon={<MdUpload />}>
                      {hasCoverMedia ? "Change" : "Upload cover"}
                    </Button>
                  </Upload>
                  {hasCoverMedia ? (
                    <Button size="small" danger onClick={handleRemoveCover}>
                      Remove
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className={`space-y-3 ${heroPanelClass("video")}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-sm font-semibold ${titleCls}`}>Video cover</span>
                  {detailHeroMode === "video" ? (
                    <Tag color="orange" className="!m-0 !text-[10px]">
                      Shown on detail page
                    </Tag>
                  ) : (
                    <Tag className="!m-0 !text-[10px]">Stored, not shown until selected</Tag>
                  )}
                </div>
                <p className={`text-[11px] m-0 -mt-1 ${pageMuted}`}>
                  Choose “Video cover” above to play this on the detail hero. CDN URL or upload.
                </p>
                <MediaPreview
                  url={hasVideoCoverMedia ? heroVideoPreview : ""}
                  isVideo
                  emptyLabel="No video cover yet"
                />
                <Input
                  value={form.hero_video_url}
                  onChange={(e) => {
                    const value = e.target.value;
                    setForm((f) => ({ ...f, hero_video_url: value }));
                    if (value.trim()) {
                      setHeroVideoMarkedRemoved(false);
                      setHeroVideoPreview(value.trim());
                    } else if (!heroVideoFile) {
                      setHeroVideoPreview("");
                    }
                  }}
                  placeholder="https://… or leave empty when uploading a file"
                  className={inputClass}
                />
                <p className={`text-[11px] m-0 ${pageMuted}`}>
                  External stream or CDN link. Upload below to host on Solara storage.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Upload
                    showUploadList={false}
                    accept="video/mp4,video/webm,video/quicktime"
                    beforeUpload={(file) => {
                      setHeroVideoMarkedRemoved(false);
                      setHeroVideoFile(file);
                      setHeroVideoPreview(URL.createObjectURL(file));
                      setForm((f) => ({ ...f, hero_video_url: "", hero_media_type: "video" }));
                      return false;
                    }}
                  >
                    <Button size="small" icon={<MdUpload />}>
                      {hasVideoCoverMedia ? "Change" : "Upload video cover"}
                    </Button>
                  </Upload>
                  {hasVideoCoverMedia ? (
                    <Button size="small" danger onClick={handleRemoveVideoCover}>
                      Remove
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Photo gallery"
            description="Additional thumbnails for the branch detail page and photo lightbox."
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className={`text-sm font-semibold ${titleCls}`}>Gallery preview</span>
              <Upload
                multiple
                showUploadList={false}
                accept="image/*"
                beforeUpload={(file) => {
                  setPendingGallery((prev) => [...prev, file]);
                  return false;
                }}
              >
                <Button size="small" icon={<MdUpload />}>
                  Add gallery photos
                </Button>
              </Upload>
            </div>
            {galleryEntries.length === 0 && pendingGallery.length === 0 ? (
              <p className={`text-xs ${pageMuted}`}>No gallery images yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {galleryEntries.map((entry) => (
                  <div key={entry.path} className="relative group rounded-lg overflow-hidden border border-gray-200 dark:border-gray-600">
                    <img src={entry.url} alt="" className="w-full h-24 object-cover" />
                    <button
                      type="button"
                      onClick={() => removeGalleryEntry(entry.path)}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label="Remove image"
                    >
                      <MdClose size={14} />
                    </button>
                  </div>
                ))}
                {pendingPreviewUrls.map((url, index) => (
                  <div
                    key={`pending-${index}`}
                    className="relative rounded-lg overflow-hidden border border-dashed border-[#FF6B00]/40"
                  >
                    <img src={url} alt="" className="w-full h-24 object-cover" />
                    <span className="absolute bottom-0 inset-x-0 text-[10px] bg-black/50 text-white text-center py-0.5">
                      New
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Bilingual story" description="Guest-facing name, tagline, and long-form copy on the branch detail page.">
            <BilingualRow
              labelEn="Name (English)"
              labelKm="Name (Khmer)"
              childrenEn={
                <Input value={form.name} onChange={setField("name")} className={inputClass} />
              }
              childrenKm={
                <Input value={form.name_km} onChange={setField("name_km")} className={inputClass} />
              }
            />
            <BilingualRow
              labelEn="Tagline (English)"
              labelKm="Tagline (Khmer)"
              childrenEn={
                <Input value={form.tagline} onChange={setField("tagline")} className={inputClass} />
              }
              childrenKm={
                <Input value={form.tagline_km} onChange={setField("tagline_km")} className={inputClass} />
              }
            />
            <BilingualRow
              labelEn="Detailed description (English)"
              labelKm="Detailed description (Khmer)"
              childrenEn={
                <TextArea
                  value={form.description}
                  onChange={setField("description")}
                  rows={5}
                  className={inputClass}
                />
              }
              childrenKm={
                <TextArea
                  value={form.description_km}
                  onChange={setField("description_km")}
                  rows={5}
                  className={inputClass}
                />
              }
            />
          </SectionCard>

          <SectionCard title="Curated amenities" description="Highlight privileges shown on the guest branch page.">
            <AmenityChipField
              value={form.amenities}
              onChange={(list) => setForm((f) => ({ ...f, amenities: list }))}
              dark={dark}
            />
          </SectionCard>

          <SectionCard
            title="Dining Showcase Settings (ផ្ទាំងមុខម្ហូបពិសេស)"
            description="Control the dining teaser on the branch facility page and which tab opens first."
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
              <div>
                <p className={`text-sm font-semibold ${label}`}>Enable Showcase Teaser on Facility Page</p>
                <p className={`text-xs mt-1 ${pageMuted}`}>
                  When off, guests will not see the dining showcase block on this branch&apos;s detail page.
                </p>
              </div>
              <Switch
                checked={form.dining_showcase_enabled}
                onChange={(checked) => setForm((f) => ({ ...f, dining_showcase_enabled: checked }))}
                checkedChildren="On"
                unCheckedChildren="Off"
              />
            </div>
            <div>
              <label className={`block text-xs font-semibold mb-2 ${label}`}>Default View</label>
              <Radio.Group
                value={form.dining_showcase_default_tab}
                onChange={(e) => setForm((f) => ({ ...f, dining_showcase_default_tab: e.target.value }))}
                disabled={!form.dining_showcase_enabled}
              >
                <Radio.Button value="food">Food</Radio.Button>
                <Radio.Button value="drink">Drinks</Radio.Button>
              </Radio.Group>
            </div>
          </SectionCard>

          <SectionCard
            title="Geographic location & GPS"
            description="City, tourism region category, coordinates, Google Maps link, and arrival logistics for the guest catalog."
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-5">
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>City / Province</label>
                <Input
                  value={form.city}
                  onChange={setField("city")}
                  placeholder="e.g. Koh Rong, Siem Reap, Mondulkiri"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Region group</label>
                <Select
                  className="w-full"
                  value={form.region_group}
                  options={BRANCH_REGION_GROUP_OPTIONS}
                  onChange={(v) => setForm((f) => ({ ...f, region_group: v }))}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>URL slug</label>
                <Input value={form.slug} onChange={setField("slug")} placeholder="solara-mondulkiri" className={inputClass} />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Display order</label>
                <InputNumber
                  className={`w-full ${inputClass}`}
                  min={0}
                  max={9999}
                  value={form.display_order}
                  onChange={(v) => setForm((f) => ({ ...f, display_order: v ?? 0 }))}
                />
              </div>
            </div>
            <div className="mb-5">
              <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Google Maps link</label>
              <Input
                value={form.google_maps_url}
                onChange={handleGoogleMapsUrlChange}
                placeholder="https://maps.google.com/?q=... or maps.app.goo.gl short link"
                className={inputClass}
                disabled={resolvingGeoUrl}
              />
              <p className={`text-[11px] mt-1.5 ${pageMuted}`}>
                Paste a link to auto-extract GPS, or set the pin on the map below.
              </p>
            </div>
            <div className="mb-5">
              <AdminLeafletPicker
                value={{ latitude: form.latitude, longitude: form.longitude }}
                onChange={({ latitude, longitude }) =>
                  setForm((f) => ({
                    ...f,
                    latitude: latitude ?? f.latitude,
                    longitude: longitude ?? f.longitude,
                  }))
                }
              />
            </div>
            <BilingualRow
              labelEn="Arrival & transfer guide (English)"
              labelKm="Arrival & transfer guide (Khmer)"
              childrenEn={
                <TextArea
                  value={form.arrival_guide}
                  onChange={setField("arrival_guide")}
                  rows={3}
                  className={inputClass}
                />
              }
              childrenKm={
                <TextArea
                  value={form.arrival_guide_km}
                  onChange={setField("arrival_guide_km")}
                  rows={3}
                  className={inputClass}
                />
              }
            />
          </SectionCard>

          <SectionCard title="Operations & contacts" description="Check-in/out, contacts, leadership, and star rating.">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Check-in</label>
                <Input type="time" value={form.checkin_time} onChange={setField("checkin_time")} className={inputClass} />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Check-out</label>
                <Input type="time" value={form.checkout_time} onChange={setField("checkout_time")} className={inputClass} />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Star rating</label>
                <Select
                  value={form.stars}
                  className="w-full"
                  options={[5, 4, 3, 2, 1].map((n) => ({ value: n, label: `${n} stars` }))}
                  onChange={(v) => setForm((f) => ({ ...f, stars: v }))}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Phone</label>
                <Input value={form.phone} onChange={setField("phone")} className={inputClass} />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Email</label>
                <Input type="email" value={form.email} onChange={setField("email")} className={inputClass} />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${label}`}>General manager</label>
                <Input value={form.manager_name} onChange={setField("manager_name")} className={inputClass} />
              </div>
            </div>
          </SectionCard>

          <div className="flex justify-end">
            <Button
              type="primary"
              size="large"
              loading={saving}
              onClick={handleSave}
              className="!px-8 !font-semibold !bg-[#FF6B00] hover:!bg-[#e05e00] !border-none"
            >
              Save branch page
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
