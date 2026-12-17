import axios from "axios";
import { message } from "antd";
import config from "./config";
import { getToken, clearAdminSession, isAuthApiPath, wipeClientStorage } from "./auth";
import { useBranchStore } from "../store/useBranchStore";
import { ProfileStore } from "../store/ProfileStore";
import { hasGlobalBranchAccess } from "./branchScope";

function profileHasGlobalBranchAccess() {
  const { profile, roles } = ProfileStore.getState();
  return hasGlobalBranchAccess(profile, roles);
}

export const requestInstance = axios.create({
  baseURL: config.base_url,
  timeout: 30000,
});

requestInstance.interceptors.request.use(
  (cfg) => {
    const { selectedBranchId, branchScopeLocked } = useBranchStore.getState();
    const globalBranch = profileHasGlobalBranchAccess();
    const shouldScopeBranch = selectedBranchId && (!globalBranch || branchScopeLocked);

    cfg.headers = cfg.headers || {};
    cfg.headers["X-Solara-Client"] = "resort-dashboard";

    if (shouldScopeBranch) {
      const urlHasBranch = /(?:\?|&)branch_id=/.test(cfg.url ?? "");
      cfg.params = cfg.params || {};
      if (!urlHasBranch && cfg.params.branch_id === undefined) {
        cfg.params.branch_id = selectedBranchId;
      }

      const method = (cfg.method || "").toLowerCase();
      if (["post", "put", "patch"].includes(method)) {
        if (cfg.data instanceof FormData) {
          if (!cfg.data.has("branch_id")) {
            cfg.data.append("branch_id", selectedBranchId);
          }
        } else if (typeof cfg.data === "object" && cfg.data !== null) {
          if (cfg.data.branch_id === undefined) {
            cfg.data.branch_id = selectedBranchId;
          }
        }
      }
    }

    return cfg;
  },
  (error) => Promise.reject(error),
);

const getLang = () => {
  try {
    const store = JSON.parse(localStorage.getItem("solara_admin_lang"));
    return store?.state?.language || "km";
  } catch {
    return "km";
  }
};

let handlingSessionExpiry = false;
let lastServiceUnavailableNotice = 0;
const SERVICE_UNAVAILABLE_COOLDOWN_MS = 5000;

function isTokenVersionRevoked(payload) {
  const code = payload?.code;
  const text = String(payload?.message ?? "");
  return (
    code === "token_version" ||
    /credentials have changed/i.test(text) ||
    /permissions have been updated/i.test(text)
  );
}

function handleSessionExpired(requestUrl, hadToken, payload = {}) {
  if (!hadToken || isAuthApiPath(requestUrl)) {
    return;
  }
  if (handlingSessionExpiry) {
    return;
  }
  handlingSessionExpiry = true;

  const revoked = isTokenVersionRevoked(payload);

  wipeClientStorage();
  clearAdminSession();
  window.dispatchEvent(new CustomEvent("admin:session-expired"));

  const path = window.location.pathname || "";
  const onLoginRoute = path === "/login" || path.endsWith("/login");
  if (!onLoginRoute) {
    const next = `${window.location.pathname}${window.location.search}`;
    const from = next && next !== "/" ? `&from=${encodeURIComponent(next)}` : "";
    const reason = revoked ? "revoked" : "expired";
    if (revoked) {
      message.warning("Your access permissions have been updated by an administrator. Please sign in again.");
    }
    window.location.assign(`/login?session=${reason}${from}`);
  }

  window.setTimeout(() => {
    handlingSessionExpiry = false;
  }, 1500);
}

/** @returns {boolean} True when the caller should ignore the result (stale / aborted fetch). */
export function isRequestAborted(result) {
  return result?.aborted === true;
}

/** GET binary response (e.g. PDF) with auth + branch scope interceptors. */
export async function downloadFile(url = "") {
  const token = getToken();
  try {
    const response = await requestInstance.get(url, {
      responseType: "blob",
      headers: {
        Accept: "application/pdf",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    const blob = response.data;
    if (!(blob instanceof Blob)) {
      throw new Error("Download failed");
    }
    if (blob.type?.includes("application/json")) {
      const text = await blob.text();
      const body = JSON.parse(text);
      throw new Error(body?.message ?? body?.errors?.message ?? "Download failed");
    }
    return blob;
  } catch (error) {
    const data = error?.response?.data;
    if (data instanceof Blob && data.type?.includes("application/json")) {
      const text = await data.text();
      try {
        const body = JSON.parse(text);
        throw new Error(body?.message ?? body?.errors?.message ?? "Download failed");
      } catch (parseErr) {
        if (!(parseErr instanceof SyntaxError)) {
          throw parseErr;
        }
      }
    }
    if (error?.response?.status === 403) {
      throw new Error("You do not have permission to download this file.");
    }
    if (error?.response?.status === 404) {
      throw new Error("PDF is not available yet.");
    }
    throw error instanceof Error ? error : new Error("Download failed");
  }
}

export const request = (url = "", method = "", data = {}, options = {}) => {
  const token = getToken();
  const currentLang = getLang();
  let headers = {
    Accept: "application/json",
    "Accept-Language": currentLang,
    "X-Solara-Client": "resort-dashboard",
  };
  if (!(data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const isLargeUpload = data instanceof FormData;
  const methodLower = String(method).toLowerCase();
  const axiosConfig = {
    url,
    method,
    headers,
    timeout: isLargeUpload ? 0 : 30000,
  };
  if (options?.signal) {
    axiosConfig.signal = options.signal;
  }
  if (methodLower === "get" || methodLower === "head") {
    axiosConfig.params =
      data && typeof data === "object" && !(data instanceof FormData) ? data : {};
  } else {
    axiosConfig.data = data;
  }
  return requestInstance(axiosConfig)
    .then((res) => res.data)
    .catch((error) => {
      if (
        error?.code === "ERR_CANCELED" ||
        error?.name === "CanceledError" ||
        error?.name === "AbortError"
      ) {
        return { aborted: true };
      }
      const response = error.response;
      if (response) {
        const { status, data } = response;
        let errors = {};
        // Transient DB/outage — never clear a valid admin session (only 401 does that).
        if (status === 503) {
          errors.message =
            data?.message ?? "Service unavailable. Please try again later.";
          if (token && !isAuthApiPath(url)) {
            const now = Date.now();
            if (now - lastServiceUnavailableNotice > SERVICE_UNAVAILABLE_COOLDOWN_MS) {
              lastServiceUnavailableNotice = now;
              message.warning(errors.message);
            }
          }
          return { status, errors };
        }
        if (status === 401) {
          handleSessionExpired(url, Boolean(token), data);
        }
        if (status === 401) errors.message = data?.message ?? "Invalid email or password.";
        if (status === 403) errors.message = data?.message ?? "Forbidden. You do not have permission to perform this action.";
        if (status === 422) errors.message = data?.message ?? "Validation failed.";
        if (status === 409) errors.message = data?.message ?? "This action conflicts with existing data.";
        if (status === 429) errors.message = data?.message ?? "Too many requests. Please wait before trying again.";
        if (status === 500) errors.message = data?.message ?? "Server Error. Please try again later.";
        if (data?.error) {
          errors.message = data.error === "Unauthorized" ? "Invalid email or password." : data.error;
        }
        if (data?.message && !errors.message) errors.message = data.message;
        if (data?.errors) {
          Object.keys(data.errors).forEach((key) => {
            errors[key] = { help: data.errors[key][0], validateStatus: "warning" };
          });
        }
        return { status, errors };
      }
      return { status: 0, errors: { message: "Cannot connect to server. Please make sure the server is running." } };
    });
};

export const GENERAL_SETTINGS_URL = "admin/settings/general";

/** GET /api/admin/settings/general */
export const fetchGeneralSettings = () => request(GENERAL_SETTINGS_URL, "get");

/**
 * PUT /api/admin/settings/general (JSON)
 * POST /api/admin/settings/general (multipart logo upload / remove)
 */
export const saveGeneralSettings = (payload) => {
  if (payload instanceof FormData) {
    if (!payload.has("_method")) {
      payload.append("_method", "PUT");
    }
    return request(GENERAL_SETTINGS_URL, "post", payload);
  }
  return request(GENERAL_SETTINGS_URL, "put", payload);
};

export const UI_TRANSLATIONS_URL = "admin/settings/ui-translations";

/** GET /api/admin/settings/ui-translations */
export const fetchUiTranslations = () => request(UI_TRANSLATIONS_URL, "get");

/** PUT /api/admin/settings/ui-translations */
export const saveUiTranslations = (translations) =>
  request(UI_TRANSLATIONS_URL, "put", { translations });

/** POST /api/admin/settings/ui-translations/key */
export const createUiTranslationKey = (payload) =>
  request(`${UI_TRANSLATIONS_URL}/key`, "post", payload);

/** POST /api/admin/settings/ui-translations/reset */
export const resetUiTranslations = (payload) =>
  request(`${UI_TRANSLATIONS_URL}/reset`, "post", payload);

export const EMAIL_CAMPAIGN_SETTINGS_URL = "admin/settings/email-campaigns";

/** GET /api/admin/settings/email-campaigns */
export const fetchEmailCampaignSettings = () => request(EMAIL_CAMPAIGN_SETTINGS_URL, "get");

/** PUT /api/admin/settings/email-campaigns */
export const saveEmailCampaignSettings = (payload) => request(EMAIL_CAMPAIGN_SETTINGS_URL, "put", payload);

export const LEGAL_DOCUMENTS_URL = "admin/legal-documents";

/** GET /api/admin/legal-documents */
export const fetchLegalDocuments = () => request(LEGAL_DOCUMENTS_URL, "get");

/** PUT /api/admin/legal-documents/{slug} */
export const saveLegalDocument = (slug, payload) =>
  request(`${LEGAL_DOCUMENTS_URL}/${encodeURIComponent(slug)}`, "put", payload);

/** POST /api/admin/legal-documents/{slug}/cover (multipart) */
export async function uploadLegalDocumentCover(slug, file) {
  const fd = new FormData();
  fd.append("image", file);
  const axios = (await import("axios")).default;
  const configMod = (await import("./config.js")).default;
  const { getToken } = await import("./auth.js");
  try {
    const { data } = await axios.post(
      `${configMod.base_url}${LEGAL_DOCUMENTS_URL}/${encodeURIComponent(slug)}/cover`,
      fd,
      {
        headers: {
          "Content-Type": "multipart/form-data",
          ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        },
        timeout: 0,
      }
    );
    return data;
  } catch (err) {
    const message = err?.response?.data?.message ?? err?.message ?? "Upload failed";
    return { errors: { message } };
  }
}
