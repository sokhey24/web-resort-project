import { useEffect, useState } from "react";
import {
  MdEdit,
  MdClose,
  MdAdd,
  MdAccountBalance,
  MdEmail,
  MdPhone,
  MdLocationOn,
  MdLanguage,
  MdOpenInNew,
  MdCategory,
  MdLocalOffer,
  MdHotel,
  MdPercent,
  MdCheckCircle,
  MdFreeBreakfast,
  MdPool,
  MdWifi,
  MdRestaurant,
  MdSpa,
  MdDirectionsCar,
  MdLocalParking,
  MdFitnessCenter,
  MdBeachAccess,
  MdLocalBar,
} from "react-icons/md";
import { Button, Spin } from "antd";
import { request } from "../../util/request";
import { useCatalogStore } from "../../store/CatalogStore";
import { useDarkMode } from "../../util/DarkModeContext";
import { formatMoney, formatPercent } from "../Room/roomHelpers";
import ResortCatalogPreview from "./ResortCatalogPreview";
import { resolveGuestSiteUrl } from "../../util/resolveGuestSiteUrl";
const RESORT_TYPES = ["Beachfront", "Riverside", "Island", "Mountain"];

const FACILITY_PRESETS = [
  { name: "Swimming Pool", icon: "fa-person-swimming" },
  { name: "Free Wi-Fi", icon: "fa-wifi" },
  { name: "Restaurant", icon: "fa-utensils" },
  { name: "Spa", icon: "fa-spa" },
  { name: "Airport Transfer", icon: "fa-van-shuttle" },
  { name: "Free Parking", icon: "fa-square-parking" },
  { name: "Fitness Center", icon: "fa-dumbbell" },
  { name: "Breakfast", icon: "fa-mug-saucer" },
  { name: "Beachfront", icon: "fa-umbrella-beach" },
  { name: "Bar", icon: "fa-martini-glass" },
];

function resortFormFromRecord(resort) {
  if (!resort) {
    return {
      name: "", slug: "", email: "", phone: "", address: "", city: "", country: "",
      website: "", description: "", status: "active",
      resort_type: "", stars: "4", promo_tag: "", tagline: "",
      free_cancellation: true, breakfast_options: true, featured: false,
    };
  }
  return {
    name: resort.name ?? "",
    slug: resort.slug ?? "",
    email: resort.email ?? "",
    phone: resort.phone ?? "",
    address: resort.address ?? "",
    city: resort.city ?? "",
    country: resort.country ?? "",
    website: resort.website ?? "",
    description: resort.description ?? "",
    status: resort.status ?? "active",
    resort_type: resort.resort_type ?? "",
    stars: String(resort.stars ?? 4),
    promo_tag: resort.promo_tag ?? "",
    tagline: resort.tagline ?? "",
    free_cancellation: resort.free_cancellation !== false && resort.free_cancellation !== 0,
    breakfast_options: resort.breakfast_options !== false && resort.breakfast_options !== 0,
    featured: !!resort.featured,
  };
}

async function syncResortFacilities(resortId, selectedNames, existing) {
  const names = [...selectedNames];
  const toRemove = (existing || []).filter((f) => !names.includes(f.name));
  const toAdd = names.filter((n) => !(existing || []).some((f) => f.name === n));
  for (const f of toRemove) {
    await request(`admin/facilities/${f.id}`, "delete");
  }
  for (const name of toAdd) {
    const preset = FACILITY_PRESETS.find((p) => p.name === name);
    await request("admin/facilities", "post", {
      resort_id: resortId,
      name,
      icon: preset?.icon ?? null,
      status: "active",
    });
  }
}

const INIT = resortFormFromRecord(null);

const FACILITY_ICON_BY_NAME = {
  "Swimming Pool": MdPool,
  "Free Wi-Fi": MdWifi,
  Restaurant: MdRestaurant,
  Spa: MdSpa,
  "Luxury Spa": MdSpa,
  "Airport Transfer": MdDirectionsCar,
  "Free Parking": MdLocalParking,
  "Fitness Center": MdFitnessCenter,
  Breakfast: MdFreeBreakfast,
  Beachfront: MdBeachAccess,
  Bar: MdLocalBar,
  "Cocktail Bar": MdLocalBar,
};

function brandTokens(dark) {
  return {
    surface: dark ? "bg-gray-800" : "bg-white",
    border: dark ? "border-gray-700" : "border-[#D9E2EC]",
    text: dark ? "text-gray-100" : "text-[#102A43]",
    muted: dark ? "text-gray-400" : "text-[#829AB1]",
    pageBg: dark ? "bg-gray-900" : "bg-[#F5F8FC]",
  };
}

function BrandLogo({ name, logoUrl, dark, className = "w-20 h-20" }) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={name}
        className={`${className} rounded-2xl object-cover shrink-0 border-4 border-white dark:border-gray-800 shadow-xl`}
      />
    );
  }
  const initials = name?.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() ?? "SR";
  return (
    <div
      className={`${className} rounded-2xl flex items-center justify-center text-white font-bold text-lg shrink-0 border-4 border-white dark:border-gray-800 shadow-xl ${
        dark ? "bg-[#1a3a5c]" : "bg-[#FF6B00]"
      }`}
    >
      {initials}
    </div>
  );
}

function BentoCard({ title, children, className = "", tokens }) {
  return (
    <section
      className={`rounded-2xl border p-5 sm:p-6 shadow-sm ${tokens.surface} ${tokens.border} ${className}`}
    >
      {title && (
        <h3 className={`text-sm font-semibold uppercase tracking-wide mb-4 ${tokens.muted}`}>
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}

function ContactLine({ icon: Icon, label, children, tokens }) {
  return (
    <div className="flex gap-3 items-start">
      <span
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          tokens.muted
        } ${tokens.surface} border ${tokens.border}`}
      >
        <Icon className="text-lg text-[#FF6B00]" />
      </span>
      <div className="min-w-0">
        <p className={`text-[11px] font-semibold uppercase tracking-wide ${tokens.muted}`}>{label}</p>
        <div className={`text-sm mt-0.5 ${tokens.text}`}>{children}</div>
      </div>
    </div>
  );
}

function StatRow({ icon: Icon, label, value, tokens }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-dashed border-gray-200 dark:border-gray-700">
      <span className={`inline-flex items-center gap-2 text-sm ${tokens.muted}`}>
        <Icon className="text-[#FF6B00]" size={18} />
        {label}
      </span>
      <span className={`text-sm font-semibold text-right ${tokens.text}`}>{value}</span>
    </div>
  );
}

function facilityIconFor(name) {
  return FACILITY_ICON_BY_NAME[name] ?? MdCheckCircle;
}

function resolveFacilities(resort) {
  const fromApi = Array.isArray(resort?.facilities) ? resort.facilities : [];
  return fromApi
    .map((f) => (typeof f === "string" ? { name: f } : f))
    .filter((f) => f?.name);
}

function discountPercent(resort) {
  const pct =
    Number(resort?.discount_percent) ||
    Number(resort?.price_from_discount_percent) ||
    0;
  return pct > 0 ? pct : 0;
}

function ResortModal({ resort, onClose, onSaved, dark }) {
  const isEdit = !!resort;
  const [form, setForm] = useState(isEdit ? resortFormFromRecord(resort) : INIT);
  const [logoFile,    setLogoFile]    = useState(null);
  const [logoPreview, setLogoPreview] = useState(resort?.logo_url ?? null);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(resort?.cover_image_url ?? null);
  const [facilityNames, setFacilityNames] = useState([]);
  const [existingFacilities, setExistingFacilities] = useState([]);
  const [errs,   setErrs]   = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isEdit || !resort?.id) return;
    request("admin/facilities", "get").then((res) => {
      const list = Array.isArray(res) ? res : res?.data ?? [];
      const mine = list.filter((f) => Number(f.resort_id) === Number(resort.id));
      setExistingFacilities(mine);
      setFacilityNames(mine.map((f) => f.name));
    });
  }, [isEdit, resort?.id]);

  const validate = () => {
    const e = {};
    if (!form.name.trim())    e.name    = "Name is required.";
    if (!isEdit && !form.slug.trim()) e.slug = "Slug is required.";
    if (!form.email.trim())   e.email   = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = "Invalid email.";
    if (!form.phone.trim())   e.phone   = "Phone is required.";
    if (!form.address.trim()) e.address = "Address is required.";
    if (!form.city.trim())    e.city    = "City is required.";
    if (!form.country.trim()) e.country = "Country is required.";
    setErrs(e);
    return !Object.keys(e).length;
  };

  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleCoverChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const toggleFacility = (name) => {
    setFacilityNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const previewFacilities = facilityNames.map((name) => ({ name }));

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (typeof v === "boolean") fd.append(k, v ? "1" : "0");
      else if (v !== "") fd.append(k, v);
    });
    if (logoFile) fd.append("logo", logoFile);
    if (coverFile) fd.append("cover_image", coverFile);
    let res;
    if (isEdit) {
      res = await request("admin/resort-profile", "put", fd);
    } else {
      res = await request("admin/resorts", "post", fd);
    }
    if (!res?.errors) {
      const resortId = res?.data?.id ?? res?.resort?.id ?? resort?.id;
      if (resortId) {
        await syncResortFacilities(resortId, facilityNames, existingFacilities);
      }
      setSaving(false);
      onSaved();
      onClose();
    } else {
      setSaving(false);
      setErrs({ _: res.errors.message ?? "Failed to save." });
    }
  };

  const set = (key) => (e) => {
    const val = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm(f => ({ ...f, [key]: val }));
    setErrs(p => ({ ...p, [key]: undefined }));
  };

  const inputCls = (key) => `w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
    errs[key] ? "border-red-400 focus:ring-red-400/40" : "focus:ring-[#FF6B00]/30 " + (dark ? "border-gray-600" : "border-[#D9E2EC]")
  } ${dark ? "bg-gray-700 text-gray-100 placeholder-[#829AB1]" : "bg-white text-[#102A43]"}`;
  const labelCls = `block text-[14px] font-semibold mb-1 ${dark ? "text-gray-300" : "text-[#486581]"}`;
  const errMsg   = (key) => errs[key] && <p className="mt-1 text-xs text-red-500">{errs[key]}</p>;

  const fields = [
    { key: "name",        label: "Resort Name", req: true },
    ...(!isEdit ? [{ key: "slug", label: "Slug", req: true }] : []),
    { key: "email",       label: "Email",       req: true },
    { key: "phone",       label: "Phone",       req: true },
    { key: "address",     label: "Address",     req: true },
    { key: "city",        label: "City",        req: true },
    { key: "country",     label: "Country",     req: true },
    { key: "website",     label: "Website",     req: false },
    { key: "description", label: "Description", req: false, area: true },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4  ">
      <div className={`rounded-xl shadow-2xl w-full max-w-5xl p-6 max-h-[90vh] overflow-y-auto m-25 mt-20 ${dark ? "bg-gray-800 border border-gray-700" : "bg-white"}`}>
        <div className="flex items-center justify-between ">
          <h3 className={`text-base font-semibold flex items-center gap-2 ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
            <MdAccountBalance className="text-blue-500" /> {isEdit ? "Edit Resort Profile" : "Add Resort"}
          </h3>
          <Button onClick={onClose} className={dark ? "text-[#829AB1] hover:text-gray-200" : "text-[#829AB1] hover:text-[#486581]"}>
            <MdClose size={14} />
          </Button>
        </div>

        {errs._ && <p className="mb-3 text-xs text-red-500 bg-red-50 border border-red-200 rounded px-3 py-2">{errs._}</p>}

        <div className="grid lg:grid-cols-2 gap-6 mt-4">
          <div className="space-y-4">
            <p className={`text-xs font-semibold uppercase tracking-wide ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
              Contact &amp; admin
            </p>
            <div className="grid grid-cols-2 gap-4">
              {fields.map(({ key, label, req, area }) => (
                <div key={key} className={area ? "col-span-2" : ""}>
                  <label className={labelCls}>{label} {req && <span className="text-red-500">*</span>}</label>
                  {area ? (
                    <textarea rows={3} value={form[key]} onChange={set(key)} className={inputCls(key)} placeholder={label} />
                  ) : (
                    <input type="text" value={form[key]} onChange={set(key)} className={inputCls(key)} placeholder={label} />
                  )}
                  {errMsg(key)}
                </div>
              ))}
              <div>
                <label className={labelCls}>Logo</label>
                {logoPreview && (
                  <img src={logoPreview} alt="preview" className="w-16 h-16 rounded-lg object-cover mb-2 border border-[#D9E2EC]" />
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/jpg,image/gif,image/svg+xml"
                  onChange={handleLogoChange}
                  className={`w-full text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium cursor-pointer ${
                    dark
                      ? "text-gray-300 file:bg-blue-900/40 file:text-blue-400 hover:file:bg-blue-900/70"
                      : "text-[#486581] file:bg-[#FF6B00]/10 file:text-[#102A43] hover:file:bg-[#FF6B00]/20"
                  }`}
                />
              </div>
              <div>
                <label className={labelCls}>Status <span className="text-red-500">*</span></label>
                <select value={form.status} onChange={set("status")} className={inputCls("status")}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <p className={`text-xs font-semibold uppercase tracking-wide pt-2 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
              Guest search card
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Resort type</label>
                <select value={form.resort_type} onChange={set("resort_type")} className={inputCls("resort_type")}>
                  <option value="">— Select —</option>
                  {RESORT_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Star rating (1–5)</label>
                <select value={form.stars} onChange={set("stars")} className={inputCls("stars")}>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={String(n)}>{n} stars</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className={labelCls}>Promo badge</label>
                <input type="text" value={form.promo_tag} onChange={set("promo_tag")} className={inputCls("promo_tag")} placeholder="Stay 3, save 12% with STAY3" />
              </div>
              <div className="col-span-2">
                <label className={labelCls}>Tagline</label>
                <input type="text" value={form.tagline} onChange={set("tagline")} className={inputCls("tagline")} placeholder="Short line under the title on detail pages" />
              </div>
              <div className="col-span-2">
                <label className={labelCls}>Cover image (search card)</label>
                {coverPreview && (
                  <img src={coverPreview} alt="cover" className="w-full max-h-32 rounded-lg object-cover mb-2 border border-[#D9E2EC]" />
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/jpg,image/webp"
                  onChange={handleCoverChange}
                  className={`w-full text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium cursor-pointer ${
                    dark
                      ? "text-gray-300 file:bg-blue-900/40 file:text-blue-400 hover:file:bg-blue-900/70"
                      : "text-[#486581] file:bg-[#FF6B00]/10 file:text-[#102A43] hover:file:bg-[#FF6B00]/20"
                  }`}
                />
              </div>
              <label className={`flex items-center gap-2 text-sm col-span-2 ${dark ? "text-gray-300" : "text-[#486581]"}`}>
                <input type="checkbox" checked={form.free_cancellation} onChange={set("free_cancellation")} className="rounded" />
                Show “Free cancellation” on the card
              </label>
              <label className={`flex items-center gap-2 text-sm col-span-2 ${dark ? "text-gray-300" : "text-[#486581]"}`}>
                <input type="checkbox" checked={form.breakfast_options} onChange={set("breakfast_options")} className="rounded" />
                Show “Breakfast options” on the card
              </label>
              <label className={`flex items-center gap-2 text-sm col-span-2 ${dark ? "text-gray-300" : "text-[#486581]"}`}>
                <input type="checkbox" checked={form.featured} onChange={set("featured")} className="rounded" />
                Featured resort (home highlights)
              </label>
            </div>

            <div>
              <label className={labelCls}>Facilities (shown as chips on the card)</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {FACILITY_PRESETS.map((f) => {
                  const on = facilityNames.includes(f.name);
                  return (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => toggleFacility(f.name)}
                      className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                        on
                          ? "bg-blue-600 text-white border-blue-600"
                          : dark
                            ? "border-gray-600 text-gray-300 hover:bg-gray-700"
                            : "border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"
                      }`}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:sticky lg:top-0 self-start">
            <ResortCatalogPreview
              form={{ ...form, coverPreview }}
              resort={resort}
              facilities={previewFacilities}
              dark={dark}
            />
            <p className={`text-[11px] mt-2 ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>
              Rating, room types, and “from” price come from live reviews and rooms after you save.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <Button onClick={onClose} className={`px-4 py-2 text-sm rounded-lg border transition-colors ${dark ? "border-gray-600 text-gray-300 hover:bg-gray-700" : "border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"}`}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm rounded-[8px] bg-[#FF6B00] text-white hover:bg-[#e05e00] disabled:opacity-60 transition-colors">
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function ResortBrandProfile({ showPageHeader = true }) {
  const dark = useDarkMode();
  const tokens = brandTokens(dark);
  const [resort, setResort] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = () => {
    setLoading(true);
    request("admin/resort-profile", "get")
      .then((res) => {
        setResort(res?.data ?? null);
        setLoading(false);
      })
      .catch(() => {
        setResort(null);
        setLoading(false);
      });
  };

  const syncGlobalCatalog = () => {
    const store = useCatalogStore.getState();
    store.refreshResorts();
    store.refreshFacilities();
  };

  const onResortListChanged = () => {
    load();
    syncGlobalCatalog();
  };

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stars = Math.min(5, Math.max(1, Number(resort?.stars) || 5));
  const facilities = resort ? resolveFacilities(resort) : [];
  const pctOff = resort ? discountPercent(resort) : 0;
  const priceFrom = Number(resort?.price_from) || 0;
  const roomsTotal = resort?.rooms_count ?? resort?.available_rooms_count ?? 0;
  const isActive = resort?.status === "active";

  const openEdit = () => {
    if (resort) setEditing(resort);
  };

  return (
    <div
      className={`transition-colors duration-200 ${
        showPageHeader ? `min-h-full rounded-xl p-4 sm:p-6 ${tokens.pageBg}` : ""
      }`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      {showPageHeader && (
        <div className="mb-6">
          <h2 className={`text-[26px] font-bold flex items-center gap-2 ${tokens.text}`}>
            <MdAccountBalance className="text-[#FF6B00]" /> Resort Brand Profile
          </h2>
          <p className={`text-sm mt-1 ${tokens.muted}`}>
            Executive showcase of Solara&apos;s central brand identity, contacts, and guest-facing promises.
          </p>
        </div>
      )}

      {loading ? (
        <div
          className={`flex min-h-[320px] items-center justify-center rounded-2xl border ${tokens.surface} ${tokens.border}`}
        >
          <Spin size="large" tip="Loading brand profile…" />
        </div>
      ) : !resort ? (
        <div
          className={`rounded-2xl border p-10 sm:p-14 text-center shadow-sm ${tokens.surface} ${tokens.border}`}
        >
          <div
            className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${
              dark ? "bg-gray-700" : "bg-[#FF6B00]/10"
            }`}
          >
            <MdAccountBalance className="text-3xl text-[#FF6B00]" />
          </div>
          <h3 className={`text-xl font-bold font-serif ${tokens.text}`}>No brand profile yet</h3>
          <p className={`mt-2 text-sm max-w-md mx-auto ${tokens.muted}`}>
            Configure Solara&apos;s master logo, contact channels, and guest search card before publishing to the website.
          </p>
          <Button
            type="primary"
            size="large"
            icon={<MdAdd />}
            onClick={() => setCreating(true)}
            className="!mt-6 !h-11 !px-6 !font-semibold !bg-[#FF6B00] hover:!bg-[#e05e00] !border-none"
          >
            Create Initial Brand Profile
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Hero banner */}
          <div className={`relative overflow-hidden rounded-2xl border shadow-md ${tokens.border}`}>
            <div className="relative h-40 sm:h-52 md:h-56">
              {resort.cover_image_url ? (
                <img
                  src={resort.cover_image_url}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div
                  className={`absolute inset-0 ${
                    dark
                      ? "bg-gradient-to-br from-gray-800 via-[#1a3a5c] to-gray-900"
                      : "bg-gradient-to-br from-[#FFF3E8] via-[#FFE8D4] to-[#F5F8FC]"
                  }`}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/35 to-black/10" />
            </div>

            <div className="relative px-5 sm:px-8 pb-6 sm:pb-8 -mt-12 sm:-mt-14">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                  <BrandLogo name={resort.name} logoUrl={resort.logo_url} dark={dark} />
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1
                        className={`text-2xl sm:text-3xl font-bold font-serif truncate ${tokens.text} !text-white drop-shadow-sm`}
                      >
                        {resort.name}
                      </h1>
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                          isActive
                            ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                            : "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-emerald-400" : "bg-amber-400"}`} />
                        {isActive ? "Active Sanctuary" : "Inactive"}
                      </span>
                    </div>
                    <p className="text-amber-300/95 text-sm font-medium tracking-wide">
                      {"★".repeat(stars)}
                      <span className="text-white/90 ml-1.5">{stars}-Star Luxury Resort</span>
                    </p>
                    {resort.tagline && (
                      <p className="text-white/85 italic text-sm sm:text-base max-w-xl leading-relaxed">
                        {resort.tagline}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    type="primary"
                    size="large"
                    icon={<MdEdit />}
                    onClick={openEdit}
                    className="!h-11 !px-5 !font-semibold !bg-[#FF6B00] hover:!bg-[#e05e00] !border-none"
                  >
                    Edit Brand Profile
                  </Button>
                  <Button
                    size="large"
                    icon={<MdOpenInNew />}
                    href={resolveGuestSiteUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`!h-11 !px-5 !font-semibold ${
                      dark ? "!bg-gray-800 !text-gray-100 !border-gray-600" : "!bg-white/95 !text-[#102A43]"
                    }`}
                  >
                    Preview on Guest Web ↗
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Bento grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 auto-rows-min">
            <BentoCard title="Headquarters & Official Contacts" tokens={tokens} className="xl:col-span-1">
              <div className="space-y-4">
                <ContactLine icon={MdEmail} label="Central Email" tokens={tokens}>
                  <a href={`mailto:${resort.email}`} className="hover:text-[#FF6B00] break-all">
                    {resort.email || "—"}
                  </a>
                </ContactLine>
                <ContactLine icon={MdPhone} label="Official Hotline" tokens={tokens}>
                  {resort.phone || resort.central_phone || "—"}
                </ContactLine>
                <ContactLine icon={MdLocationOn} label="Address" tokens={tokens}>
                  <span className="block">
                    {[resort.address, resort.city, resort.country].filter(Boolean).join(", ") || "—"}
                  </span>
                </ContactLine>
                <ContactLine icon={MdLanguage} label="Official Website" tokens={tokens}>
                  {resort.website ? (
                    <a
                      href={resort.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#FF6B00] hover:underline break-all"
                    >
                      {resort.website}
                      <MdOpenInNew className="shrink-0" />
                    </a>
                  ) : (
                    "—"
                  )}
                </ContactLine>
              </div>
            </BentoCard>

            <BentoCard title="Commercial & Operational Snapshot" tokens={tokens} className="xl:col-span-1">
              <StatRow
                icon={MdCategory}
                label="Resort category"
                value={resort.resort_type || "—"}
                tokens={tokens}
              />
              <StatRow
                icon={MdLocalOffer}
                label="Promo campaign code"
                value={resort.promo_tag || "—"}
                tokens={tokens}
              />
              <StatRow
                icon={MdHotel}
                label="Starting rates"
                value={
                  priceFrom > 0 ? (
                    <span>
                      {formatMoney(Number(resort.price_from_original || priceFrom))}
                      {pctOff > 0 && (
                        <span className={`ml-2 text-xs font-normal ${tokens.muted}`}>
                          (from {formatMoney(priceFrom)} / night)
                        </span>
                      )}
                      {pctOff <= 0 && <span className={tokens.muted}> / night</span>}
                    </span>
                  ) : (
                    "Set after rooms are published"
                  )
                }
                tokens={tokens}
              />
              {pctOff > 0 && (
                <StatRow
                  icon={MdPercent}
                  label="Discount snapshot"
                  value={
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatPercent(pctOff)}% active
                    </span>
                  }
                  tokens={tokens}
                />
              )}
              <StatRow
                icon={MdHotel}
                label="Total accommodations"
                value={`${roomsTotal} villas & suites`}
                tokens={tokens}
              />
              <div className="flex flex-wrap gap-2 pt-3 mt-1">
                {resort.free_cancellation !== false && resort.free_cancellation !== 0 && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ${
                      dark
                        ? "bg-emerald-900/30 text-emerald-300 ring-emerald-700/50"
                        : "bg-emerald-50 text-emerald-800 ring-emerald-200"
                    }`}
                  >
                    <MdCheckCircle /> Free Cancellation Guaranteed
                  </span>
                )}
                {resort.breakfast_options !== false && resort.breakfast_options !== 0 && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ${
                      dark
                        ? "bg-amber-900/30 text-amber-200 ring-amber-700/50"
                        : "bg-amber-50 text-amber-900 ring-amber-200"
                    }`}
                  >
                    <MdFreeBreakfast /> Daily Breakfast Options
                  </span>
                )}
              </div>
            </BentoCard>

            <BentoCard
              title="Brand Philosophy & Story"
              tokens={tokens}
              className="lg:col-span-2 xl:col-span-3"
            >
              <p className={`text-sm sm:text-base leading-relaxed whitespace-pre-wrap ${tokens.text}`}>
                {resort.description?.trim()
                  ? resort.description
                  : "Add a rich brand narrative in Edit Brand Profile to tell guests what makes Solara unforgettable."}
              </p>
            </BentoCard>

            <BentoCard
              title="Core Brand Facilities & Privileges"
              tokens={tokens}
              className="lg:col-span-2 xl:col-span-3"
            >
              <div className="flex flex-wrap gap-2">
                {facilities.length === 0 ? (
                  <p className={`text-sm ${tokens.muted}`}>
                    No facilities selected yet — add them in Edit Brand Profile.
                  </p>
                ) : (
                  facilities.map((f) => {
                  const Icon = facilityIconFor(f.name);
                  return (
                    <span
                      key={f.id ?? f.name}
                      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                        tokens.border
                      } ${dark ? "bg-gray-700/50 text-gray-200" : "bg-[#F5F8FC] text-[#486581]"}`}
                    >
                      <Icon className="text-[#FF6B00]" size={18} />
                      {f.name}
                    </span>
                  );
                  })
                )}
              </div>
            </BentoCard>
          </div>
        </div>
      )}

      {(editing || creating) && (
        <ResortModal
          resort={editing}
          onClose={() => {
            setEditing(null);
            setCreating(false);
          }}
          onSaved={onResortListChanged}
          dark={dark}
        />
      )}
    </div>
  );
}
