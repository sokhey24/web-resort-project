import {
  fetchBranch,
  fetchBranchRooms,
  fetchBranches,
  fetchGalleryPhotos,
  fetchResort,
  fetchResortGallery,
  fetchResorts,
  fetchRoom,
  fetchRooms,
  fetchRoomTypes,
} from '../../services/api/catalogApi.js';
import {
  mapBranchDetailFromApi,
  mapBranchFromApi,
  mapGalleryPhotoFromApi,
  mapResortDetailFromApi,
  mapResortFromApi,
  mapRoomFromApi,
} from '../../util/mapCatalog.js';

export async function queryBranchesPage(params) {
  const payload = await fetchBranches(params);
  const rows = (payload?.data ?? []).map(mapBranchFromApi).filter(Boolean);
  return { rows, meta: payload };
}

/** Lightweight branch row — cacheable independently of room inventory. */
export async function queryBranchDetail(branchId) {
  const branchRow = await fetchBranch(branchId);
  return mapBranchDetailFromApi(branchRow);
}

export async function queryBranchRooms(branchId, stayParams = {}) {
  const roomsPayload = await fetchBranchRooms(branchId, { per_page: 50, ...stayParams });
  return (roomsPayload?.data ?? []).map(mapRoomFromApi).filter(Boolean);
}

/** @deprecated Prefer separate `queryBranchDetail` + `queryBranchRooms` for progressive UI. */
export async function queryBranchDetailBundle(branchId, stayParams = {}) {
  const [resort, rooms] = await Promise.all([
    queryBranchDetail(branchId),
    queryBranchRooms(branchId, stayParams),
  ]);
  return { resort, rooms };
}

export async function queryResortsPage(params) {
  const payload = await fetchResorts(params);
  const rows = (payload?.data ?? []).map(mapResortFromApi).filter(Boolean);
  return { rows, meta: payload };
}

export async function queryResortDetailBundle(resortId) {
  const [resortRow, roomsPayload, gallery] = await Promise.all([
    fetchResort(resortId),
    fetchRooms({ resort_id: resortId, per_page: 50 }),
    fetchResortGallery(resortId).catch(() => []),
  ]);

  const mappedResort = mapResortDetailFromApi(resortRow, gallery);
  const mappedRooms = (roomsPayload?.data ?? []).map(mapRoomFromApi).filter(Boolean);

  return { resort: mappedResort, rooms: mappedRooms };
}

export async function queryRoomsPage(params, { signal } = {}) {
  const payload = await fetchRooms(params, { signal });
  const rows = (payload?.data ?? []).map(mapRoomFromApi).filter(Boolean);
  return { rows, meta: payload };
}

export async function queryRoomDetail(roomId, { signal } = {}) {
  const row = await fetchRoom(roomId, { signal });
  return mapRoomFromApi(row);
}

export async function queryRoomTypes(params) {
  const payload = await fetchRoomTypes(params);
  return payload?.data ?? [];
}

export async function queryGalleryPhotos() {
  const rows = await fetchGalleryPhotos();
  return (Array.isArray(rows) ? rows : []).map(mapGalleryPhotoFromApi).filter(Boolean);
}
