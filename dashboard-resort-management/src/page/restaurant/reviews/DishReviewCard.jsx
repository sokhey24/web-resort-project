import { Button, Tag } from "antd";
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

function dishThumb(review) {
  const item = review.menu_item || review.menuItem;
  return imageUrl(item?.image_url || item?.image);
}

export default function DishReviewCard({ review, onView }) {
  const dark = useDarkMode();
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const bodyText = dark ? "text-gray-300" : "text-[#486581]";
  const card = dark ? "bg-gray-800 border-gray-700 hover:bg-gray-700/40" : "bg-white border-[#D9E2EC] hover:bg-[#F5F8FC]";
  const avatar = imageUrl(review.user?.profile_image_url || review.user?.profile_image);
  const initials = (review.user?.name || "?").slice(0, 1).toUpperCase();
  const dish = review.menu_item || review.menuItem;
  const dishName = dish?.name || dish?.name_km || "Menu item";
  const thumb = dishThumb(review);
  const branchName = review.branch?.name || "—";
  const orderCode = review.food_order?.order_code;
  const title = review.title?.trim() || "Dish review";
  const verified = review.verified_diner === true || review.is_verified === true;

  return (
    <article className={`rounded-xl border p-4 flex flex-col min-h-[280px] transition-colors duration-200 ${card}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          {avatar ? (
            <img src={avatar} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
          ) : (
            <div
              className={`w-11 h-11 rounded-full shrink-0 flex items-center justify-center text-sm font-semibold ${dark ? "bg-gray-700 text-gray-200" : "bg-[#F5F8FC] text-[#102A43]"}`}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <p className={`font-semibold text-sm truncate ${titleCls}`}>{review.user?.name || "Guest"}</p>
            {review.user?.email ? (
              <a
                href={`mailto:${review.user.email}`}
                className={`text-xs truncate block hover:underline ${subText}`}
                onClick={(e) => e.stopPropagation()}
              >
                {review.user.email}
              </a>
            ) : (
              <p className={`text-xs truncate ${subText}`}>—</p>
            )}
          </div>
        </div>
        <ReviewStatusBadge status={review.status} dark={dark} />
      </div>

      <div className="flex items-center gap-3 mb-3 min-w-0">
        {thumb ? (
          <img src={thumb} alt="" className="w-14 h-14 rounded-lg object-cover border border-gray-600/20 shrink-0" />
        ) : (
          <div
            className={`w-14 h-14 rounded-lg shrink-0 flex items-center justify-center text-xs font-medium ${dark ? "bg-gray-700 text-gray-300" : "bg-[#F5F8FC] text-[#829AB1]"}`}
          >
            No img
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-semibold truncate ${titleCls}`} title={dishName}>
            {dishName}
          </p>
          <p className={`text-xs font-medium truncate mt-0.5 ${subText}`} title={branchName}>
            Branch: {branchName}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span
              className={`text-xs font-semibold tabular-nums ${orderCode ? titleCls : subText}`}
              title={orderCode ? `Food order ${orderCode}` : "No linked order"}
            >
              Order: {orderCode || "—"}
            </span>
            {verified ? (
              <Tag color="green" className="text-[10px] m-0 leading-tight">
                Verified Diner
              </Tag>
            ) : (
              <Tag className="text-[10px] m-0 leading-tight">Resort Guest</Tag>
            )}
          </div>
        </div>
      </div>

      <div className={`mb-2 ${titleCls}`}>
        <ReviewRating value={review.rating} />
      </div>

      <h3 className={`text-sm font-semibold mb-1 break-words ${titleCls}`}>{title}</h3>
      <p className={`text-sm mb-3 line-clamp-3 break-words flex-1 ${bodyText}`}>
        {review.comment?.trim() || "No written comment."}
      </p>

      <div
        className={`flex items-end justify-between gap-2 mt-auto pt-2 border-t ${dark ? "border-gray-700" : "border-[#D9E2EC]"}`}
      >
        <p className={`text-xs min-w-0 ${subText}`}>{formatWhen(review.created_at)}</p>
        <Button size="small" onClick={() => onView?.(review)}>
          View
        </Button>
      </div>
    </article>
  );
}