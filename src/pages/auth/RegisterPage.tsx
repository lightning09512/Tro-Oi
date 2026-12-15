import { useState, type FormEvent } from "react"
import { NavLink, useNavigate } from "react-router"
import { Button, Icon } from "@/components/common/legacy"
import AuthShell from "@/pages/auth/AuthShell"
import useAuth from "@/hooks/useAuth"
import { isApiMode } from "@/services/apiClient"
import type { UserRole } from "@/types/auth"

export default function RegisterPage() {
  const [values, setValues] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirm: "",
  })
  const [role, setRole] = useState<Exclude<UserRole, "admin">>("renter")
  const [agreed, setAgreed] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [verificationCode, setVerificationCode] = useState("")
  const [codeSentEmail, setCodeSentEmail] = useState("")
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [sendingCode, setSendingCode] = useState(false)
  const { register, requestRegistrationCode } = useAuth()
  const navigate = useNavigate()
  const update = (key: keyof typeof values, value: string) => {
    setValues((current) => ({ ...current, [key]: value }))
    if (key === "email" && value.trim().toLocaleLowerCase("vi") !== codeSentEmail) {
      setCodeSentEmail("")
      setVerificationCode("")
      setNotice("")
    }
  }
  const requestCode = async () => {
    if (sendingCode || loading) return
    setError("")
    setNotice("")
    const email = values.email.trim().toLocaleLowerCase("vi")
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Nhập email hợp lệ trước khi yêu cầu mã.")
      return
    }
    setSendingCode(true)
    try {
      const demoCode = await requestRegistrationCode(email)
      setCodeSentEmail(email)
      if (demoCode) {
        setNotice("Mã xác minh kiểm thử (do máy chủ chưa mở SMTP): " + demoCode)
        setVerificationCode(demoCode)
      } else {
        setNotice("Mã xác minh đã được gửi tới " + email + ". Vui lòng kiểm tra hộp thư đến (cả mục Spam/Thư rác).")
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể gửi mã xác minh. Vui lòng thử lại.")
    } finally {
      setSendingCode(false)
    }
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading || sendingCode) return
    setError("")
    if (Object.values(values).some((value) => !value.trim()))
      return setError("Vui lòng điền đầy đủ các trường bắt buộc.")
    if (!/^\S+@\S+\.\S+$/.test(values.email))
      return setError("Email chưa đúng định dạng.")
    if (!/^\+?[0-9\s().-]+$/.test(values.phone.trim()) || !/^\d{9,15}$/.test(values.phone.replace(/\D/g, "")))
      return setError("Số điện thoại chỉ gồm chữ số (9–15 số), ví dụ 0901 234 567.")
    if (codeSentEmail !== values.email.trim().toLocaleLowerCase("vi"))
      return setError("Hãy gửi mã xác minh tới email này trước.")
    if (!/^\d{6}$/.test(verificationCode))
      return setError("Nhập mã xác minh gồm 6 chữ số.")
    if (values.password.length < 8)
      return setError("Mật khẩu phải có ít nhất 8 ký tự.")
    if (values.password !== values.confirm)
      return setError("Mật khẩu xác nhận chưa khớp.")
    if (!agreed) return setError("Bạn cần đồng ý với điều khoản sử dụng.")
    setLoading(true)
    try {
      await register({
        name: values.name,
        email: values.email,
        phone: values.phone,
        password: values.password,
        role,
        verificationCode,
      })
      navigate(role === "landlord" ? "/chu-tro/thong-ke" : "/")
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể tạo tài khoản. Vui lòng thử lại.")
    } finally {
      setLoading(false)
    }
  }
  return (
    <AuthShell
      eyebrow="Tham gia Trọ Ơi"
      title="Tạo tài khoản"
      description="Chọn vai trò phù hợp để bắt đầu sử dụng nền tảng."
    >
      <form className="auth-form auth-form-grid" onSubmit={submit} noValidate>
        <fieldset className="role-picker full-field">
          <legend>
            Bạn sử dụng Trọ Ơi với vai trò <span>*</span>
          </legend>
          <label>
            <input
              type="radio"
              name="role"
              checked={role === "renter"}
              onChange={() => setRole("renter")}
            />{" "}
            Người thuê
          </label>
          <label>
            <input
              type="radio"
              name="role"
              checked={role === "landlord"}
              onChange={() => setRole("landlord")}
            />{" "}
            Chủ trọ
          </label>
        </fieldset>
        <label className="form-field full-field">
          <span>
            Họ và tên <b>*</b>
          </span>
          <input
            value={values.name}
            onChange={(event) => update("name", event.target.value)}
            placeholder="Nguyễn Minh Anh"
            autoComplete="name"
          />
        </label>
        <label className="form-field">
          <span>
            Email <b>*</b>
          </span>
          <input
            type="email"
            value={values.email}
            onChange={(event) => update("email", event.target.value)}
            placeholder="vidu@email.com"
            autoComplete="email"
          />
        </label>
        <label className="form-field">
          <span>
            Số điện thoại <b>*</b>
          </span>
          <input
            type="tel"
            value={values.phone}
            onChange={(event) => update("phone", event.target.value)}
            placeholder="09xx xxx xxx"
            autoComplete="tel"
          />
        </label>
        <div className="full-field registration-code-action">
          <Button type="button" variant="outline" onClick={requestCode} disabled={sendingCode || loading}>
            {sendingCode ? "Đang gửi mã..." : codeSentEmail ? "Gửi lại mã xác minh" : "Gửi mã xác minh"}
          </Button>
          <small>{isApiMode ? "Kiểm tra hộp thư đến và thư rác để nhận mã xác minh." : "Chế độ demo hiển thị mã xác minh trên trang."}</small>
        </div>
        {notice && <p className="form-message success full-field" role="status">{notice}</p>}
        {codeSentEmail && <label className="form-field full-field">
          <span>Mã xác minh email <b>*</b></span>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={verificationCode}
            onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, ""))}
            placeholder="Nhập mã 6 chữ số"
          />
          <small>Mã chỉ dùng một lần và hết hạn sau 15 phút.</small>
        </label>}
        <label className="form-field">
          <span>
            Mật khẩu <b>*</b>
          </span>
          <div className="password-input">
            <input
              type={showPassword ? "text" : "password"}
              value={values.password}
              onChange={(event) => update("password", event.target.value)}
              placeholder="Ít nhất 8 ký tự"
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((show) => !show)}
              aria-label="Hiện hoặc ẩn mật khẩu"
            >
              <Icon name="eye" size={18} />
            </button>
          </div>
          <small>Nên gồm chữ hoa, chữ thường và chữ số.</small>
        </label>
        <label className="form-field">
          <span>
            Xác nhận mật khẩu <b>*</b>
          </span>
          <input
            type="password"
            value={values.confirm}
            onChange={(event) => update("confirm", event.target.value)}
            placeholder="Nhập lại mật khẩu"
            autoComplete="new-password"
          />
        </label>
        <label className="inline-check full-field">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />{" "}
          Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật.
        </label>
        {error && (
          <p className="form-message error full-field" role="alert">
            {error}
          </p>
        )}
        <div className="full-field">
          <Button type="submit" disabled={loading || sendingCode}>{loading ? "Đang tạo tài khoản..." : "Tạo tài khoản"}</Button>
        </div>
        <p className="auth-switch full-field">
          Đã có tài khoản? <NavLink to="/dang-nhap">Đăng nhập</NavLink>
        </p>
      </form>
    </AuthShell>
  )
}
