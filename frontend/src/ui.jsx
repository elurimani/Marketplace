import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";

export const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const CAT_EMOJI = { Grocery: "🛒", Restaurant: "🍛", Pharmacy: "💊", "Fruits & Veg": "🥬", "Meat & Chicken": "🍗", "Bakery & Sweets": "🧁", Household: "🧴" };
export const STATUS = {
  new: ["New", "info"], accepted: ["Accepted", "info"], preparing: ["Preparing", "warn"], ready: ["Ready for pickup", "warn"],
  picked_up: ["Out for delivery", "warn"], delivered: ["Delivered", "ok"], rejected: ["Rejected", "bad"], cancelled: ["Cancelled", "bad"], refunded: ["Refunded", "muted"],
};
export const STEPS = ["new", "accepted", "preparing", "ready", "picked_up", "delivered"];
export const timeAgo = (iso) => {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export function Badge({ status }) {
  const [label, tone] = STATUS[status] || [status, "muted"];
  return <span className={`badge ${tone}`}>{label}</span>;
}
export const Spinner = () => <div className="spinner" role="status" aria-label="Loading" />;
export const Empty = ({ icon = "🗂️", title, children }) => (
  <div className="empty"><div className="empty-ic">{icon}</div><h3>{title}</h3>{children && <p>{children}</p>}</div>
);
export const ErrorBox = ({ msg }) => (msg ? <div className="alert bad">{msg}</div> : null);

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-h"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((msg, tone = "ok") => {
    const id = Math.random();
    setList((l) => [...l, { id, msg, tone }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.msg}</div>)}</div>
    </ToastCtx.Provider>
  );
}

export function useLoad(fn, deps = [], poll = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const ref = useRef(fn);
  ref.current = fn;
  const reload = useCallback(async (silent) => {
    if (!silent) setLoading(true);
    try { setData(await ref.current()); setError(""); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    reload();
    if (!poll) return;
    const t = setInterval(() => reload(true), poll);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, loading, reload };
}

export function Bell() {
  const [open, setOpen] = useState(false);
  const { data, reload } = useLoad(() => api("/notifications"), [], 10000);
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && data?.unread) { await api("/notifications/read", { method: "POST" }).catch(() => {}); setTimeout(() => reload(true), 300); }
  }
  return (
    <div className="bell">
      <button className="icon-btn" onClick={toggle} aria-label="Notifications">🔔{data?.unread > 0 && <span className="dot">{data.unread > 9 ? "9+" : data.unread}</span>}</button>
      {open && (
        <>
          <div className="scrim" onClick={() => setOpen(false)} />
          <div className="bell-pop">
            <b>Notifications</b>
            {!data?.items?.length && <p className="muted small">Nothing yet. New orders and updates show up here.</p>}
            {data?.items?.map((n) => (
              <div key={n.id} className={`note ${n.is_read ? "" : "unread"}`}>{n.message}<span>{timeAgo(n.created_at)}</span></div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
