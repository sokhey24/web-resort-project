import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Col, Empty, Form, Input, InputNumber, Modal, Row, Select, Spin, message } from "antd";
import { MdAdd, MdDelete, MdEdit, MdSearch, MdVisibility } from "react-icons/md";
import { request } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import usePermission from "../../util/usePermission";
import useRole from "../../util/useRole";
import ConfirmDialog from "../../components/ConfirmDialog";
import useCatalogData from "../../hooks/useCatalogData";
import { refreshCatalogAfterMutation } from "../../store/CatalogStore";
import { useBranchStore } from "../../store/useBranchStore";
import { RoomTypeAmenityChips } from "./RoomFeature.jsx";
import { DiscountPreview, PriceWithDiscount } from "./RoomPrice.jsx";
import ReviewPagination from "./reviews/ReviewPagination";
import {
  MAX_DISCOUNT_PERCENT,
  TYPE_STATUSES,
  TYPE_STATUS_STYLE,
  applyFormErrors,
  asList,
  formatPercent,
  GUEST_AMENITY_PRESETS,
  paginationFrom,
  roomActionClass,
} from "./roomHelpers";

function TypeStatusBadge({ status, dark }) {
  const s = TYPE_STATUS_STYLE[status] ?? TYPE_STATUS_STYLE.inactive;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 capitalize ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status || "Unknown"}
    </span>
  );
}

export default function RoomTypes() {
  const dark = useDarkMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkHandled = useRef(false);
  const { canAny } = usePermission();
  const { isAdmin } = useRole();
  const canCreate = isAdmin || canAny("admin.resorts.create", "resort.rooms.create");
  const canEdit = isAdmin || canAny("admin.resorts.update", "resort.rooms.update");
  const canDelete = isAdmin || canAny("admin.resorts.delete", "resort.rooms.delete");

  const [types, setTypes] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, rooms: 0, avg_price: 0 });
  const [meta, setMeta] = useState({ current: 1, last: 1, perPage: 10, total: 0, from: 0, to: 0 });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState();
  const [resortId, setResortId] = useState();
  const [branchId, setBranchId] = useState();
  const [sort, setSort] = useState("name");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { resorts, branches, facilities } = useCatalogData({ autoFetch: false });
  const globalBranchId = useBranchStore((s) => s.selectedBranchId);
  const primaryResortId = resorts[0]?.id;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [form] = Form.useForm();
  const watchResort = Form.useWatch("resort_id", form);
  const basePriceWatch = Form.useWatch("base_price", form);
  const discountWatch = Form.useWatch("discount_percent", form);

  const formBranches = watchResort
    ? branches.filter((b) => String(b.resort_id) === String(watchResort))
    : branches;
  const filterBranches = resortId
    ? branches.filter((b) => String(b.resort_id) === String(resortId))
    : branches;

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      setSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("per_page", String(perPage));
    params.set("sort", sort);
    if (search) params.set("search", search);
    if (status) params.set("status", status);
    if (resortId) params.set("resort_id", String(resortId));
    else if (primaryResortId) params.set("resort_id", String(primaryResortId));
    if (branchId) params.set("branch_id", String(branchId));
    return params.toString();
  }, [page, perPage, search, status, sort, resortId, branchId, primaryResortId]);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    return request(`admin/room-types?${query}`, "get").then((res) => {
      if (res?.errors) {
        setTypes([]);
        setError(res.errors.message ?? "Unable to load room types.");
      } else {
        setTypes(asList(res));
        setMeta(paginationFrom(res));
        if (res?.stats) setStats(res.stats);
      }
      setLoading(false);
    });
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    load().then(() => { if (cancelled) return; });
    return () => { cancelled = true; };
  }, [load]);

  useEffect(() => {
    if (deepLinkHandled.current) return;
    if (searchParams.get("create") !== "1") return;
    deepLinkHandled.current = true;
    const resortFromUrl = searchParams.get("resort_id");
    const branchFromUrl = searchParams.get("branch_id");
    if (resortFromUrl) setResortId(Number(resortFromUrl) || undefined);
    if (branchFromUrl) setBranchId(Number(branchFromUrl) || undefined);
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      status: "active",
      max_occupancy: 2,
      bed_count: 1,
      discount_percent: 0,
      amenities: [],
      breakfast_included: false,
      free_cancellation: true,
      ...(resortFromUrl ? { resort_id: Number(resortFromUrl) } : primaryResortId ? { resort_id: primaryResortId } : {}),
      ...(branchFromUrl ? { branch_id: Number(branchFromUrl) } : globalBranchId ? { branch_id: globalBranchId } : {}),
    });
    setFormOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, form, primaryResortId, globalBranchId]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      status: "active",
      max_occupancy: 2,
      bed_count: 1,
      discount_percent: 0,
      amenities: [],
      breakfast_included: false,
      free_cancellation: true,
      ...(primaryResortId ? { resort_id: primaryResortId } : {}),
      ...(globalBranchId ? { branch_id: globalBranchId } : {}),
    });
    setFormOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    form.setFieldsValue({
      resort_id: row.resort_id,
      branch_id: row.branch_id,
      name: row.name,
      description: row.description,
      base_price: row.base_price != null ? Number(row.base_price) : undefined,
      discount_percent: row.discount_percent != null ? Number(row.discount_percent) : 0,
      max_occupancy: row.max_occupancy,
      bed_count: row.bed_count,
      bed_type: row.bed_type,
      size_sqm: row.size_sqm != null ? Number(row.size_sqm) : undefined,
      status: row.status || "active",
      amenities: Array.isArray(row.amenities) ? row.amenities : [],
      breakfast_included: !!row.breakfast_included,
      free_cancellation: row.free_cancellation !== false,
    });
    setFormOpen(true);
  };

  const saveType = async () => {
    const values = await form.validateFields();
    const payload = {
      ...values,
      amenities: Array.isArray(values.amenities) ? values.amenities.filter(Boolean) : [],
      breakfast_included: values.breakfast_included === true,
      free_cancellation: values.free_cancellation !== false,
    };
    setSaving(true);
    const res = await request(editing ? `admin/room-types/${editing.id}` : "admin/room-types", editing ? "put" : "post", payload);
    setSaving(false);
    if (res?.errors) {
      applyFormErrors(form, res.errors);
      message.error(res.errors.message ?? "Unable to save room type.");
      return;
    }
    message.success(editing ? "Room type updated" : "Room type created");
    setFormOpen(false);
    load();
    refreshCatalogAfterMutation();
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmBusy(true);
    const res = await request(`admin/room-types/${confirm.row.id}`, "delete");
    setConfirmBusy(false);
    if (res?.errors) {
      const msg =
        res.status === 409
          ? res.errors.message ?? "This room type cannot be deleted while rooms are assigned to it."
          : res.errors.message ?? "Unable to delete room type.";
      if (res.status === 409) message.warning(msg);
      else message.error(msg);
      return;
    }
    message.success("Room type deleted");
    setConfirm(null);
    load();
    refreshCatalogAfterMutation();
  };

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const cellText = dark ? "text-gray-300" : "text-[#486581]";
  const thead = dark ? "bg-gray-700/60" : "bg-[#F5F8FC]";
  const thText = dark ? "text-gray-400" : "text-[#829AB1]";
  const tbody = dark ? "bg-gray-800 divide-gray-700" : "bg-white divide-gray-100";
  const divider = dark ? "divide-gray-700" : "divide-gray-200";
  const hasFilters = Boolean(searchInput || status || resortId || branchId);

  return (
    <div className={`min-h-full rounded-xl p-4 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className={`text-[26px] font-bold ${titleCls}`}>Room Type Management</h2>
          <p className={`text-sm mt-1 ${subText}`}>Manage room categories, pricing, capacity, and amenities.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} allowClear prefix={<MdSearch />} placeholder="Search room type..." className="min-w-[200px]" />
          <Select allowClear placeholder="Status" className="min-w-[120px]" value={status} options={TYPE_STATUSES.map((s) => ({ value: s, label: s }))} onChange={(v) => { setStatus(v); setPage(1); }} />
          <Select allowClear showSearch optionFilterProp="label" placeholder="Resort" className="min-w-[150px]" value={resortId}
            options={resorts.map((r) => ({ value: r.id, label: r.name }))}
            onChange={(v) => { setResortId(v); setBranchId(undefined); setPage(1); }} />
          <Select allowClear showSearch optionFilterProp="label" placeholder="Branch" className="min-w-[150px]" value={branchId}
            options={filterBranches.map((b) => ({ value: b.id, label: b.name }))}
            onChange={(v) => { setBranchId(v); setPage(1); }} />
          <Select className="min-w-[140px]" value={sort} options={[{ value: "name", label: "Name" }, { value: "base_price", label: "Price" }, { value: "max_occupancy", label: "Capacity" }]} onChange={(v) => { setSort(v); setPage(1); }} />
          {hasFilters && <Button type="link" onClick={() => { setSearchInput(""); setSearch(""); setStatus(undefined); setResortId(undefined); setBranchId(undefined); setPage(1); }}>Reset</Button>}
          {canCreate && <Button type="primary" icon={<MdAdd />} className="!bg-[#FF6B00] !border-[#FF6B00]" onClick={openCreate}>Add Room Type</Button>}
        </div>
      </div>

      <div className={`rounded-xl border p-4 mb-4 grid grid-cols-2 lg:grid-cols-4 gap-3 ${card}`}>
        {[
          { label: "Total Types", value: stats.total, color: "#1677ff" },
          { label: "Active Types", value: stats.active, color: "#52c41a" },
          { label: "Rooms", value: stats.rooms, color: "#FF6B00" },
          { label: "Avg. Price", value: `$${Number(stats.avg_price || 0).toFixed(0)}`, color: "#722ed1" },
        ].map((s) => (
          <div key={s.label}>
            <p className={`text-[11px] font-semibold uppercase ${subText}`}>{s.label}</p>
            <p className="text-2xl font-bold" style={{ color: s.color }}>{loading ? "—" : s.value}</p>
          </div>
        ))}
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex justify-between">
          <span>{error}</span>
          <Button size="small" onClick={load}>Retry</Button>
        </div>
      )}

      <div className={`rounded-xl border overflow-hidden ${card}`}>
        {loading ? (
          <div className="py-20 flex justify-center"><Spin /></div>
        ) : types.length === 0 ? (
          <div className="py-16"><Empty description={hasFilters ? "No room types match your filters." : "No room types found."} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`min-w-full divide-y ${divider}`}>
              <thead className={thead}>
                <tr>
                  {["No.", "Room Type", "Resort", "Branch", "Base Price", "Discount", "Max Occupancy", "Bed Count", "Bed Type", "Size (sqm)", "Status", "Action"].map((h) => (
                    <th key={h} className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider whitespace-nowrap ${thText} ${h === "No." ? "w-12" : ""} ${h === "Action" ? "text-center min-w-[240px]" : ""}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={`${tbody} divide-y`}>
                {types.map((row, idx) => (
                  <tr key={row.id} className={dark ? "hover:bg-gray-700/50" : "hover:bg-[#F5F8FC]"}>
                    <td className={`px-4 py-4 text-sm font-medium ${dark ? "text-[#829AB1]" : "text-[#829AB1]"}`}>{(meta.current - 1) * meta.perPage + idx + 1}</td>
                    <td className="px-4 py-4">
                      <p className={`text-sm font-semibold ${titleCls}`}>{row.name}</p>
                    </td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{row.resort?.name || "—"}</td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{row.branch?.name || "—"}</td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>
                      <PriceWithDiscount price={row.base_price} percent={row.discount_percent} dark={dark} />
                    </td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>
                      {Number(row.discount_percent ?? 0) > 0 ? `${formatPercent(row.discount_percent)}%` : "—"}
                    </td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{row.max_occupancy != null ? row.max_occupancy : "—"}</td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{row.bed_count != null ? row.bed_count : "—"}</td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{row.bed_type || "—"}</td>
                    <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{row.size_sqm != null ? row.size_sqm : "—"}</td>
                    <td className="px-4 py-4"><TypeStatusBadge status={row.status} dark={dark} /></td>
                    <td className="px-4 py-4 whitespace-nowrap align-middle">
                      <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                        <Button className={roomActionClass(dark)} onClick={() => setViewing(row)}>
                          <MdVisibility size={14} /> View
                        </Button>
                        {canEdit && (
                          <Button className={roomActionClass(dark)} onClick={() => openEdit(row)}>
                            <MdEdit size={14} /> Edit
                          </Button>
                        )}
                        {canDelete && (
                          <Button className={roomActionClass(dark)} onClick={() => setConfirm({ type: "delete", row })}>
                            <MdDelete size={14} /> Delete
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-6">
          <ReviewPagination dark={dark} page={meta.current} lastPage={meta.last} from={meta.from} to={meta.to} total={meta.total} perPage={perPage} onPageChange={setPage} onPerPageChange={(n) => { setPerPage(n); setPage(1); }} itemLabel="room types" />
        </div>
      </div>

      <Modal
        title={editing ? "Edit Room Type" : "Add Room Type"}
        open={formOpen}
        onOk={saveType}
        onCancel={() => setFormOpen(false)}
        confirmLoading={saving}
        destroyOnHidden
        width={920}
        style={{ top: 48 }}
        okText="Save"
        styles={{ body: { maxHeight: "calc(100vh - 11rem)", overflowY: "auto", paddingBottom: 8 } }}
      >
        <Form form={form} layout="vertical" className="room-type-form-grid">
          <Row gutter={[16, 0]}>
            <Col xs={24} md={12}>
              <Form.Item name="resort_id" label="Resort" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={resorts.map((r) => ({ value: r.id, label: r.name }))}
                  onChange={() => form.setFieldValue("branch_id", undefined)}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="branch_id" label="Branch" rules={[{ required: true, message: "Select a branch" }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  disabled={!watchResort}
                  placeholder={watchResort ? "Select branch" : "Select a resort first"}
                  options={formBranches.map((b) => ({ value: b.id, label: b.name }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                name="name"
                label="Room Type Name"
                rules={[{ required: true }]}
                tooltip="Names must be unique within the selected branch. Different branches may use the same name (e.g. Deluxe)."
                extra="One branch cannot have two types with the same name; other branches can reuse the name."
              >
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item name="description" label="Description">
                <Input.TextArea rows={2} placeholder="Guest-facing overview of this room category…" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="max_occupancy" label="Max occupancy" rules={[{ required: true }]}>
                <InputNumber min={1} max={50} className="w-full" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="bed_count" label="Bed count">
                <InputNumber min={1} max={20} className="w-full" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="bed_type" label="Bed type">
                <Input placeholder="e.g. King" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="size_sqm" label="Size (sqm)">
                <InputNumber min={0} className="w-full" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="status" label="Status">
                <Select options={TYPE_STATUSES.map((s) => ({ value: s, label: s }))} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                name="amenities"
                label="Amenity tags (guest site pills)"
                tooltip="Shown on the resort “Choose your room” cards — e.g. Wi-Fi, Garden view."
              >
                <Select
                  mode="tags"
                  placeholder="Select or type amenities"
                  options={GUEST_AMENITY_PRESETS.map((a) => ({ value: a, label: a }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="breakfast_included" label="Breakfast on guest card">
                <Select
                  options={[
                    { value: true, label: "Breakfast included" },
                    { value: false, label: "Breakfast available (not included)" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="free_cancellation" label="Cancellation policy">
                <Select
                  options={[
                    { value: true, label: "Free cancellation" },
                    { value: false, label: "Non-refundable" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="base_price" label="Base price" rules={[{ required: true }]}>
                <InputNumber min={0} prefix="$" className="w-full" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item
                name="discount_percent"
                label="Discount (%)"
                tooltip="Applies to every room of this type unless a room sets its own discount."
                rules={[{ type: "number", min: 0, max: MAX_DISCOUNT_PERCENT, message: "Discount must be between 0 and 100." }]}
              >
                <InputNumber min={0} max={MAX_DISCOUNT_PERCENT} step={0.5} className="w-full" suffix="%" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={16}>
              <Form.Item label="Price preview">
                <DiscountPreview price={basePriceWatch ?? 0} percent={discountWatch ?? 0} dark={dark} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        title={<span className={titleCls}>Room Type Details</span>}
        open={Boolean(viewing)}
        onCancel={() => setViewing(null)}
        footer={null}
        width={540}
        destroyOnHidden
        className={dark ? "[&_.ant-modal-content]:!bg-gray-800 [&_.ant-modal-header]:!bg-gray-800 [&_.ant-modal-close]:!text-gray-300" : ""}
      >
        {viewing && (
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <h3 className={`text-xl font-bold m-0 ${titleCls}`}>{viewing.name}</h3>
              <TypeStatusBadge status={viewing.status} dark={dark} />
            </div>
            <p className={`text-sm m-0 ${cellText}`}>{viewing.description || "No description provided."}</p>
            <p className={`text-xs m-0 ${subText}`}>
              {[viewing.resort?.name, viewing.branch?.name].filter(Boolean).join(" • ") || "—"}
            </p>
            <div className={`text-2xl font-extrabold ${titleCls}`}>
              <PriceWithDiscount price={viewing.base_price} percent={viewing.discount_percent} dark={dark} suffix=" / night" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: "Max occupancy", value: viewing.max_occupancy != null ? `${viewing.max_occupancy} guests` : "—" },
                { label: "Beds", value: viewing.bed_count != null ? `${viewing.bed_count}${viewing.bed_type ? ` · ${viewing.bed_type}` : ""}` : (viewing.bed_type || "—") },
                { label: "Size", value: viewing.size_sqm != null ? `${viewing.size_sqm} sqm` : "—" },
                { label: "Assigned rooms", value: String(viewing.rooms_count ?? 0) },
              ].map((s) => (
                <div key={s.label} className={`rounded-xl border p-3 ${dark ? "bg-gray-700/50 border-gray-600" : "bg-[#F5F8FC] border-[#D9E2EC]"}`}>
                  <p className={`text-[10px] font-semibold uppercase tracking-wider mb-0.5 m-0 ${subText}`}>{s.label}</p>
                  <p className={`text-sm font-semibold m-0 ${titleCls}`}>{s.value}</p>
                </div>
              ))}
            </div>
            <div>
              <h4 className={`text-xs font-semibold uppercase tracking-wide mb-2 ${subText}`}>Amenities</h4>
              <RoomTypeAmenityChips type={viewing} facilities={facilities} />
            </div>
            {canEdit && (
              <div className="flex justify-end">
                <Button
                  className={roomActionClass(dark)}
                  onClick={() => { const row = viewing; setViewing(null); openEdit(row); }}
                >
                  <MdEdit size={16} /> Edit this Type
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete room type"
        message={confirm ? `Delete room type "${confirm.row.name}"?` : ""}
        sub="This cannot be undone. Types with assigned rooms cannot be deleted."
        confirmText="Delete"
        cancelText="Cancel"
        danger
        loading={confirmBusy}
        dark={dark}
        onConfirm={runConfirm}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
