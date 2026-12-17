import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Col, Empty, Form, Input, InputNumber, Modal, Row, Select, Spin, Tag, message, Checkbox } from "antd";
import { MdAdd, MdGridView, MdSearch, MdTableRows } from "react-icons/md";
import { request, fetchGeneralSettings } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import usePermission from "../../util/usePermission";
import useRole from "../../util/useRole";
import ConfirmDialog from "../../components/ConfirmDialog";
import { RoomFeaturePanel } from "./RoomFeature.jsx";
import { DiscountPreview } from "./RoomPrice.jsx";
import RoomCard from "./RoomCard.jsx";
import RoomList from "./RoomList.jsx";
import RoomImageUploader from "./RoomImageUploader.jsx";
import ReviewPagination from "./reviews/ReviewPagination";
import useCatalogData from "../../hooks/useCatalogData";
import { refreshCatalogAfterMutation } from "../../store/CatalogStore";
import { useBranchStore } from "../../store/useBranchStore";
import { MAX_DISCOUNT_PERCENT, ROOM_STATUSES, applyFormErrors, asList, clampPercent, filterRoomTypesByBranch, paginationFrom, roomPrimaryBtnClass, roomModalOkClass, roomModalCancelClass, roomSearchClass, roomActionClass, validateRoomImageFile } from "./roomHelpers";

const EMPTY_FILTERS = {
  status: undefined,
  room_type_id: undefined,
  resort_id: undefined,
  branch_id: undefined,
};

export default function Room() {
  const dark = useDarkMode();
  const navigate = useNavigate();
  const { canAny } = usePermission();
  const { isAdmin } = useRole();
  const canCreate = isAdmin || canAny("admin.resorts.create", "resort.rooms.create");
  const canEdit = isAdmin || canAny("admin.resorts.update", "resort.rooms.update");
  const canDelete = isAdmin || canAny("admin.resorts.delete", "resort.rooms.delete");

  const [rooms, setRooms] = useState([]);
  const [stats, setStats] = useState({ total: 0 });
  const [meta, setMeta] = useState({ current: 1, last: 1, perPage: 10, total: 0, from: 0, to: 0 });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState(null);
  const [viewMode, setViewMode] = useState("table");
  const { resorts, branches, roomTypes } = useCatalogData();
  const globalBranchId = useBranchStore((s) => s.selectedBranchId);
  const primaryResortId = resorts[0]?.id;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteRoomTarget, setDeleteRoomTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [formImages, setFormImages] = useState([]);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [branchRoomTypes, setBranchRoomTypes] = useState(null);
  const [branchTypesLoading, setBranchTypesLoading] = useState(false);
  const [reviewsByRoom, setReviewsByRoom] = useState({});
  const [roomTypeModalOpen, setRoomTypeModalOpen] = useState(false);
  const [quickTypeSaving, setQuickTypeSaving] = useState(false);
  const [imageUploadBusy, setImageUploadBusy] = useState(false);
  const [uploadFailedCount, setUploadFailedCount] = useState(0);
  const [priceOverrideEnabled, setPriceOverrideEnabled] = useState(false);
  const [chargeOverrideEnabled, setChargeOverrideEnabled] = useState(false);
  const [globalChargeDefaults, setGlobalChargeDefaults] = useState({ tax: 10, service: 10 });
  const [form] = Form.useForm();
  const [quickTypeForm] = Form.useForm();
  const watchResort = Form.useWatch("resort_id", form);
  const watchBranch = Form.useWatch("branch_id", form);
  const priceWatch = Form.useWatch("price_per_night", form);
  const discountWatch = Form.useWatch("discount_percent", form);
  const roomTypeWatch = Form.useWatch("room_type_id", form);

  // What the room would inherit if its own discount is left empty.
  const inheritedTypeDiscount = useMemo(() => {
    const type = roomTypes.find((t) => String(t.id) === String(roomTypeWatch));
    return clampPercent(type?.discount_percent ?? 0);
  }, [roomTypes, roomTypeWatch]);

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
    if (search) params.set("search", search);
    if (filters.status) params.set("status", filters.status);
    if (filters.room_type_id) params.set("room_type_id", String(filters.room_type_id));
    if (filters.resort_id) params.set("resort_id", String(filters.resort_id));
    else if (primaryResortId) params.set("resort_id", String(primaryResortId));
    const branchScope = filters.branch_id ?? globalBranchId;
    if (branchScope) params.set("branch_id", String(branchScope));
    return params.toString();
  }, [page, perPage, search, filters, globalBranchId, primaryResortId]);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    return request(`admin/rooms?${query}`, "get").then((res) => {
      if (res?.errors) {
        setRooms([]);
        setError(res.errors.message ?? "Unable to load rooms.");
        message.error(res.errors.message ?? "Unable to load rooms.");
      } else {
        const list = asList(res);
        setRooms(list);
        setMeta(paginationFrom(res));
        if (res?.stats) setStats(res.stats);
        setViewing((prev) => (prev ? list.find((r) => r.id === prev.id) ?? prev : null));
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
    request("admin/reviews?per_page=50", "get").then((res) => {
      if (res?.errors) return;
      const grouped = {};
      asList(res).forEach((review) => {
        const roomId = review.room?.id;
        if (!roomId) return;
        if (!grouped[roomId]) grouped[roomId] = [];
        grouped[roomId].push(review);
      });
      setReviewsByRoom(grouped);
    });
  }, []);

  const formBranches = watchResort
    ? branches.filter((b) => String(b.resort_id) === String(watchResort))
    : branches;
  const formRoomTypes = useMemo(() => {
    if (formOpen && watchResort && watchBranch && branchTypesLoading) return [];
    const source = branchRoomTypes !== null ? branchRoomTypes : roomTypes;
    return filterRoomTypesByBranch(source, watchResort, watchBranch);
  }, [formOpen, branchRoomTypes, branchTypesLoading, roomTypes, watchResort, watchBranch]);

  const selectedRoomType = useMemo(() => {
    const fromBranch = formRoomTypes.find((t) => String(t.id) === String(roomTypeWatch));
    if (fromBranch) return fromBranch;
    return roomTypes.find((t) => String(t.id) === String(roomTypeWatch));
  }, [formRoomTypes, roomTypes, roomTypeWatch]);

  const previewBasePrice = useMemo(() => {
    if (priceOverrideEnabled && priceWatch != null && priceWatch !== "") {
      return Number(priceWatch) || 0;
    }
    return Number(selectedRoomType?.base_price ?? 0);
  }, [priceOverrideEnabled, priceWatch, selectedRoomType]);

  const filterRoomTypes = useMemo(() => {
    const resortScope = filters.resort_id ?? primaryResortId;
    const branchScope = filters.branch_id ?? globalBranchId;
    return filterRoomTypesByBranch(roomTypes, resortScope, branchScope);
  }, [roomTypes, filters.resort_id, filters.branch_id, globalBranchId, primaryResortId]);

  const refetchBranchRoomTypes = useCallback(() => {
    if (!watchResort || !watchBranch) return Promise.resolve();
    setBranchTypesLoading(true);
    const params = new URLSearchParams({
      per_page: "200",
      resort_id: String(watchResort),
      branch_id: String(watchBranch),
      assignable_to_branch: "1",
    });
    return request(`admin/room-types?${params.toString()}`, "get").then((res) => {
      setBranchRoomTypes(res?.errors ? [] : asList(res));
      setBranchTypesLoading(false);
    });
  }, [watchResort, watchBranch]);

  useEffect(() => {
    if (!formOpen || !watchResort || !watchBranch) {
      setBranchRoomTypes(null);
      return undefined;
    }
    let cancelled = false;
    setBranchRoomTypes(null);
    setBranchTypesLoading(true);
    const params = new URLSearchParams({
      per_page: "200",
      resort_id: String(watchResort),
      branch_id: String(watchBranch),
      assignable_to_branch: "1",
    });
    request(`admin/room-types?${params.toString()}`, "get").then((res) => {
      if (cancelled) return;
      setBranchRoomTypes(res?.errors ? [] : asList(res));
      setBranchTypesLoading(false);
    });
    return () => { cancelled = true; };
  }, [formOpen, watchResort, watchBranch]);

  useEffect(() => {
    if (!formOpen) return;
    fetchGeneralSettings().then((res) => {
      if (res?.errors) return;
      const row = res?.data ?? res;
      setGlobalChargeDefaults({
        tax: Number(row.tax_rate ?? 10),
        service: Number(row.service_charge_rate ?? 10),
      });
    });
  }, [formOpen]);

  const percentToForm = (stored) => {
    if (stored == null || stored === "") return undefined;
    const n = Number(stored);
    if (!Number.isFinite(n)) return undefined;
    return n <= 1 ? n * 100 : n;
  };

  useEffect(() => {
    if (!formOpen) return;
    const currentTypeId = form.getFieldValue("room_type_id");
    if (!currentTypeId) return;
    if (!formRoomTypes.some((t) => String(t.id) === String(currentTypeId))) {
      form.setFieldValue("room_type_id", undefined);
    }
  }, [formOpen, formRoomTypes, form]);

  const filterBranches = filters.resort_id
    ? branches.filter((b) => String(b.resort_id) === String(filters.resort_id))
    : branches;

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      status: "available",
      ...(primaryResortId ? { resort_id: primaryResortId } : {}),
      ...(globalBranchId ? { branch_id: globalBranchId } : {}),
    });
    setFormImages([]);
    setPendingFiles([]);
    setUploadFailedCount(0);
    setPriceOverrideEnabled(false);
    setChargeOverrideEnabled(false);
    setFormOpen(true);
  };

  const openEdit = (room) => {
    setEditing(room);
    const hasCustomPrice = room.price_per_night != null && room.price_per_night !== "";
    const hasCustomCharges = room.tax_rate != null || room.service_charge_rate != null;
    setPriceOverrideEnabled(hasCustomPrice);
    setChargeOverrideEnabled(hasCustomCharges);
    form.setFieldsValue({
      resort_id: room.resort_id,
      branch_id: room.branch_id,
      room_type_id: room.room_type_id,
      room_number: room.room_number,
      floor: room.floor,
      view: room.view,
      price_per_night: room.price_per_night != null ? Number(room.price_per_night) : undefined,
      discount_percent: room.discount_percent != null ? Number(room.discount_percent) : undefined,
      tax_rate: percentToForm(room.tax_rate),
      service_charge_rate: percentToForm(room.service_charge_rate),
      status: room.status,
      notes: room.notes,
    });
    setFormImages(Array.isArray(room.images) ? room.images : []);
    setPendingFiles([]);
    setUploadFailedCount(0);
    setFormOpen(true);
  };

  const openQuickRoomType = () => {
    if (!watchResort || !watchBranch) return;
    quickTypeForm.resetFields();
    quickTypeForm.setFieldsValue({
      resort_id: watchResort,
      branch_id: watchBranch,
      status: "active",
      max_occupancy: 2,
      bed_count: 1,
      discount_percent: 0,
    });
    setRoomTypeModalOpen(true);
  };

  const goToRoomTypeManagement = () => {
    if (!watchResort || !watchBranch) return;
    const q = new URLSearchParams({
      create: "1",
      resort_id: String(watchResort),
      branch_id: String(watchBranch),
    });
    navigate(`/room/types?${q.toString()}`);
  };

  const saveQuickRoomType = async () => {
    const values = await quickTypeForm.validateFields();
    const payload = {
      ...values,
      amenities: [],
      breakfast_included: false,
      free_cancellation: true,
    };
    setQuickTypeSaving(true);
    const res = await request("admin/room-types", "post", payload);
    setQuickTypeSaving(false);
    if (res?.errors) {
      applyFormErrors(quickTypeForm, res.errors);
      message.error(res.errors.message ?? "Unable to save room type.");
      return;
    }
    const created = res?.data;
    message.success("Room type created");
    setRoomTypeModalOpen(false);
    await refreshCatalogAfterMutation();
    await refetchBranchRoomTypes();
    if (created?.id) {
      form.setFieldValue("room_type_id", created.id);
    }
  };

  const uploadPendingImages = async (roomId, files, existingImages) => {
    let failed = 0;
    const stillPending = [];
    const hasPrimary =
      existingImages.some((img) => img.is_primary) ||
      files.some((item) => item.isPrimary);
    let autoPrimaryNext = !hasPrimary;

    for (let i = 0; i < files.length; i += 1) {
      const item = files[i];
      const fileError = validateRoomImageFile(item.file);
      if (fileError) {
        message.error(`${item.file.name}: ${fileError}`);
        failed += 1;
        stillPending.push(item);
        continue;
      }
      const body = new FormData();
      body.append("image", item.file);
      body.append("room_id", String(roomId));
      const markPrimary = item.isPrimary || autoPrimaryNext;
      if (markPrimary) body.append("is_primary", "1");

      let res;
      try {
        res = await request("admin/room-images", "post", body);
      } catch (err) {
        res = { status: 0, errors: { message: err?.message ?? "Upload failed." } };
      }

      if (res?.errors) {
        message.error(res.errors.message ?? `Unable to upload ${item.file.name}`);
        failed += 1;
        stillPending.push(item);
        // Network loss or an R2 outage will not recover mid-loop: keep the rest queued
        // (with their primary flags) instead of burning one timeout per file.
        if (res.status === 0 || res.status === 502 || res.status === 503 || res.status === 504) {
          for (const rest of files.slice(i + 1)) {
            failed += 1;
            stillPending.push(rest);
          }
          break;
        }
        continue;
      }
      if (markPrimary) autoPrimaryNext = false;
    }
    return { failed, stillPending };
  };

  const refreshEditingImages = async (roomId) => {
    const detail = await request(`admin/rooms/${roomId}`, "get");
    if (detail?.data?.images) setFormImages(detail.data.images);
  };

  const saveRoom = async () => {
    const values = await form.validateFields();
    for (const item of pendingFiles) {
      const fileError = validateRoomImageFile(item.file);
      if (fileError) {
        message.error(`${item.file.name}: ${fileError}`);
        return;
      }
    }
    const payload = {
      ...values,
      price_per_night: priceOverrideEnabled ? values.price_per_night : null,
      tax_rate: chargeOverrideEnabled ? values.tax_rate : null,
      service_charge_rate: chargeOverrideEnabled ? values.service_charge_rate : null,
    };
    setSaving(true);
    const wasCreate = !editing;
    const res = await request(editing ? `admin/rooms/${editing.id}` : "admin/rooms", editing ? "put" : "post", payload);
    if (res?.errors) {
      setSaving(false);
      applyFormErrors(form, res.errors);
      message.error(res.errors.message ?? "Unable to save room.");
      return;
    }
    const room = res?.data;
    if (room?.id && pendingFiles.length) {
      let outcome;
      try {
        outcome = await uploadPendingImages(room.id, pendingFiles, formImages);
      } catch {
        outcome = { failed: pendingFiles.length, stillPending: pendingFiles };
      }
      const { failed, stillPending } = outcome;
      setPendingFiles(stillPending);
      if (failed > 0) {
        // The room row exists now. Rebind the modal to it (edit mode, room.id) so Retry
        // uploads to this room instead of creating a duplicate, and keep the modal open.
        setEditing(room);
        setUploadFailedCount(failed);
        await refreshEditingImages(room.id);
        setSaving(false);
        load();
        return;
      }
    }
    setSaving(false);
    setUploadFailedCount(0);
    message.success(wasCreate ? "Room created" : "Room updated");
    setFormOpen(false);
    load();
  };

  const retryPendingUploads = async () => {
    if (!editing?.id || pendingFiles.length === 0) return;
    setImageUploadBusy(true);
    let outcome;
    try {
      outcome = await uploadPendingImages(editing.id, pendingFiles, formImages);
    } catch {
      outcome = { failed: pendingFiles.length, stillPending: pendingFiles };
    }
    const { failed, stillPending } = outcome;
    setPendingFiles(stillPending);
    await refreshEditingImages(editing.id);
    setImageUploadBusy(false);
    setUploadFailedCount(failed);
    load();
    if (failed === 0) {
      message.success("All images uploaded");
      setFormOpen(false);
    }
  };

  const confirmDeleteRoom = async () => {
    if (!deleteRoomTarget) return;
    setDeleting(true);
    const res = await request(`admin/rooms/${deleteRoomTarget.id}`, "delete");
    setDeleting(false);
    if (res?.errors) {
      message.error(res.errors.message ?? "Unable to delete room.");
      return;
    }
    message.success("Room deleted");
    setDeleteRoomTarget(null);
    setViewing(null);
    load();
  };

  const hasFilters = Boolean(searchInput || filters.status || filters.room_type_id || filters.resort_id || filters.branch_id);
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className={`sticky top-0 z-20 -mx-4 px-4 pt-1 pb-4 mb-4 border-b ${dark ? "bg-gray-900/95 border-gray-700 backdrop-blur-sm" : "bg-[#F5F8FC]/95 border-[#D9E2EC] backdrop-blur-sm"
        }`}>
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className={`text-[26px] font-bold ${titleCls}`}>Room Management</h2>
            <p className={`text-sm ${subText}`}>{stats.total ?? meta.total} rooms in the current view</p>
          </div>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Room view mode"
              className={`inline-flex rounded-lg border overflow-hidden ${dark ? "border-gray-600" : "border-[#D9E2EC]"}`}
            >
              {[
                { key: "table", label: "Table view", icon: <MdTableRows size={18} /> },
                { key: "grid", label: "Grid view", icon: <MdGridView size={18} /> },
              ].map((m) => {
                const active = viewMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    title={m.label}
                    aria-label={m.label}
                    aria-pressed={active}
                    onClick={() => setViewMode(m.key)}
                    className={`px-3 py-1.5 transition-colors ${
                      active
                        ? "bg-brand-accent text-white"
                        : dark
                          ? "bg-gray-800 text-gray-300 hover:bg-gray-700"
                          : "bg-white text-[#486581] hover:bg-[#F5F8FC]"
                    }`}
                  >
                    {m.icon}
                  </button>
                );
              })}
            </div>
            {canCreate && (
              <Button icon={<MdAdd size={14} />} className={roomPrimaryBtnClass()} onClick={openCreate}>
                Add Room
              </Button>
            )}
          </div>
        </div>

        <div className={`rounded-xl border shadow-sm p-4 ${card}`}>
          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <MdSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-lg text-gray-400 pointer-events-none" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search room, type, branch, resort…"
                className={roomSearchClass(dark)}
              />
            </div>
            <Select allowClear placeholder="Status" className="min-w-[130px]" value={filters.status}
              options={ROOM_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))}
              onChange={(value) => { setFilters((f) => ({ ...f, status: value })); setPage(1); }} />
            <Select allowClear showSearch optionFilterProp="label" placeholder="Room Type" className="min-w-[150px]" value={filters.room_type_id}
              options={filterRoomTypes.map((t) => ({ value: t.id, label: t.name }))}
              onChange={(value) => { setFilters((f) => ({ ...f, room_type_id: value })); setPage(1); }} />
            <Select allowClear showSearch optionFilterProp="label" placeholder="Resort" className="min-w-[150px]" value={filters.resort_id}
              options={resorts.map((r) => ({ value: r.id, label: r.name }))}
              onChange={(value) => { setFilters((f) => ({ ...f, resort_id: value, branch_id: undefined })); setPage(1); }} />
            <Select allowClear showSearch optionFilterProp="label" placeholder="Branch" className="min-w-[150px]" value={filters.branch_id}
              options={filterBranches.map((b) => ({ value: b.id, label: b.name }))}
              onChange={(value) => { setFilters((f) => ({ ...f, branch_id: value, room_type_id: undefined })); setPage(1); }} />
            {hasFilters && (
              <Button className={roomActionClass(dark)} onClick={() => { setSearchInput(""); setSearch(""); setFilters(EMPTY_FILTERS); setPage(1); }}>Reset</Button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center justify-between" role="alert">
          <span>{error}</span>
          <Button className={roomActionClass(dark)} onClick={load}>Retry</Button>
        </div>
      )}

      {loading ? (
        <div className={`rounded-xl border min-h-[280px] flex items-center justify-center ${card}`}><Spin /></div>
      ) : rooms.length === 0 ? (
        <div className={`rounded-xl border py-16 ${card}`}>
          <Empty description={hasFilters ? "No rooms found. Try changing your search or filters." : "No rooms found. Create a new room to get started."} />
        </div>
      ) : (
        <>
          {viewMode === "table" ? (
            <div className={`rounded-xl border overflow-hidden ${card}`}>
              <RoomList
                rooms={rooms}
                dark={dark}
                startIndex={(meta.current - 1) * (meta.perPage || 10)}
                canEdit={canEdit}
                canDelete={canDelete}
                onView={setViewing}
                onEdit={openEdit}
                onDelete={setDeleteRoomTarget}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {rooms.map((room) => (
                <RoomCard
                  key={room.id}
                  room={room}
                  reviews={reviewsByRoom[room.id] || []}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onView={setViewing}
                  onEdit={openEdit}
                  onDelete={setDeleteRoomTarget}
                />
              ))}
            </div>
          )}
          <ReviewPagination
            dark={dark}
            page={meta.current}
            lastPage={meta.last}
            from={meta.from}
            to={meta.to}
            total={meta.total}
            perPage={perPage}
            onPageChange={setPage}
            onPerPageChange={(n) => { setPerPage(n); setPage(1); }}
            itemLabel="rooms"
          />
        </>
      )}

      <Modal
        title={<span className={titleCls} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>{editing ? `Edit Room ${editing.room_number}` : "Add Room"}</span>}
        open={formOpen}
        onOk={saveRoom}
        onCancel={() => setFormOpen(false)}
        confirmLoading={saving}
        okText={editing ? "Save" : "Create"}
        destroyOnHidden
        width={640}
        okButtonProps={{ className: roomModalOkClass() }}
        cancelButtonProps={{ className: roomModalCancelClass(dark) }}
        className={dark ? "[&_.ant-modal-content]:!bg-gray-800 [&_.ant-modal-header]:!bg-gray-800 [&_.ant-modal-close]:!text-gray-300" : ""}
        styles={{
          content: { fontFamily: "Inter, Poppins, sans-serif" },
          header: { fontFamily: "Inter, Poppins, sans-serif" },
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="resort_id" label="Resort" rules={[{ required: true, message: "Select a resort" }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={resorts.map((r) => ({ value: r.id, label: r.name }))}
              onChange={() => {
                form.setFieldValue("branch_id", undefined);
                form.setFieldValue("room_type_id", undefined);
              }}
            />
          </Form.Item>
          <Form.Item name="branch_id" label="Branch" rules={[{ required: true, message: "Select a branch" }]}>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              disabled={!watchResort}
              placeholder={watchResort ? "Select branch" : "Select a resort first"}
              options={formBranches.map((b) => ({ value: b.id, label: b.name }))}
              onChange={() => form.setFieldValue("room_type_id", undefined)}
            />
          </Form.Item>
          <Form.Item name="room_type_id" label="Room Type" rules={[{ required: true, message: "Select a room type" }]}>
            <Select
              showSearch
              optionFilterProp="label"
              loading={branchTypesLoading}
              disabled={!watchResort || !watchBranch}
              placeholder={
                !watchResort
                  ? "Select a resort first"
                  : !watchBranch
                    ? "Select a branch first"
                    : branchTypesLoading
                      ? "Loading room types…"
                      : formRoomTypes.length
                        ? "Select room type"
                        : "No room types for this branch"
              }
              notFoundContent={
                watchResort && watchBranch && !branchTypesLoading && formRoomTypes.length === 0 ? (
                  <div className="px-3 py-3 text-center">
                    <p className={`text-xs mb-2 ${subText}`}>No room types for this branch yet.</p>
                    {canCreate && (
                      <div className="flex flex-col gap-1 items-center">
                        <Button type="link" size="small" className="!text-[#FF6B00]" onMouseDown={(e) => e.preventDefault()} onClick={openQuickRoomType}>
                          + Create Room Type for this Branch
                        </Button>
                        <Button type="link" size="small" onMouseDown={(e) => e.preventDefault()} onClick={goToRoomTypeManagement}>
                          Open Room Type Management
                        </Button>
                      </div>
                    )}
                  </div>
                ) : null
              }
              options={formRoomTypes.map((t) => ({ value: t.id, label: t.name }))}
            />
          </Form.Item>
          <Form.Item name="room_number" label="Room Number" rules={[{ required: true, message: "Enter a room number" }]}><Input maxLength={20} /></Form.Item>
          <Form.Item name="floor" label="Floor"><Input maxLength={50} /></Form.Item>
          <Form.Item name="view" label="View (first amenity pill)" tooltip="e.g. Garden view, Ocean view — shown on the guest resort room list.">
            <Input maxLength={100} placeholder="Garden view" />
          </Form.Item>
          {selectedRoomType && (
            <div className={`mb-3 px-3 py-2 rounded-lg border text-sm ${dark ? "border-gray-600 bg-gray-700/40 text-gray-200" : "border-[#D9E2EC] bg-[#F5F8FC] text-[#486581]"}`}>
              Standard Rate:{" "}
              <span className="font-semibold text-[#FF6B00]">
                ${Number(selectedRoomType.base_price ?? 0).toFixed(2)}/night
              </span>{" "}
              (from {selectedRoomType.name})
            </div>
          )}
          <Checkbox
            checked={priceOverrideEnabled}
            onChange={(e) => {
              const on = e.target.checked;
              setPriceOverrideEnabled(on);
              if (!on) form.setFieldValue("price_per_night", undefined);
            }}
            className={`mb-3 ${dark ? "text-gray-300" : "text-[#486581]"}`}
          >
            Override standard rate for this physical room
          </Checkbox>
          {priceOverrideEnabled && (
            <Form.Item
              name="price_per_night"
              label="Custom price per night"
              rules={[{ required: true, message: "Enter a custom nightly rate" }]}
            >
              <InputNumber min={0} className="w-full" prefix="$" />
            </Form.Item>
          )}
          <Form.Item
            name="discount_percent"
            label="Discount (%)"
            tooltip="Leave empty to inherit the room type discount. 0 forces no discount on this room."
            rules={[{ type: "number", min: 0, max: MAX_DISCOUNT_PERCENT, message: "Discount must be between 0 and 100." }]}
          >
            <InputNumber min={0} max={MAX_DISCOUNT_PERCENT} step={0.5} className="w-full" suffix="%" placeholder="Inherit from room type" />
          </Form.Item>
          <div className="mb-4">
            <DiscountPreview
              price={previewBasePrice}
              percent={discountWatch ?? inheritedTypeDiscount}
              dark={dark}
              label="Discounted price / night"
            />
          </div>
          <div className={`mb-3 pt-2 border-t ${dark ? "border-gray-700" : "border-[#D9E2EC]"}`}>
            <p className={`text-sm font-semibold mb-2 ${titleCls}`}>
              Tax & Service Charge (ពន្ធ និងសេវាកម្ម)
            </p>
            <Checkbox
              checked={chargeOverrideEnabled}
              onChange={(e) => {
                const on = e.target.checked;
                setChargeOverrideEnabled(on);
                if (!on) {
                  form.setFieldValue("tax_rate", undefined);
                  form.setFieldValue("service_charge_rate", undefined);
                }
              }}
              className={dark ? "text-gray-300" : "text-[#486581]"}
            >
              Custom Tax & Service Charge (កំណត់អត្រាផ្ទាល់ខ្លួន)
            </Checkbox>
            {!chargeOverrideEnabled ? (
              <p className={`text-xs mt-2 ${subText}`}>
                Inheriting Resort Global Default ({globalChargeDefaults.tax}% Tax, {globalChargeDefaults.service}% Service Charge)
              </p>
            ) : (
              <Row gutter={12} className="mt-3">
                <Col span={12}>
                  <Form.Item
                    name="tax_rate"
                    label="Tax Rate (%)"
                    rules={[{ required: true, type: "number", min: 0, max: 100, message: "Enter tax rate 0–100." }]}
                  >
                    <InputNumber min={0} max={100} step={0.5} className="w-full" placeholder="e.g. 10" suffix="%" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="service_charge_rate"
                    label="Service Charge (%)"
                    rules={[{ required: true, type: "number", min: 0, max: 100, message: "Enter service charge 0–100." }]}
                  >
                    <InputNumber min={0} max={100} step={0.5} className="w-full" placeholder="e.g. 10" suffix="%" />
                  </Form.Item>
                </Col>
              </Row>
            )}
          </div>
          <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select options={ROOM_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))} />
          </Form.Item>
          <Form.Item name="notes" label="Notes"><Input.TextArea rows={3} /></Form.Item>
        </Form>
        <RoomImageUploader
          dark={dark}
          existingImages={formImages}
          pendingFiles={pendingFiles}
          onPendingChange={setPendingFiles}
          onExistingChange={setFormImages}
          canManage={editing ? canEdit : canCreate}
        />
        {editing && pendingFiles.length > 0 && uploadFailedCount > 0 && (
          <Alert
            className="mt-3"
            type="warning"
            showIcon
            message={`Room saved, but ${pendingFiles.length} image(s) failed to upload. Click Retry to re-upload.`}
            action={
              <Button size="small" loading={imageUploadBusy} className={roomActionClass(dark)} onClick={retryPendingUploads}>
                Retry
              </Button>
            }
          />
        )}
      </Modal>

      <Modal
        title={<span className={titleCls}>Create Room Type for this Branch</span>}
        open={roomTypeModalOpen}
        onOk={saveQuickRoomType}
        onCancel={() => setRoomTypeModalOpen(false)}
        confirmLoading={quickTypeSaving}
        okText="Create"
        destroyOnHidden
        width={520}
        okButtonProps={{ className: roomModalOkClass() }}
        cancelButtonProps={{ className: roomModalCancelClass(dark) }}
        className={dark ? "[&_.ant-modal-content]:!bg-gray-800 [&_.ant-modal-header]:!bg-gray-800" : ""}
      >
        <Form form={quickTypeForm} layout="vertical">
          <Form.Item name="resort_id" hidden><Input /></Form.Item>
          <Form.Item name="branch_id" hidden><Input /></Form.Item>
          <Form.Item
            name="name"
            label="Room Type Name"
            rules={[{ required: true, message: "Enter a room type name" }]}
          >
            <Input maxLength={255} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="base_price" label="Base price" rules={[{ required: true, message: "Enter base price" }]}>
                <InputNumber min={0} prefix="$" className="w-full" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="max_occupancy" label="Max occupancy" rules={[{ required: true }]}>
                <InputNumber min={1} max={50} className="w-full" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="bed_count" label="Bed count">
                <InputNumber min={1} max={20} className="w-full" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="discount_percent" label="Discount (%)">
                <InputNumber min={0} max={MAX_DISCOUNT_PERCENT} className="w-full" suffix="%" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="status" hidden><Input /></Form.Item>
        </Form>
      </Modal>

      <Modal
        title={null}
        closable={false}
        open={Boolean(viewing)}
        onCancel={() => setViewing(null)}
        footer={null}
        width={880}
        destroyOnHidden
        className={dark ? "[&_.ant-modal-content]:!bg-gray-800" : ""}
        styles={{
          content: { fontFamily: "Inter, Poppins, sans-serif", borderRadius: "16px" },
          body: { padding: "20px 24px", maxHeight: "calc(100vh - 8rem)", overflowY: "auto" },
        }}
      >
        {viewing && (
          <RoomFeaturePanel
            room={viewing}
            reviews={reviewsByRoom[viewing.id] || []}
            onClose={() => setViewing(null)}
            onEdit={(r) => { setViewing(null); openEdit(r); }}
            onDelete={(r) => { setViewing(null); setDeleteRoomTarget(r); }}
            canEdit={canEdit}
            canDelete={canDelete}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteRoomTarget)}
        title="Delete Room"
        message={deleteRoomTarget ? `Are you sure you want to delete room ${deleteRoomTarget.room_number}?` : ""}
        sub="This action cannot be undone."
        confirmText="Yes, Delete"
        cancelText="Cancel"
        danger
        loading={deleting}
        dark={dark}
        onConfirm={confirmDeleteRoom}
        onCancel={() => setDeleteRoomTarget(null)}
      />
    </div>
  );
}
