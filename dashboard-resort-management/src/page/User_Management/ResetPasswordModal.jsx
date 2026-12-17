import { useState } from "react";
import { Alert, Button, Form, Input, Modal, message } from "antd";
import { request } from "../../util/request";

function generateStrongPassword() {
  const year = new Date().getFullYear();
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint32Array(10);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 0xffffffff);
  }
  let suffix = "";
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `Solara@${year}!${suffix}`;
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = value;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.left = "-9999px";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}

export default function ResetPasswordModal({ user, open, onClose, dark }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [issuedPassword, setIssuedPassword] = useState("");

  const fillGenerated = () => {
    const password = generateStrongPassword();
    form.setFieldsValue({ password, password_confirmation: password });
  };

  const handleFinish = async (values) => {
    setLoading(true);
    const res = await request(`admin/users/${user.id}/reset-password`, "post", {
      password: values.password,
      password_confirmation: values.password_confirmation,
    });
    setLoading(false);
    if (res?.errors) {
      message.error(res.errors.message ?? "Failed to reset password.");
      return;
    }
    setIssuedPassword(values.password);
    message.success("Password reset. All previous sessions have been terminated.");
  };

  const handleCopy = async () => {
    const ok = await copyText(issuedPassword);
    if (ok) message.success("Password copied. Share it securely with the employee.");
    else message.error("Could not copy automatically. Select and copy the password instead.");
  };

  const handleClose = () => {
    form.resetFields();
    setIssuedPassword("");
    onClose();
  };

  return (
    <Modal
      open={open}
      title={`Reset Password — ${user?.name ?? ""}`}
      onCancel={handleClose}
      footer={null}
      destroyOnHidden
      className={dark ? "dark" : ""}
    >
      <Alert
        message="Security Warning"
        description="Resetting the password will immediately log this user out of all devices."
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
      />

      {issuedPassword ? (
        <div className="space-y-3">
          <p className={`text-sm ${dark ? "text-gray-300" : "text-[#486581]"}`}>
            Give this password to <strong>{user?.name}</strong> in person or over a secure channel. It will not be shown again.
          </p>
          <Input.Password value={issuedPassword} readOnly />
          <div className="flex justify-end gap-2">
            <Button onClick={handleCopy}>Copy Password</Button>
            <Button type="primary" className="!bg-[#FF6B00]" onClick={handleClose}>Done</Button>
          </div>
        </div>
      ) : (
        <Form form={form} layout="vertical" onFinish={handleFinish} autoComplete="off">
          <Form.Item
            label="New password"
            name="password"
            rules={[
              { required: true, message: "Password is required." },
              { min: 8, message: "Password must be at least 8 characters." },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            label="Confirm password"
            name="password_confirmation"
            dependencies={["password"]}
            rules={[
              { required: true, message: "Please confirm the password." },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue("password") === value) return Promise.resolve();
                  return Promise.reject(new Error("Passwords do not match."));
                },
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <div className="flex items-center justify-between gap-2">
            <Button htmlType="button" onClick={fillGenerated}>Generate Strong Password</Button>
            <div className="flex gap-2">
              <Button htmlType="button" onClick={handleClose}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={loading} className="!bg-[#FF6B00]">
                Reset Password
              </Button>
            </div>
          </div>
        </Form>
      )}
    </Modal>
  );
}
