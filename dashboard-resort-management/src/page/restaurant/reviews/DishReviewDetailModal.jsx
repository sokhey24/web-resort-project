import { useState } from "react";
import { Modal, Button, Popconfirm, Tag } from "antd";
import { useDarkMode } from "../../../util/DarkModeContext";
import { imageUrl } from "../../Room/roomHelpers";
import ReviewRating from "../../Room/reviews/ReviewRating";
import ReviewStatusBadge from "../../Room/reviews/ReviewStatusBadge";

function formatWhen(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function Row({ label, children, dark }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 py-1.5 text-sm">
      <span className={dark ? "text-gray-400" : "text-[#829AB1]"}>{label}</span>
      <span className={`break-words ${dark ? "text-gray-200" : "text-[#102A43]"}`}>{children}</span>
    </div>
  );
}

export default function DishReviewDetailModal({
  review,
  open,
  onClose,
  canModerate = false,
  onStatusChange,
  onDelete,
}) {
  const dark = useDarkMode();
  const avatar = imageUrl(review?.user?.profile_image_url || review?.user?.profile_image);
  const dish = review?.menu_item || review?.menuItem;
  const thumb = imageUrl(dish?.image_url || dish?.image);
  const [saving, setSaving] = useState(false);
  const [action, setAction] = useState(null);

  const setStatus = async (status) => {
    if (!review?.id || saving) return;
    setSaving(true);
    setAction(status);
    try {
      const ok = await onStatusChange?.(review.id, status);
      if (ok) onClose?.();
    } finally {
      setSaving(false);
      setAction(null);
    }
  };

  const handleDelete = async () => {
    if (!review?.id || saving) return;
    setSaving(true);
    setAction("delete");
    try {
      const ok = await onDelete?.(review.id);
      if (ok) onClose?.();
    } finally {
      setSaving(false);
      setAction(null);
    }
  };

  const verified = review?.verified_diner === true || review?.is_verified === true;
  const currentStatus = String(review?.status || "").toLowerCase();

  return (
    <Modal title="Dish review details" open={open} onCancel={onClose} footer={null} destroyOnHidden>
      {review && (
        <div>
          <div className="flex items-center gap-3 mb-4">
            {avatar ? (
              <img src={avatar} alt="" className="w-12 h-12 rounded-full object-cover" />
            ) : (
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-semibold ${dark ? "bg-gray-700 text-gray-200" : "bg-[#F5F8FC] text-[#102A43]"}`}
              >
                {(review.user?.name || "?").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <p className={`font-semibold ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
                {review.user?.name || "Guest"}
              </p>
              <p className={`text-xs ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                {review.user?.email || "—"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 mb-4 p-3 rounded-lg border border-dashed border-gray-500/30">
            {thumb ? (
              <img src={thumb} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
            ) : null}
            <div className="min-w-0">
              <p className={`font-semibold text-sm ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
                {dish?.name || dish?.name_km || "—"}
              </p>
              <p className={`text-xs mt-0.5 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                Branch: {review.branch?.name || "—"}
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                <span className={`text-xs font-semibold tabular-nums ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
                  Order: {review.food_order?.order_code || "Unlinked / Walk-in"}
                </span>
                {verified ? (
                  <Tag color="green">Verified Diner</Tag>
                ) : (
                  <Tag>Resort Guest</Tag>
                )}
              </div>
            </div>
          </div>

          <Row label="Order code" dark={dark}>
            <span className="font-mono font-medium">{review.food_order?.order_code || "Unlinked / Walk-in"}</span>
          </Row>
          <Row label="Verified diner" dark={dark}>
            {verified ? "Yes" : "No"}
          </Row>
          <Row label="Rating" dark={dark}>
            <ReviewRating value={review.rating} />
          </Row>
          <Row label="Status" dark={dark}>
            <ReviewStatusBadge status={review.status} dark={dark} />
          </Row>
          <Row label="Title" dark={dark}>
            {review.title?.trim() || "—"}
          </Row>
          <Row label="Review" dark={dark}>
            {review.comment?.trim() || "No written comment."}
          </Row>
          <Row label="Created" dark={dark}>
            {formatWhen(review.created_at)}
          </Row>
          <Row label="Moderated at" dark={dark}>
            {formatWhen(review.moderated_at)}
          </Row>

          {canModerate && (
            <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-dashed border-gray-600/30">
              <Popconfirm
                title="Delete this review?"
                description="This permanently removes the review from the system."
                okText="Delete"
                okButtonProps={{ danger: true, loading: saving && action === "delete" }}
                cancelText="Cancel"
                onConfirm={handleDelete}
                disabled={saving}
              >
                <Button danger disabled={saving} loading={saving && action === "delete"}>
                  Delete
                </Button>
              </Popconfirm>
              {currentStatus !== "rejected" && (
                <Popconfirm
                  title="Reject this review?"
                  description="Guests will not see this review on the website."
                  okText="Reject"
                  okButtonProps={{ danger: true, loading: saving && action === "rejected" }}
                  cancelText="Cancel"
                  onConfirm={() => setStatus("rejected")}
                  disabled={saving}
                >
                  <Button danger disabled={saving}>
                    Reject
                  </Button>
                </Popconfirm>
              )}
              {currentStatus !== "approved" && (
                <Button
                  type="primary"
                  loading={saving && action === "approved"}
                  disabled={saving}
                  onClick={() => setStatus("approved")}
                >
                  Approve
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}