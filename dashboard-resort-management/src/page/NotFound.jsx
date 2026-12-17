import { Button, Result } from "antd";
import { useNavigate } from "react-router-dom";
import { useDarkMode } from "../util/DarkModeContext";

export default function NotFound() {
  const navigate = useNavigate();
  const dark = useDarkMode();

  return (
    <div className={`min-h-full flex items-center justify-center p-6 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}>
      <Result
        status="404"
        title="404"
        subTitle="Sorry, the backoffice page you visited does not exist."
        extra={(
          <Button type="primary" onClick={() => navigate("/")} className="bg-[#FF6B00] hover:bg-[#e05e00]">
            Back to Dashboard Home
          </Button>
        )}
      />
    </div>
  );
}