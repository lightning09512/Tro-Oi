import {
  createContext,
  useCallback,
  useMemo,
  useState,
  useEffect,
  type ReactNode,
} from "react"
import { authService } from "@/services/authService"
import type { AuthUser, LoginCredentials, RegisterPayload } from "@/types/auth"
import { apiRequest, isApiMode } from "@/services/apiClient"

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  login: (credentials: LoginCredentials) => Promise<AuthUser>
  requestRegistrationCode: (email: string) => Promise<string>
  register: (payload: RegisterPayload) => Promise<AuthUser>
  logout: () => void
  updateUser: (user: AuthUser) => Promise<void>
  refreshUser: () => Promise<AuthUser | null>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const stored = authService.getStoredUser()
    if (stored && (!stored.avatarUrl || stored.avatarUrl.trim() === "")) {
      stored.avatarUrl = "/images/avatars/default-brand-avatar.png"
    }
    return stored
  })
  useEffect(() => {
    if (!isApiMode || !authService.getStoredUser()) return
    let alive = true
    apiRequest<{ user: AuthUser }>("auth/me")
      .then((result) => {
        if (alive) {
          const u = result.user
          if (u && (!u.avatarUrl || u.avatarUrl.trim() === "")) {
            u.avatarUrl = "/images/avatars/default-brand-avatar.png"
          }
          setUser(u)
        }
      })
      .catch(() => { if (alive) setUser(null) })
    return () => { alive = false }
  }, [])
  const login = useCallback(async (credentials: LoginCredentials) => {
    const nextUser = await authService.login(credentials)
    if (nextUser && (!nextUser.avatarUrl || nextUser.avatarUrl.trim() === "")) {
      nextUser.avatarUrl = "/images/avatars/default-brand-avatar.png"
    }
    setUser(nextUser)
    return nextUser
  }, [])
  const requestRegistrationCode = useCallback((email: string) => authService.requestRegistrationCode(email), [])
  const register = useCallback(async (payload: RegisterPayload) => {
    const nextUser = await authService.register(payload)
    if (nextUser && (!nextUser.avatarUrl || nextUser.avatarUrl.trim() === "")) {
      nextUser.avatarUrl = "/images/avatars/default-brand-avatar.png"
    }
    setUser(nextUser)
    return nextUser
  }, [])
  const logout = useCallback(() => {
    authService.logout()
    setUser(null)
  }, [])
  const refreshUser = useCallback(async () => {
    if (!isApiMode) return user
    const result = await apiRequest<{ user: AuthUser }>("auth/me")
    const nextUser = result.user
    if (nextUser && (!nextUser.avatarUrl || nextUser.avatarUrl.trim() === "")) {
      nextUser.avatarUrl = "/images/avatars/default-brand-avatar.png"
    }
    setUser(nextUser)
    if (nextUser) {
      const storage = window.localStorage.getItem("trooi_session_user") ? window.localStorage : window.sessionStorage
      storage.setItem("trooi_session_user", JSON.stringify(nextUser))
    }
    return nextUser
  }, [user])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      login,
      requestRegistrationCode,
      register,
      logout,
      updateUser: async (nextUser: AuthUser) => {
        await authService.updateProfile(nextUser)
        setUser(nextUser)
      },
      refreshUser,
    }),
    [user, login, requestRegistrationCode, register, logout, refreshUser],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
