import { Typography } from "antd";
import { CmsMediaUpload } from "../../../components/cms/CmsMediaUpload";
import { useCmsTheme } from "../../../components/cms/cmsTheme";
import { getCmsRow } from "../../../components/cms/websiteContentUtils";
import usePermission from "../../../util/usePermission";

function SectionHeader({ title, description }) {
  const { title: titleCls, pageMuted, sectionDivider } = useCmsTheme();
  return (
    <div className={`pb-4 mb-2 border-b ${sectionDivider}`}>
      <Typography.Title level={5} className={`!mb-0 !font-semibold ${titleCls}`}>
        {title}
      </Typography.Title>
      {description && (
        <p className={`text-xs mt-1.5 max-w-3xl ${pageMuted}`}>{description}</p>
      )}
    </div>
  );
}

/**
 * CMS tab: shared portal background for guest sign-in, register, and password recovery.
 */
export default function AuthPortalTab({ grouped, onReload }) {
  const { can, isAdmin } = usePermission();
  const canEdit = isAdmin || can("admin.resorts.update");

  const cover = getCmsRow(grouped, "auth", "cover_image");

  return (
    <section>
      <SectionHeader
        title="Resident portal cover"
        description="Full-screen background image displayed behind the login, registration, and password recovery cards."
      />
      <CmsMediaUpload
        section="auth"
        fieldKey="cover_image"
        label="Portal cover image"
        currentUrl={cover?.image_url}
        currentId={cover?.id}
        onSaved={onReload}
        accept="image/jpeg,image/png,image/webp,image/gif"
        hint="jpeg / png / webp / gif · max 10MB"
        readOnly={!canEdit}
      />
    </section>
  );
}