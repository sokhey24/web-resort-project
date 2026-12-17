import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Spin, Button } from "antd";
import { useNavigate } from "react-router-dom";
import { request } from "../../../util/request";
import { withBranchScope } from "../../../util/withBranchScope";
import { useBranchStore } from "../../../store/useBranchStore";
import { fmtDateTime } from "../../../util/fmtDateTime";
import { asList } from "../../Room/roomHelpers";
import { Card, StatusBadge } from "./DashboardShared";

const OPS_FILTERS = [
  { key: "checkin_today", label: "Check-ins Today" },
  { key: "checkout_today", label: "Check-outs Today" },
  { key: "checked_in", label: "In-house Guests" },
];

function DashboardOperationsTable({ dark }) {
  const navigate = useNavigate();
  const selectedBranchId = useBranchStore((state) => state.selectedBranchId);
  const [filter, setFilter] = useState("checkin_today");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    const url = withBranchScope(`admin/bookings?filter=${filter}&per_page=50`, selectedBranchId);
    const res = await request(url, "get");
    if (seq !== requestSeq.current) return;
    if (!res?.errors) setRows(asList(res));
    else setRows([]);
    setLoading(false);
  }, [filter, selectedBranchId]);

  useEffect(() => {
    load();
  }, [load, selectedBranchId]);

  const filterBtn = dark ? "text-gray-400 hover:text-gray-200" : "text-[#486581] hover:text-[#102A43]";
  const filterAct = dark ? "bg-gray-600 text-gray-100 shadow" : "bg-white text-[#102A43] shadow";
  const filterBg = dark ? "bg-gray-700" : "bg-[#F5F8FC]";

  return (
    <Card
      title="Today's Operations"
      dark={dark}
      className="mt-4"
    >
      <div className={`flex flex-wrap gap-1 rounded-lg p-1 mb-4 ${filterBg}`}>
        {OPS_FILTERS.map((f) => (
          <Button
            key={f.key}
            type="text"
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              filter === f.key ? filterAct : filterBtn
            }`}
          >
            {f.label}
          </Button>
        ))}
      </div>
      <Spin spinning={loading}>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className={dark ? "text-gray-400 bg-gray-700/60" : "text-[#829AB1] bg-[#F5F8FC]"}>
                {["Guest", "Room", "Check-in", "Check-out", "Status", ""].map((h) => (
                  <th key={h} className="px-4 py-2 text-left text-xs font-medium uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className={`text-center py-8 text-sm ${dark ? "text-gray-400" : "text-gray-500"}`}>
                    No bookings for this view
                  </td>
                </tr>
              ) : (
                rows.map((b) => (
                  <tr
                    key={b.id}
                    className={`border-b ${dark ? "border-gray-700 hover:bg-gray-700/40" : "border-[#D9E2EC] hover:bg-[#F5F8FC]"}`}
                  >
                    <td className={`px-4 py-3 text-sm ${dark ? "text-gray-200" : "text-[#102A43]"}`}>
                      {b.user?.name ?? "—"}
                    </td>
                    <td className={`px-4 py-3 text-sm ${dark ? "text-gray-300" : "text-[#486581]"}`}>
                      {b.rooms?.[0]?.room_number ?? "—"}
                    </td>
                    <td className={`px-4 py-3 text-sm ${dark ? "text-gray-300" : "text-[#486581]"}`}>
                      {fmtDateTime(b.check_in)}
                    </td>
                    <td className={`px-4 py-3 text-sm ${dark ? "text-gray-300" : "text-[#486581]"}`}>
                      {fmtDateTime(b.check_out)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={b.status} dark={dark} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="small"
                        type="link"
                        onClick={() => navigate("/booking/bookings")}
                      >
                        Open
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Spin>
    </Card>
  );
}

export default memo(DashboardOperationsTable);
