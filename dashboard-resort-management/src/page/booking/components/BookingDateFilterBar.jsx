import { useMemo, useState } from "react";
import { DatePicker, Segmented, Button } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

dayjs.extend(utc);
dayjs.extend(timezone);

const RESORT_TZ = "Asia/Phnom_Penh";

/**
 * Resort-timezone date filter: day / month / year with prev-next and Today.
 *
 * onChange(isoDate, mode, dayjsInstance)
 *   isoDate — anchor YYYY-MM-DD in Asia/Phnom_Penh (month/year use first of period)
 */
export default function BookingDateFilterBar({ value, onChange, label = "Stay Date" }) {
  const [mode, setMode] = useState("day");

  const activeDate = useMemo(() => {
    if (!value) return dayjs().tz(RESORT_TZ);
    const parsed = dayjs.tz(value, RESORT_TZ);
    return parsed.isValid() ? parsed : dayjs().tz(RESORT_TZ);
  }, [value]);

  const emit = (d, nextMode = mode) => {
    if (!d) return;
    const resort = d.tz ? d.tz(RESORT_TZ) : dayjs.tz(d, RESORT_TZ);
    onChange?.(resort.format("YYYY-MM-DD"), nextMode, resort);
  };

  const handlePrev = () => emit(activeDate.subtract(1, mode));

  const handleNext = () => emit(activeDate.add(1, mode));

  const handleToday = () => emit(dayjs().tz(RESORT_TZ));

  return (
    <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-800 p-2 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm">
      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider px-1 dark:text-gray-400">
        {label}:
      </span>

      <Segmented
        size="small"
        options={[
          { label: "Day", value: "day" },
          { label: "Month", value: "month" },
          { label: "Year", value: "year" },
        ]}
        value={mode}
        onChange={(val) => {
          setMode(val);
          emit(activeDate, val);
        }}
      />

      <div className="flex items-center gap-1">
        <Button size="small" icon={<LeftOutlined />} onClick={handlePrev} aria-label="Previous period" />

        {mode === "day" && (
          <DatePicker
            size="small"
            allowClear={false}
            value={activeDate}
            format="DD MMM YYYY"
            onChange={(d) => d && emit(d, "day")}
            className="w-36"
          />
        )}

        {mode === "month" && (
          <DatePicker
            picker="month"
            size="small"
            allowClear={false}
            value={activeDate}
            format="MMMM YYYY"
            onChange={(d) => d && emit(d, "month")}
            className="w-36"
          />
        )}

        {mode === "year" && (
          <DatePicker
            picker="year"
            size="small"
            allowClear={false}
            value={activeDate}
            format="YYYY"
            onChange={(d) => d && emit(d, "year")}
            className="w-28"
          />
        )}

        <Button size="small" icon={<RightOutlined />} onClick={handleNext} aria-label="Next period" />
      </div>

      <Button size="small" onClick={handleToday} className="font-medium text-xs">
        Today
      </Button>
    </div>
  );
}