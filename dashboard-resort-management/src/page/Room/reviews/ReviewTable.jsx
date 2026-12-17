import { useMemo } from "react";
import { Button, Table } from "antd";
import { useDarkMode } from "../../../util/DarkModeContext";
import { imageUrl } from "../roomHelpers";
import ReviewRating from "./ReviewRating";
import ReviewStatusBadge from "./ReviewStatusBadge";
import { formatReviewWhen } from "./reviewFormatters";

function GuestCell({ review, dark }) {
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const avatar = imageUrl(review.user?.profile_image);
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

function roomLine(review) {
  return (
    [
      review.room?.room_number ? `Room ${review.room.room_number}` : null,
      review.room?.room_type?.name,
    ]
      .filter(Boolean)
      .join(" • ") || "Room unavailable"
  );
}

function locationLine(review) {
  return [review.resort?.name, review.branch?.name].filter(Boolean).join(" • ") || "—";
}

export default function ReviewTable({ reviews, loading, onView }) {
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
        title: "Room",
        key: "room",
        width: 160,
        render: (_, review) => <span className={`text-sm ${subText}`}>{roomLine(review)}</span>,
      },
      {
        title: "Location",
        key: "location",
        width: 180,
        render: (_, review) => <span className={`text-sm ${subText}`}>{locationLine(review)}</span>,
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
        width: 160,
        render: (_, review) => (
          <span className={`text-sm font-semibold break-words whitespace-normal ${titleCls}`}>
            {review.title?.trim() || "Customer review"}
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
        title: "Booking",
        key: "booking",
        width: 130,
        render: (_, review) => (
          <span className={`text-sm tabular-nums ${review.booking?.booking_code ? titleCls : subText}`}>
            {review.booking?.booking_code ? review.booking.booking_code : "—"}
          </span>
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
      scroll={{ x: 1400 }}
      className="review-data-table"
    />
  );
}