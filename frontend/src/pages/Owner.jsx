import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "../api";
import { Badge, Empty, ErrorBox, Modal, Spinner, money, timeAgo, useLoad, useToast } from "../ui";

function Stat({ label, value, tone }) {
  return <div className={`stat ${tone || ""}`}><span>{label}</span><b>{value}</b></div>;
}

const NEXT = { new: [["accepted", "Accept order", "btn"], ["rejected", "Reject", "btn ghost danger"]], accepted: [["preparing", "Start preparing", "btn"]],
  preparing: [["ready", "Mark ready for pickup", "btn"]], ready: [["picked_up", "Handed to delivery", "btn"]], picked_up: [["delivered", "Mark delivered", "btn"]] };

export function OrderCard({ o, onChanged, canAct = true }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function go(status) {
    let reason = "";
    if (status === "rejected") { reason = window.prompt("Reason for rejecting this order (the customer will see it):") || ""; if (!reason.trim()) return; }
    setBusy(true);
    try { await api(`/orders/${o.id}/status`, { method: "POST", body: { status, reason } }); toast(`${o.code} updated`); onChanged(); }
    catch (e) { toast(e.message, "bad"); } finally { setBusy(false); }
  }
  return (
    <div className="panel order">
      <div className="row"><div><b>{o.code}</b> <span className="muted small">· {timeAgo(o.created_at)}</span><div className="small">{o.customer_name} · {o.customer_phone}</div></div><div className="grow" /><Badge status={o.status} /></div>
      <div className="small muted">📍 {o.address}</div>
      {o.note && <div className="small">📝 {o.note}</div>}
      <ul className="items">{o.items.map((i, k) => <li key={k}><span>{i.qty} × {i.name} <span className="muted small">{i.unit}</span></span><span>{money(i.qty * i.price)}</span></li>)}</ul>
      <div className="row"><span className="muted small">Cash on delivery · delivery {money(o.delivery_charge)}</span><div className="grow" /><b>Total {money(o.total)}</b></div>
      {o.reject_reason && <div className="alert bad small">Rejected: {o.reject_reason}</div>}
      {canAct && NEXT[o.status] && <div className="row gap wrap-r">{NEXT[o.status].map(([s, l, c]) => <button key={s} className={c + " sm"} disabled={busy} onClick={() => go(s)}>{l}</button>)}</div>}
    </div>
  );
}

export function OwnerDashboard() {
  const { shop } = useOutletContext();
  const st = useLoad(() => api(`/owner/stats?shop_id=${shop.id}`), [shop.id], 10000);
  const ord = useLoad(() => api(`/owner/orders?shop_id=${shop.id}&status=new`), [shop.id], 8000);
  if (st.loading) return <Spinner />;
  const s = st.data;
  return (
    <>
      <ErrorBox msg={st.error} />
      {shop.status !== "approved" && <div className="alert warn">This shop is {shop.status}. Customers can't see it until the admin approves it.</div>}
      <div className="stats">
        <Stat label="Today's sales" value={money(s.today_sales)} tone="brand" /><Stat label="Orders today" value={s.today_orders} />
        <Stat label="New orders" value={s.counts.new} tone={s.counts.new ? "hot" : ""} /><Stat label="Preparing" value={s.counts.accepted + s.counts.preparing} />
        <Stat label="Ready / on the way" value={s.counts.ready + s.counts.picked_up} /><Stat label="Delivered" value={s.counts.delivered} />
        <Stat label="Delivered sales" value={money(s.delivered_sales)} /><Stat label="Platform commission" value={money(s.commission)} />
      </div>
      <div className="cols">
        <section><h3>Orders waiting for you</h3>
          {!ord.data?.length ? <Empty icon="🎉" title="All caught up">New orders appear here instantly.</Empty> : ord.data.map((o) => <OrderCard key={o.id} o={o} onChanged={() => { ord.reload(true); st.reload(true); }} />)}
        </section>
        <section><h3>Low stock</h3>
          {!s.low_stock.length ? <p className="muted">Every product is well stocked.</p> : <div className="panel">{s.low_stock.map((p) => <div key={p.id} className="line"><span>{p.name} <span className="muted small">{p.unit}</span></span><span className={`chip ${p.stock === 0 ? "bad" : "warn"}`}>{p.stock} left</span></div>)}</div>}
        </section>
      </div>
    </>
  );
}

const FILTERS = [["", "All"], ["new", "New"], ["accepted", "Accepted"], ["preparing", "Preparing"], ["ready", "Ready"], ["picked_up", "On the way"], ["delivered", "Delivered"], ["rejected", "Rejected"], ["cancelled", "Cancelled"]];

export function OwnerOrders() {
  const { shop } = useOutletContext();
  const [f, setF] = useState("");
  const { data, loading, error, reload } = useLoad(() => api(`/owner/orders?shop_id=${shop.id}&status=${f}`), [shop.id, f], 8000);
  return (
    <>
      <h2>Orders</h2>
      <div className="cat-row">{FILTERS.map(([v, l]) => <button key={v} className={`cat ${f === v ? "on" : ""}`} onClick={() => setF(v)}>{l}</button>)}</div>
      <ErrorBox msg={error} />
      {loading ? <Spinner /> : !data?.length ? <Empty icon="🧾" title="No orders here">Orders from customers will show up in this list.</Empty> : <div className="cols2">{data.map((o) => <OrderCard key={o.id} o={o} onChanged={() => reload(true)} />)}</div>}
    </>
  );
}

const blank = { name: "", unit: "1 KG", price: "", stock: "", description: "", image_url: "" };

function ProductRow({ p, onChanged }) {
  const toast = useToast();
  const [price, setPrice] = useState(String(p.price));
  const [stock, setStock] = useState(String(p.stock));
  const dirty = Number(price) !== p.price || Number(stock) !== p.stock;
  async function patch(body, msg) {
    try { await api(`/owner/products/${p.id}`, { method: "PATCH", body }); toast(msg); onChanged(); } catch (e) { toast(e.message, "bad"); }
  }
  async function del() {
    if (!window.confirm(`Delete ${p.name}? Past orders keep their record.`)) return;
    try { await api(`/owner/products/${p.id}`, { method: "DELETE" }); toast("Product deleted"); onChanged(); } catch (e) { toast(e.message, "bad"); }
  }
  const valid = price !== "" && stock !== "" && Number(price) >= 0 && Number(stock) >= 0 && Number.isInteger(Number(stock));
  return (
    <tr className={p.is_available ? "" : "off"}>
      <td><b>{p.name}</b><div className="muted small">{p.unit}</div></td>
      <td><input className="num" type="number" min="0" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`Price of ${p.name}`} /></td>
      <td><input className="num" type="number" min="0" step="1" value={stock} onChange={(e) => setStock(e.target.value)} aria-label={`Stock of ${p.name}`} /></td>
      <td><label className="switch"><input type="checkbox" checked={p.is_available} onChange={(e) => patch({ is_available: e.target.checked }, e.target.checked ? "Product visible" : "Product hidden")} /><span /></label></td>
      <td className="acts">
        <button className="btn sm" disabled={!dirty || !valid} onClick={() => patch({ price: Number(price), stock: Number(stock) }, "Price and stock saved")}>Save</button>
        <button className="btn ghost sm danger" onClick={del}>Delete</button>
      </td>
    </tr>
  );
}

export function OwnerProducts() {
  const { shop } = useOutletContext();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api(`/owner/shops/${shop.id}/products`), [shop.id]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function add(e) {
    e.preventDefault(); setErr("");
    try {
      await api(`/owner/shops/${shop.id}/products`, { method: "POST", body: { ...f, price: Number(f.price), stock: Number(f.stock || 0) } });
      toast("Product added"); setOpen(false); setF(blank); reload(true);
    } catch (x) { setErr(x.message); }
  }
  return (
    <>
      <div className="row"><div><h2>Products & daily prices</h2><p className="muted small">Change a price or stock and press Save. Customers see the new price straight away.</p></div><div className="grow" /><button className="btn" onClick={() => setOpen(true)}>Add product</button></div>
      <ErrorBox msg={error} />
      {loading ? <Spinner /> : !data?.length ? <Empty icon="📦" title="No products yet">Add your first product, for example Sugar 1 KG at ₹30.</Empty> : (
        <div className="panel scroll"><table className="tbl"><thead><tr><th>Product</th><th>Price (₹)</th><th>Stock</th><th>Visible</th><th /></tr></thead>
          <tbody>{data.map((p) => <ProductRow key={`${p.id}-${p.price}-${p.stock}`} p={p} onChanged={() => reload(true)} />)}</tbody></table></div>
      )}
      {open && (
        <Modal title="Add product" onClose={() => setOpen(false)}>
          <form onSubmit={add} className="form">
            <ErrorBox msg={err} />
            <label>Product name<input required autoFocus value={f.name} onChange={set("name")} placeholder="Sugar" /></label>
            <div className="grid2"><label>Weight / unit<input required value={f.unit} onChange={set("unit")} placeholder="1 KG" /></label>
              <label>Selling price (₹)<input required type="number" min="0" step="0.5" value={f.price} onChange={set("price")} /></label></div>
            <label>Available stock<input required type="number" min="0" step="1" value={f.stock} onChange={set("stock")} /></label>
            <label>Description (optional)<input value={f.description} onChange={set("description")} /></label>
            <label>Image link (optional)<input type="url" value={f.image_url} onChange={set("image_url")} placeholder="https://…" /></label>
            <button className="btn block">Publish product</button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function OwnerShop() {
  const { shop, reloadShops } = useOutletContext();
  const toast = useToast();
  const [f, setF] = useState({ address: shop.address, phone: shop.phone, image_url: shop.image_url, opening: shop.opening, closing: shop.closing, delivery_charge: shop.delivery_charge, min_order: shop.min_order, is_open: shop.is_open });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setErr("");
    try { await api(`/owner/shops/${shop.id}`, { method: "PATCH", body: { ...f, delivery_charge: Number(f.delivery_charge), min_order: Number(f.min_order) } }); toast("Shop details saved"); reloadShops(); }
    catch (x) { setErr(x.message); }
  }
  return (
    <form className="panel form narrow" onSubmit={save} key={shop.id}>
      <h2>{shop.name}</h2>
      <p className="muted small">Status: <b>{shop.status}</b> · Platform commission: <b>{shop.commission_pct}%</b> (set by admin)</p>
      <ErrorBox msg={err} />
      <label className="check"><input type="checkbox" checked={f.is_open} onChange={(e) => setF({ ...f, is_open: e.target.checked })} /> Shop is open for orders</label>
      <label>Address<input value={f.address} onChange={set("address")} /></label>
      <div className="grid2"><label>Contact number<input value={f.phone} onChange={set("phone")} /></label><label>Image link<input value={f.image_url} onChange={set("image_url")} /></label></div>
      <div className="grid2"><label>Opens at<input type="time" value={f.opening} onChange={set("opening")} /></label><label>Closes at<input type="time" value={f.closing} onChange={set("closing")} /></label></div>
      <div className="grid2"><label>Delivery charge (₹)<input type="number" min="0" value={f.delivery_charge} onChange={set("delivery_charge")} /></label><label>Minimum order (₹)<input type="number" min="0" value={f.min_order} onChange={set("min_order")} /></label></div>
      <button className="btn">Save changes</button>
    </form>
  );
}
