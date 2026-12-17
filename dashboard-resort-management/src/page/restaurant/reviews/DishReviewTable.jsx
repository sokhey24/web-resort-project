import { useMemo } from "react";
import { Button, Table, Tag } from "antd";
import { useDarkMode } from "../../../util/DarkModeContext";
import { imageUrl } from "../../Room/roomHelpers";
import ReviewRating from "../../Room/reviews/ReviewRating";
import ReviewStatusBadge from "../../Room/reviews/ReviewStatusBadge";
import { formatReviewWhen } from "../../Room/reviews/reviewFormatters";

function GuestCell({ review, dark }) {
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const avatar = imageUrl(review.user?.profile_image_url || review.user?.profile_image);
  const initials = (review.user?.name || "?").slice(0, 1).toUpperCase();

  return (
    <div className="flex items-center gap-2.5 min-w-[160px] max-w-[220px]">
      {avatar ? (
        <img src={avatar} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
      ) : (
        <div
          className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-xs font-semibold ${
            dark ? "bg-gray-700 text-gray-200" : "bg-[#F5F8FC] text-[#102A43]"
          }`}
        >
          {initials}
        </div>
      )}
      <div className="min-w-0">
        <p className={`font-semibold text-sm truncate ${titleCls}`}>{review.user?.name || "Guest"}</p>
        {review.user?.email ? (
          <a href={`mailto:${review.user.email}`} className={`text-xs truncate block hover:underline ${subText}`}>
            {review.user.email}
          </a>
        ) : (
          <p className={`text-xs truncate ${subText}`}>—</p>
        )}
      </div>
    </div>
  );
}

function dishThumb(review) {
  const item = review.menu_item || review.menuItem;
  return imageUrl(item?.image_url || item?.image);
}

function dishName(review) {
  const dish = review.menu_item || review.menuItem;
  return dish?.name || dish?.name_km || "Menu item";
}

export default function DishReviewTable({ reviews, loading, onView }) {
  const dark = useDarkMode();
  const bodyText = dark ? "text-gray-300" : "text-[#486581]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";

  const columns = useMemo(
    () => [
      {
        title: "Guest",
        key: "guest",
        width: 220,
        fixed: "left",
        render: (_, review) => <GuestCell review={review} dark={dark} />,
      },
      {
        title: "Dish",
        key: "dish",
        width: 200,
        render: (_, review) => {
          const thumb = dishThumb(review);
          const name = dishName(review);
          return (
            <div className="flex items-center gap-2 min-w-[160px] max-w-[220px]">
              {thumb ? (
                <img
                  src={thumb}
                  alt=""
                  className="w-11 h-11 rounded-lg object-cover border border-gray-600/20 shrink-0"
                />
              ) : (
                <div
                  className={`w-11 h-11 rounded-lg shrink-0 flex items-center justify-center text-[10px] font-medium ${
                    dark ? "bg-gray-700 text-gray-300" : "bg-[#F5F8FC] text-[#829AB1]"
                  }`}
                >
                  No img
                </div>
              )}
              <p className={`text-sm font-semibold break-words whitespace-normal m-0 ${titleCls}`} title={name}>
                {name}
              </p>
            </div>
          );
        },
      },
      {
        title: "Branch",
        key: "branch",
        width: 140,
        render: (_, review) => (
          <span className={`text-sm ${subText}`}>{review.branch?.name || "—"}</span>
        ),
      },
      {
        title: "Order",
        key: "order",
        width: 120,
        render: (_, review) => {
          const orderCode = review.food_order?.order_code;
          return (
            <span
              className={`text-sm font-semibold tabular-nums ${orderCode ? titleCls : subText}`}
              title={orderCode ? `Food order ${orderCode}` : "No linked order"}
            >
              {orderCode || "—"}
            </span>
          );
        },
      },
      {
        title: "Diner",
        key: "diner",
        width: 120,
        render: (_, review) => {
          const verified = review.verified_diner === true || review.is_verified === true;
          return verified ? (
            <Tag color="green" className="text-[10px] m-0 leading-tight">
              Verified Diner
            </Tag>
          ) : (
            <Tag className="text-[10px] m-0 leading-tight">Resort Guest</Tag>
          );
        },
      },
      {
        title: "Rating",
        key: "rating",
        width: 120,
        render: (_, review) => (
          <div className={titleCls}>
            <ReviewRating value={review.rating} size={14} />
          </div>
        ),
      },
      {
        title: "Title",
        key: "title",
        width: 140,
        render: (_, review) => (
          <span className={`text-sm font-semibold break-words whitespace-normal ${titleCls}`}>
            {review.title?.trim() || "Dish review"}
          </span>
        ),
      },
      {
        title: "Comment",
        key: "comment",
        width: 280,
        render: (_, review) => (
          <p className={`text-sm break-words whitespace-normal leading-relaxed m-0 min-w-[200px] max-w-[360px] ${bodyText}`}>
            {review.comment?.trim() || "No written comment."}
          </p>
        ),
      },
      {
        title: "Status",
        key: "status",
        width: 120,
        render: (_, review) => <ReviewStatusBadge status={review.status} dark={dark} />,
      },
      {
        title: "Submitted",
        key: "created_at",
        width: 160,
        render: (_, review) => (
          <span className={`text-xs whitespace-nowrap ${subText}`}>{formatReviewWhen(review.created_at)}</span>
        ),
      },
      {
        title: "Action",
        key: "action",
        width: 88,
        fixed: "right",
        render: (_, review) => (
          <Button size="small" onClick={() => onView?.(review)}>
            View
          </Button>
        ),
      },
    ],
    [dark, bodyText, subText, titleCls, onView]
  );

  return (
    <Table
      rowKey="id"
      size="small"
      loading={loading}
      columns={columns}
      dataSource={reviews}
      pagination={false}
      scroll={{ x: 1550 }}
      className="review-data-table"
    />
  );
}