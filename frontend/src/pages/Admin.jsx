import { useState } from "react";
import { api } from "../api";
import { Badge, Empty, ErrorBox, Spinner, money, timeAgo, useLoad, useToast, CAT_EMOJI } from "../ui";
import { OrderCard } from "./Owner";

const Stat = ({ label, value, tone }) => <div className={`stat ${tone || ""}`}><span>{label}</span><b>{value}</b></div>;

export function AdminDashboard() {
  const st = useLoad(() => api("/admin/stats"), [], 10000);
  const ord = useLoad(() => api("/admin/orders"), [], 10000);
  if (st.loading) return <Spinner />;
  const s = st.data;
  return (
    <>
      <ErrorBox msg={st.error} />
      {s.pending_shops > 0 && <div className="alert warn">{s.pending_shops} shop{s.pending_shops > 1 ? "s are" : " is"} waiting for approval. Open Shops to approve.</div>}
      <div className="stats">
        <Stat label="Live shops" value={s.shops} tone="brand" /><Stat label="Shop owners" value={s.owners} /><Stat label="Customers" value={s.customers} />
        <Stat label="Total orders" value={s.orders} /><Stat label="Orders today" value={s.today_orders} />
        <Stat label="Revenue (delivered)" value={money(s.revenue)} /><Stat label="Commission earned" value={money(s.commission)} tone="brand" />
        <Stat label="Open orders" value={s.counts.new + s.counts.accepted + s.counts.preparing + s.counts.ready + s.counts.picked_up} tone="hot" />
      </div>
      <h3>Latest orders</h3>
      {!ord.data?.length ? <Empty icon="🧾" title="No orders yet">Orders from all shops appear here.</Empty> : (
        <div className="panel scroll"><table className="tbl"><thead><tr><th>Order</th><th>Shop</th><th>Customer</th><th>Total</th><th>Status</th><th>Placed</th></tr></thead>
          <tbody>{ord.data.slice(0, 8).map((o) => <tr key={o.id}><td><b>{o.code}</b></td><td>{o.shop_name}</td><td>{o.customer_name}</td><td>{money(o.total)}</td><td><Badge status={o.status} /></td><td className="muted small">{timeAgo(o.created_at)}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}

const initial = { owner_name: "", email: "", owner_phone: "", password: "", shop_name: "", category: "Grocery", address: "", shop_phone: "", image_url: "", opening: "09:00", closing: "21:00", delivery_charge: 20, min_order: 0, commission_pct: 10, approve: true };

export function AdminCreate() {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const cats = useLoad(() => api("/categories"));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { ...f, delivery_charge: Number(f.delivery_charge), min_order: Number(f.min_order), commission_pct: Number(f.commission_pct) };
      const r = await api("/admin/owners", { method: "POST", body });
      setDone({ ...r, password: f.password }); setF(initial);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  if (done) return (
    <div className="panel narrow">
      <h2>✅ {done.shop.name} is {done.shop.status === "approved" ? "live" : "created (pending approval)"}</h2>
      {done.existing_owner ? <p>Added to the existing owner account <b>{done.owner.email}</b>. Their password is unchanged.</p> : (
        <><p>Share these login details with the shop owner securely, and ask them to open the website and log in:</p>
          <div className="cred"><div>Email: <b>{done.owner.email}</b></div><div>Temporary password: <b>{done.password}</b></div></div></>
      )}
      <button className="btn" onClick={() => setDone(null)}>Create another shop</button>
    </div>
  );
  return (
    <form className="panel form narrow" onSubmit={submit}>
      <h2>Create shop owner & shop</h2>
      <p className="muted small">If the email already belongs to a shop owner, the new shop is added to that owner.</p>
      <ErrorBox msg={err} />
      <h4>Owner</h4>
      <div className="grid2"><label>Full name<input required value={f.owner_name} onChange={set("owner_name")} /></label><label>Mobile number<input required minLength={7} value={f.owner_phone} onChange={set("owner_phone")} /></label></div>
      <div className="grid2"><label>Email (login)<input required type="email" value={f.email} onChange={set("email")} /></label><label>Temporary password<input required minLength={6} value={f.password} onChange={set("password")} /></label></div>
      <h4>Shop</h4>
      <div className="grid2"><label>Shop name<input required value={f.shop_name} onChange={set("shop_name")} /></label>
        <label>Category<select value={f.category} onChange={set("category")}>{(cats.data || ["Grocery"]).map((c) => <option key={c} value={c}>{CAT_EMOJI[c]} {c}</option>)}</select></label></div>
      <label>Address<input value={f.address} onChange={set("address")} /></label>
      <div className="grid2"><label>Shop contact number<input value={f.shop_phone} onChange={set("shop_phone")} /></label><label>Shop image link (optional)<input type="url" value={f.image_url} onChange={set("image_url")} /></label></div>
      <div className="grid2"><label>Opens at<input type="time" value={f.opening} onChange={set("opening")} /></label><label>Closes at<input type="time" value={f.closing} onChange={set("closing")} /></label></div>
      <h4>Delivery & commission</h4>
      <div className="grid3"><label>Delivery charge (₹)<input type="number" min="0" value={f.delivery_charge} onChange={set("delivery_charge")} /></label>
        <label>Minimum order (₹)<input type="number" min="0" value={f.min_order} onChange={set("min_order")} /></label>
        <label>Commission (%)<input type="number" min="0" max="100" step="0.5" value={f.commission_pct} onChange={set("commission_pct")} /></label></div>
      <label className="check"><input type="checkbox" checked={f.approve} onChange={(e) => setF({ ...f, approve: e.target.checked })} /> Approve and publish the shop now</label>
      <button className="btn" disabled={busy}>{busy ? "Creating…" : "Create owner & shop"}</button>
    </form>
  );
}

function ShopRow({ s, onChanged }) {
  const toast = useToast();
  const [c, setC] = useState(String(s.commission_pct));
  const [d, setD] = useState(String(s.delivery_charge));
  async function patch(body, msg) { try { await api(`/admin/shops/${s.id}`, { method: "PATCH", body }); toast(msg); onChanged(); } catch (e) { toast(e.message, "bad"); } }
  const dirty = Number(c) !== s.commission_pct || Number(d) !== s.delivery_charge;
  return (
    <tr>
      <td><b>{s.name}</b><div className="muted small">{s.category} · {s.owner_name}</div></td>
      <td><span className={`badge ${s.status === "approved" ? "ok" : s.status === "pending" ? "warn" : "bad"}`}>{s.status}</span></td>
      <td><input className="num" type="number" min="0" max="100" step="0.5" value={c} onChange={(e) => setC(e.target.value)} aria-label="Commission %" /></td>
      <td><input className="num" type="number" min="0" value={d} onChange={(e) => setD(e.target.value)} aria-label="Delivery charge" /></td>
      <td className="acts">
        {dirty && <button className="btn sm" onClick={() => patch({ commission_pct: Number(c), delivery_charge: Number(d) }, "Shop settings saved")}>Save</button>}
        {s.status !== "approved" && <button className="btn sm" onClick={() => patch({ status: "approved" }, `${s.name} approved`)}>Approve</button>}
        {s.status === "approved" && <button className="btn ghost sm danger" onClick={() => patch({ status: "suspended" }, `${s.name} suspended`)}>Suspend</button>}
      </td>
    </tr>
  );
}

export function AdminShops() {
  const { data, loading, error, reload } = useLoad(() => api("/admin/shops"));
  if (loading) return <Spinner />;
  return (
    <>
      <h2>Shops</h2><ErrorBox msg={error} />
      {!data?.length ? <Empty icon="🏪" title="No shops yet">Create a shop owner to add the first shop.</Empty> : (
        <div className="panel scroll"><table className="tbl"><thead><tr><th>Shop</th><th>Status</th><th>Commission %</th><th>Delivery ₹</th><th /></tr></thead>
          <tbody>{data.map((s) => <ShopRow key={`${s.id}-${s.status}-${s.commission_pct}-${s.delivery_charge}`} s={s} onChanged={() => reload(true)} />)}</tbody></table></div>
      )}
    </>
  );
}

const STATUS_LIST = ["", "new", "accepted", "preparing", "ready", "picked_up", "delivered", "rejected", "cancelled", "refunded"];

export function AdminOrders() {
  const [f, setF] = useState("");
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api(`/admin/orders?status=${f}`), [f], 10000);
  async function setStatus(o, status) {
    if (!status || !window.confirm(`Change ${o.code} to “${status}”?`)) return;
    try { await api(`/orders/${o.id}/status`, { method: "POST", body: { status, reason: "Updated by admin" } }); toast("Order updated"); reload(true); } catch (e) { toast(e.message, "bad"); }
  }
  return (
    <>
      <h2>All orders</h2>
      <div className="cat-row">{STATUS_LIST.map((s) => <button key={s} className={`cat ${f === s ? "on" : ""}`} onClick={() => setF(s)}>{s ? s.replace("_", " ") : "All"}</button>)}</div>
      <ErrorBox msg={error} />
      {loading ? <Spinner /> : !data?.length ? <Empty icon="🧾" title="No orders found" /> : (
        <div className="panel scroll"><table className="tbl"><thead><tr><th>Order</th><th>Shop</th><th>Customer</th><th>Items</th><th>Total</th><th>Commission</th><th>Status</th><th>Override</th></tr></thead>
          <tbody>{data.map((o) => (
            <tr key={o.id}><td><b>{o.code}</b><div className="muted small">{timeAgo(o.created_at)}</div></td><td>{o.shop_name}</td><td>{o.customer_name}<div className="muted small">{o.customer_phone}</div></td>
              <td className="small">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</td><td>{money(o.total)}</td><td>{money(o.commission)}</td><td><Badge status={o.status} /></td>
              <td><select value="" onChange={(e) => setStatus(o, e.target.value)} aria-label="Change status"><option value="">Change…</option>{STATUS_LIST.slice(1).filter((s) => s !== o.status).map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></td></tr>
          ))}</tbody></table></div>
      )}
    </>
  );
}

export function AdminUsers() {
  const [tab, setTab] = useState("owners");
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api(`/admin/${tab}`), [tab]);
  async function toggle(u) {
    try { await api(`/admin/users/${u.id}/active?active=${!u.is_active}`, { method: "PATCH" }); toast(u.is_active ? `${u.name} blocked` : `${u.name} unblocked`); reload(true); } catch (e) { toast(e.message, "bad"); }
  }
  async function reset(u) {
    const p = window.prompt(`New temporary password for ${u.name} (min 6 characters):`);
    if (!p) return;
    try { await api(`/admin/users/${u.id}/password`, { method: "POST", body: { password: p } }); toast("Password updated"); } catch (e) { toast(e.message, "bad"); }
  }
  return (
    <>
      <h2>People</h2>
      <div className="cat-row"><button className={`cat ${tab === "owners" ? "on" : ""}`} onClick={() => setTab("owners")}>Shop owners</button><button className={`cat ${tab === "customers" ? "on" : ""}`} onClick={() => setTab("customers")}>Customers</button></div>
      <ErrorBox msg={error} />
      {loading ? <Spinner /> : !data?.length ? <Empty icon="👥" title="Nobody here yet" /> : (
        <div className="panel scroll"><table className="tbl"><thead><tr><th>Name</th><th>Contact</th>{tab === "owners" && <th>Shops</th>}<th>Status</th><th /></tr></thead>
          <tbody>{data.map((u) => (
            <tr key={u.id}><td><b>{u.name}</b></td><td className="small">{u.email}<div className="muted">{u.phone}</div></td>
              {tab === "owners" && <td className="small">{u.shops.join(", ") || "—"}</td>}
              <td><span className={`badge ${u.is_active ? "ok" : "bad"}`}>{u.is_active ? "Active" : "Blocked"}</span></td>
              <td className="acts">{tab === "owners" && <button className="btn ghost sm" onClick={() => reset(u)}>Reset password</button>}<button className={`btn ghost sm ${u.is_active ? "danger" : ""}`} onClick={() => toggle(u)}>{u.is_active ? "Block" : "Unblock"}</button></td></tr>
          ))}</tbody></table></div>
      )}
    </>
  );
}
