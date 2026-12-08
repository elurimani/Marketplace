import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "./api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export const homeFor = (role) => (role === "admin" ? "/admin" : role === "owner" ? "/owner" : "/");

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!localStorage.getItem("token"));

  useEffect(() => {
    if (!localStorage.getItem("token")) return;
    api("/auth/me").then(setUser).catch(() => localStorage.removeItem("token")).finally(() => setLoading(false));
  }, []);

  const finish = useCallback((r) => { localStorage.setItem("token", r.token); setUser(r.user); return r.user; }, []);
  const login = useCallback(async (email, password) => finish(await api("/auth/login", { method: "POST", body: { email, password } })), [finish]);
  const register = useCallback(async (b) => finish(await api("/auth/register", { method: "POST", body: b })), [finish]);
  const logout = useCallback(() => { localStorage.removeItem("token"); localStorage.removeItem("cart"); setUser(null); }, []);

  return <Ctx.Provider value={{ user, loading, login, register, logout }}>{children}</Ctx.Provider>;
}
