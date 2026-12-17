import { resolveStorageUrl } from './media.js';

function avatarFallback(name) {
  const label = encodeURIComponent(name || 'Guest');
  return `https://ui-avatars.com/api/?name=${label}&background=d4af37&color=1a1a1a&size=128`;
}

export function mapGuestReviewFromApi(review) {
  if (!review) return null;

  const user = review.user || {};
  const room = review.room || {};
  const roomType = room.room_type || room.roomType || {};
  const resort = review.resort || {};
  const branch = review.branch || {};

  const guestName = user.name || 'Guest';
  const resolvedUrl =
    resolveStorageUrl(user.profile_image_url) || resolveStorageUrl(user.profile_image);

  const roomTypeName = roomType.name || '';
  const roomNumber = room.room_number || '';
  const roomName = roomTypeName || 'Room';

  return {
    id: review.id,
    guestName,
    avatar: resolvedUrl || avatarFallback(guestName),
    rating: Math.round(Number(review.rating) || 0),
    title: review.title?.trim() || '',
    comment: review.comment?.trim() || '',
    roomName,
    roomNumber,
    roomLabel:
      roomTypeName && roomNumber
        ? `${roomTypeName} · Room ${roomNumber}`
        : roomTypeName || (roomNumber ? `Room ${roomNumber}` : ''),
    resortName: resort.name || '',
    branchId: branch.id ?? review.branch_id ?? null,
    branch_id: branch.id ?? review.branch_id ?? null,
    branchName: branch.name || '',
    locationLabel: [resort.name, branch.name].filter(Boolean).join(' · '),
    createdAt: review.created_at || null,
    status: review.status || null,
    roomId: review.room_id ?? room.id ?? null,
  };
}

function parseGuestReviewsPagination(payload) {
  const pageMeta = payload?.meta && typeof payload.meta === 'object' ? payload.meta : {};
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const total = Number(pageMeta.total) || rows.length;
  const perPage = Number(pageMeta.per_page) || rows.length || 10;
  const currentPage = Number(pageMeta.current_page) || 1;
  const lastPage = Number(pageMeta.last_page) || Math.max(1, Math.ceil(total / perPage));
  const startIndex = total === 0 ? 0 : (currentPage - 1) * perPage + 1;
  const endIndex = Math.min(total, currentPage * perPage);

  return {
    page: currentPage,
    perPage,
    total,
    totalPages: lastPage,
    startIndex,
    endIndex,
  };
}

export function mapGuestReviewsPage(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const summaryRaw = payload?.summary && typeof payload.summary === 'object' ? payload.summary : null;

  const summary = summaryRaw
    ? {
        averageRating: Number(summaryRaw.average_rating ?? summaryRaw.averageRating) || 0,
        totalReviews: Number(summaryRaw.total_reviews ?? summaryRaw.totalReviews) || 0,
        distribution:
          summaryRaw.distribution && typeof summaryRaw.distribution === 'object'
            ? [5, 4, 3, 2, 1].reduce((acc, star) => {
                acc[star] = Number(summaryRaw.distribution[star]) || 0;
                return acc;
              }, {})
            : null,
      }
    : null;

  const pagination = parseGuestReviewsPagination(payload);

  return {
    rows: rows.map(mapGuestReviewFromApi).filter(Boolean),
    meta: payload,
    summary,
    pagination,
  };
}
