import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Empty, Spin, Tag, message } from "antd";
import { request, fetchGeneralSettings } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import { asList, paginationFrom } from "../Room/roomHelpers";
import DishReviewTable from "./reviews/DishReviewTable";
import DishReviewFilters from "./reviews/DishReviewFilters";
import DishReviewDetailModal from "./reviews/DishReviewDetailModal";
import ReviewPagination from "../Room/reviews/ReviewPagination";
import useCatalogData from "../../hooks/useCatalogData";
import usePermission from "../../util/usePermission";

const EMPTY_FILTERS = {
  rating: undefined,
  status: undefined,
  branch_id: undefined,
  verified_diner: undefined,
  range: null,
};

const STATUS_PILLS = [
  { key: "", label: "All" },
  { key: "pending", label: "Pending Approval" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

export default function DishReviews() {
  const dark = useDarkMode();
  const [reviews, setReviews] = useState([]);
  const [meta, setMeta] = useState({ current: 1, last: 1, perPage: 10, total: 0, from: 0, to: 0 });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { branches } = useCatalogData({ autoFetch: false });
  const [selected, setSelected] = useState(null);
  const requestSeq = useRef(0);
  const { canAny, isAdmin, can } = usePermission();
  const canModerate = canAny(
    "admin.restaurant.update",
    "restaurant.menu.manage",
    "restaurant.dashboard.view",
    "admin.resorts.update"
  );
  const canManageSettings =
    isAdmin || can("admin.settings.manage") || can("settings.update") || can("admin.resorts.update");
  const [dishReviewModeration, setDishReviewModeration] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchGeneralSettings().then((res) => {
      if (cancelled || res?.errors) return;
      const row = res?.data ?? res;
      setDishReviewModeration(row.dish_review_moderation === "auto_publish" ? "auto_publish" : "staff_approval");
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
    if (filters.rating != null) params.set("rating", String(filters.rating));
    if (filters.status) params.set("status", filters.status);
    if (filters.branch_id) params.set("branch_id", String(filters.branch_id));
    if (filters.verified_diner === true) params.set("verified_diner", "1");
    if (filters.verified_diner === false) params.set("verified_diner", "0");
    if (filters.range?.[0]) params.set("date_from", filters.range[0].format("YYYY-MM-DD"));
    if (filters.range?.[1]) params.set("date_to", filters.range[1].format("YYYY-MM-DD"));
    return params.toString();
  }, [page, perPage, search, filters]);

  const load = useCallback(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError("");
    return request(`admin/menu-item-reviews?${query}`, "get").then((res) => {
      if (seq !== requestSeq.current) return;
      if (res?.errors) {
        setReviews([]);
        setMeta({ current: 1, last: 1, perPage, total: 0, from: 0, to: 0 });
        setError(res.errors.message ?? "Unable to load dish reviews.");
        message.error(res.errors.message ?? "Unable to load dish reviews.");
      } else {
        setReviews(asList(res));
        setMeta(paginationFrom(res));
      }
      setLoading(false);
    });
  }, [query, perPage]);

  useEffect(() => {
    load();
    return () => {
      requestSeq.current += 1;
    };
  }, [load]);

  const hasFilters = Boolean(
    searchInput ||
      filters.rating != null ||
      filters.status ||
      filters.branch_id ||
      filters.verified_diner != null ||
      filters.range
  );

  const changeFilters = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput("");
    setSearch("");
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const updateReviewStatus = useCallback(
    async (reviewId, status) => {
      const res = await request(`admin/menu-item-reviews/${reviewId}`, "put", { status });
      if (res?.errors) {
        message.error(res.errors.message ?? "Unable to update review.");
        return false;
      }
      message.success(status === "approved" ? "Review approved." : "Review rejected.");
      setSelected(null);
      await load();
      return true;
    },
    [load]
  );

  const deleteReview = useCallback(
    async (reviewId) => {
      const res = await request(`admin/menu-item-reviews/${reviewId}`, "delete");
      if (res?.errors) {
        message.error(res.errors.message ?? "Unable to delete review.");
        return false;
      }
      message.success("Review deleted.");
      setSelected(null);
      await load();
      return true;
    },
    [load]
  );

  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const pillBase = dark ? "border-gray-600 text-gray-300" : "border-[#D9E2EC] text-[#486581]";
  const pillActive = dark ? "bg-gold/20 border-gold/60 text-gold" : "bg-[#F0F4FA] border-[#102A43] text-[#102A43]";

  const activeStatus = filters.status || "";

  return (
    <div
      className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <div className="mb-5">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h2 className={`text-[26px] font-bold ${titleCls}`}>Dish Reviews</h2>
          {dishReviewModeration ? (
            <Tag color={dishReviewModeration === "auto_publish" ? "orange" : "blue"} className="!m-0">
              {dishReviewModeration === "auto_publish" ? "Auto-Publish" : "Staff Approval"}
            </Tag>
          ) : null}
        </div>
        <p className={`text-sm ${subText}`}>
          {dishReviewModeration === "auto_publish"
            ? "Guest dish reviews publish immediately on the menu; reject or delete inappropriate entries here."
            : "Moderate guest ratings and comments before they appear on menu item pages."}{" "}
          Repeat visits show as separate rows—use order code and verified diner to confirm each dining order.
          {canManageSettings ? (
            <>
              {" "}
              <Link to="/settings/general_settings" className="font-semibold underline">
                Change policy
              </Link>
            </>
          ) : null}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {STATUS_PILLS.map((pill) => {
          const active = activeStatus === pill.key;
          return (
            <button
              key={pill.key || "all"}
              type="button"
              onClick={() => changeFilters({ status: pill.key || undefined })}
              className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${active ? pillActive : pillBase}`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      <div className={`rounded-xl border shadow-sm p-4 mb-4 ${card}`}>
        <DishReviewFilters
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          filters={filters}
          onFilterChange={changeFilters}
          branches={branches}
          hasFilters={hasFilters}
          onReset={resetFilters}
        />
      </div>

      {error && (
        <div
          className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center justify-between"
          role="alert"
        >
          <span>{error}</span>
          <Button size="small" onClick={load}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className={`rounded-xl border min-h-[280px] flex items-center justify-center ${card}`}>
          <Spin />
        </div>
      ) : reviews.length === 0 ? (
        <div className={`rounded-xl border py-16 ${card}`}>
          <Empty
            description={hasFilters ? "No reviews match your current filters." : "No dish reviews found."}
          >
            {hasFilters && <Button onClick={resetFilters}>Reset filters</Button>}
          </Empty>
        </div>
      ) : (
        <>
          <div className={`rounded-xl border overflow-hidden shadow-sm ${card}`}>
            <DishReviewTable reviews={reviews} loading={loading} onView={setSelected} />
          </div>
          <ReviewPagination
            dark={dark}
            page={meta.current}
            lastPage={meta.last}
            from={meta.from}
            to={meta.to}
            total={meta.total}
            perPage={perPage}
            onPageChange={setPage}
            onPerPageChange={(n) => {
              setPerPage(n);
              setPage(1);
            }}
            itemLabel="reviews"
          />
        </>
      )}

      <DishReviewDetailModal
        review={selected}
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        canModerate={canModerate}
        onStatusChange={updateReviewStatus}
        onDelete={deleteReview}
      />
    </div>
  );
}