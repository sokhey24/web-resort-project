import { MdClose, MdEdit, MdDelete, MdPeople, MdSquareFoot, MdHotel, MdLayers, MdCheckCircle, MdImage } from "react-icons/md";
import { Button, Image } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import { RoomStatusBadge } from "./RoomStatus.jsx";
import { PriceWithDiscount } from "./RoomPrice.jsx";
import ReviewRating from "./reviews/ReviewRating";
import {
  effectiveDiscountPercent,
  primaryRoomImage,
  tableActionClass,
  roomFeatures,
  roomImageSrc,
  roomTypeAmenities,
  roomPageTitleClass,
  roomPageSubTextClass,
  roomCardClass,
  roomDividerClass,
  roomMutedSurfaceClass,
} from "./roomHelpers";

export default function RoomFeatureChips({ room, compact = false }) {
  const dark = useDarkMode();
  return <AmenityChips names={roomFeatures(room)} compact={compact} dark={dark} />;
}

export function RoomTypeAmenityChips({ type, facilities = [], compact = false }) {
  const dark = useDarkMode();
  return <AmenityChips names={roomTypeAmenities(type, facilities)} compact={compact} dark={dark} />;
}

function AmenityChips({ names, compact, dark }) {
  if (!names.length) {
    return <p className={`text-xs ${roomPageSubTextClass(dark)}`}>No amenities listed</p>;
  }
  const shown = compact ? names.slice(0, 4) : names;
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((name) => (
        <span
          key={name}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium ${
            compact ? "text-[10px]" : "text-xs"
          } ${dark ? "bg-gray-700 text-gray-200" : "bg-brand-surface-light text-brand-navy"}`}
        >
          {!compact && <MdCheckCircle size={14} className={dark ? "text-green-400" : "text-green-500"} />}
          {name}
        </span>
      ))}
      {compact && names.length > 4 && (
        <span className={`text-[10px] ${roomPageSubTextClass(dark)}`}>+{names.length - 4}</span>
      )}
    </div>
  );
}

export function RoomFeaturePanel({ room, reviews = [], onClose, onEdit, onDelete, canEdit, canDelete }) {
  const dark = useDarkMode();
  if (!room) return null;

  const avgRating = reviews.length
    ? reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length
    : 0;

  const card = roomCardClass(dark);
  const titleCls = roomPageTitleClass(dark);
  const subText = roomPageSubTextClass(dark);
  const bodyText = dark ? "text-gray-200" : "text-brand-navy";
  const divider = roomDividerClass(dark);
  const metaBg = dark ? "bg-gray-700/50 border-gray-600" : "bg-brand-surface-light border-brand-border-light";
  const emptyImg = roomMutedSurfaceClass(dark);
  const images = Array.isArray(room.images) ? room.images : [];
  const primaryRecord =
    images.find((img) => img.is_primary) || images[0] || room.room_type?.images?.[0] || null;
  const image = primaryRoomImage(room);
  const extraImages = images.filter((img) => primaryRecord?.id != null && img.id !== primaryRecord.id);
  const features = roomFeatures(room);
  const type = room.room_type ?? {};
  const location = [room.resort?.name, room.branch?.name].filter(Boolean).join(" • ") || "—";
  const description = room.notes || type.description || "No description provided.";

  const stats = [
    { icon: <MdSquareFoot size={18} aria-hidden />, label: "Room Size", value: type.size_sqm ? `${type.size_sqm} m²` : "—" },
    { icon: <MdPeople size={18} aria-hidden />, label: "Capacity", value: type.max_occupancy != null ? `${type.max_occupancy} guests` : "—" },
    { icon: <MdHotel size={18} aria-hidden />, label: "Bed Type", value: type.bed_type || "—" },
    { icon: <MdLayers size={18} aria-hidden />, label: "Floor", value: room.floor ? `Floor ${room.floor}` : "—" },
  ];

  return (
    <Image.PreviewGroup>
    <article className={`rounded-2xl shadow-sm border overflow-hidden transition flex flex-col md:flex-row items-start ${card}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className={`w-full md:w-[44%] md:shrink-0 flex flex-col md:self-start md:border-r ${divider}`}>
      <div className="relative h-56 md:h-72 overflow-hidden shrink-0 w-full">
        {image ? (
          <Image
            src={image}
            alt={`Room ${room.room_number}`}
            wrapperClassName="!block w-full h-full"
            className="!w-full !h-full object-cover"
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            rootClassName="w-full h-full"
          />
        ) : (
          <div className={`h-full flex flex-col items-center justify-center gap-2 ${emptyImg}`}>
            <MdImage size={36} aria-hidden />
            <span className="text-sm font-medium">No room image</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-transparent" />
        <Button
          type="text"
          shape="circle"
          aria-label="Close room details"
          icon={<MdClose size={16} />}
          onClick={onClose}
          className="!absolute top-3 right-3 z-10 !bg-black/55 hover:!bg-black/75 !text-white !border-0 !shadow-sm focus-visible:!ring-2 focus-visible:!ring-white"
        />
        <div className="absolute bottom-3 left-3 z-10">
          <RoomStatusBadge status={room.status} dark={dark} />
        </div>
      </div>

        {extraImages.length > 0 && (
          <section className="p-3">
            <h4 className={`text-xs font-semibold uppercase tracking-wide mb-2 ${subText}`}>Additional images</h4>
            <div className="grid grid-cols-3 gap-2">
              {extraImages.map((img) => {
                const src = roomImageSrc(img);
                return src ? (
                  <Image
                    key={img.id}
                    src={src}
                    alt={`Room ${room.room_number} additional photo`}
                    wrapperClassName="!block w-full"
                    className={`!aspect-[4/3] !w-full rounded-lg object-cover border transition hover:opacity-90 ${dark ? "border-brand-border-dark" : "border-brand-border-light"}`}
                    style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }}
                  />
                ) : null;
              })}
            </div>
          </section>
        )}
      </div>

      <div className="p-4 sm:p-5 flex-1 min-w-0">
        <header className="mb-4">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div className="min-w-0">
              <h3 className={`text-xl sm:text-2xl font-bold leading-tight ${titleCls}`}>{type.name || "Room"}</h3>
              <p className={`text-sm font-medium ${subText}`}>Room No. {room.room_number}</p>
            </div>
            {(canEdit || canDelete) && (
              <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
                {canEdit && (
                  <Button type="text" className={tableActionClass(dark, "edit")} onClick={() => onEdit?.(room)}>
                    <MdEdit size={14} aria-hidden /> Edit
                  </Button>
                )}
                {canDelete && (
                  <Button type="text" className={tableActionClass(dark, "danger")} onClick={() => onDelete?.(room)}>
                    <MdDelete size={14} aria-hidden /> Delete
                  </Button>
                )}
              </div>
            )}
          </div>
          <div className={`mt-1.5 ${bodyText}`}>
            <ReviewRating value={avgRating} count={reviews.length} size={16} />
          </div>
          <p className={`text-xs mt-1.5 ${subText}`}>{location}</p>
        </header>

        <div className={`mb-4 pb-4 border-b ${divider}`}>
          <p className={`text-2xl sm:text-3xl font-extrabold leading-none tracking-tight ${titleCls}`}>
            <PriceWithDiscount
              room={room}
              percent={effectiveDiscountPercent(room)}
              dark={dark}
            />
          </p>
          <p className={`text-xs mt-1.5 uppercase tracking-wide ${subText}`}>per night</p>
        </div>

        <div className={`grid grid-cols-2 gap-2.5 mb-4 pb-4 border-b ${divider}`}>
          {stats.map((s) => (
            <div key={s.label} className={`rounded-xl border p-3 flex items-start gap-2.5 min-w-0 ${metaBg}`}>
              <span className={`mt-0.5 shrink-0 ${subText}`}>{s.icon}</span>
              <div className="min-w-0">
                <p className={`text-[10px] font-semibold uppercase tracking-wider mb-0.5 ${subText}`}>{s.label}</p>
                <p className={`text-sm font-semibold truncate ${bodyText}`}>{s.value}</p>
              </div>
            </div>
          ))}
        </div>

        <section className={`mb-4 pb-4 border-b ${divider}`}>
          <h4 className={`text-xs font-semibold uppercase tracking-wide mb-2 ${subText}`}>Description</h4>
          <div className={`h-px mb-2.5 ${dark ? "bg-brand-border-dark" : "bg-brand-border-light"}`} />
          <p className={`text-sm leading-relaxed max-h-32 overflow-y-auto pr-1 ${bodyText}`}>
            {description}
          </p>
        </section>

        <section className="mb-5">
          <h4 className={`text-xs font-semibold uppercase tracking-wide mb-2.5 ${subText}`}>Amenities</h4>
          <AmenityChips names={features} compact={false} dark={dark} />
        </section>

      </div>
    </article>
    </Image.PreviewGroup>
  );
}
