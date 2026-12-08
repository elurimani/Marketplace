import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { useCart } from "../cart";
import { Badge, CAT_EMOJI, Empty, ErrorBox, Spinner, STEPS, money, timeAgo, useLoad, useToast } from "../ui";

function ShopCard({ s }) {
  return (
    <Link to={`/shop/${s.id}`} className={`shop-card ${s.is_open ? "" : "closed"}`}>
      <div className="shop-img">{s.image_url ? <img src={s.image_url} alt="" loading="lazy" /> : <span>{CAT_EMOJI[s.category] || "🏪"}</span>}</div>
      <div className="shop-body">
        <h3>{s.name}</h3>
        <p className="muted small">{s.category} · {s.address || "Nearby"}</p>
        <div className="chips">
          <span className={`chip ${s.is_open ? "ok" : "bad"}`}>{s.is_open ? "Open" : "Closed"}</span>
          <span className="chip">{s.delivery_charge ? `${money(s.delivery_charge)} delivery` : "Free delivery"}</span>
          {s.min_order > 0 && <span className="chip">Min {money(s.min_order)}</span>}
        </div>
      </div>
    </Link>
  );
}

export function Home() {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [cat, setCat] = useState("");
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const cats = useLoad(() => api("/categories"));
  const shops = useLoad(() => api(`/shops?category=${encodeURIComponent(cat)}&q=${encodeURIComponent(dq)}`), [cat, dq]);
  const prods = useLoad(() => (dq ? api(`/products/search?q=${encodeURIComponent(dq)}`) : Promise.resolve([])), [dq]);
  return (
    <>
      <section className="hero">
        <h1>What do you need from your neighbourhood today?</h1>
        <div className="search"><span>🔍</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sugar, biryani, paracetamol or a shop name" aria-label="Search" />
          {q && <button className="icon-btn" onClick={() => setQ("")} aria-label="Clear search">✕</button>}
        </div>
      </section>
      <div className="cat-row">
        <button className={`cat ${cat === "" ? "on" : ""}`} onClick={() => setCat("")}>✨ All</button>
        {(cats.data || []).map((c) => <button key={c} className={`cat ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{CAT_EMOJI[c]} {c}</button>)}
      </div>
      {dq && (
        <section className="block-sec">
          <h2>Compare prices for “{dq}”</h2>
          {prods.loading ? <Spinner /> : !prods.data?.length ? <p className="muted">No shops have “{dq}” in stock right now.</p> : (
            <div className="compare">
              {prods.data.map((p, i) => (
                <Link key={p.id} to={`/shop/${p.shop_id}`} className="compare-row">
                  <div><b>{p.name}</b> <span className="muted small">{p.unit}</span><div className="muted small">{p.shop_name}{p.shop_open ? "" : " · closed"}</div></div>
                  {i === 0 && <span className="chip ok">Lowest price</span>}
                  <b className="price">{money(p.price)}</b>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
      <section className="block-sec">
        <h2>{cat || "Shops near you"}</h2>
        <ErrorBox msg={shops.error} />
        {shops.loading ? <Spinner /> : !shops.data?.length ? <Empty icon="🏪" title="No shops found">Try a different search or category.</Empty> : (
          <div className="grid">{shops.data.map((s) => <ShopCard key={s.id} s={s} />)}</div>
        )}
      </section>
    </>
  );
}

export function ShopPage() {
  const { id } = useParams();
  const { cart, add, setQty, qtyOf, count, subtotal } = useCart();
  const { data: s, loading, error } = useLoad(() => api(`/shops/${id}`), [id]);
  if (loading) return <Spinner />;
  if (error) return <Empty icon="😕" title="Shop not available">{error} <Link to="/">Back to shops</Link></Empty>;
  return (
    <>
      <Link to="/" className="back">← All shops</Link>
      <div className="shop-head">
        <div className="shop-img lg">{s.image_url ? <img src={s.image_url} alt="" /> : <span>{CAT_EMOJI[s.category] || "🏪"}</span>}</div>
        <div>
          <h1>{s.name}</h1>
          <p className="muted">{s.category} · {s.address}</p>
          <div className="chips">
            <span className={`chip ${s.is_open ? "ok" : "bad"}`}>{s.is_open ? `Open · ${s.opening}–${s.closing}` : "Closed right now"}</span>
            <span className="chip">{s.delivery_charge ? `${money(s.delivery_charge)} delivery` : "Free delivery"}</span>
            {s.min_order > 0 && <span className="chip">Minimum order {money(s.min_order)}</span>}
          </div>
        </div>
      </div>
      {!s.products.length ? <Empty icon="📦" title="No products yet">This shop hasn't added items. Check back soon.</Empty> : (
        <div className="products">
          {s.products.map((p) => {
            const q = cart.shop?.id === s.id ? qtyOf(p.id) : 0;
            const out = p.stock <= 0;
            return (
              <div key={p.id} className="product">
                <div className="p-img">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <span>{CAT_EMOJI[s.category] || "📦"}</span>}</div>
                <div className="p-info">
                  <b>{p.name}</b><span className="muted small">{p.unit}</span>
                  {p.description && <span className="muted small">{p.description}</span>}
                  {!out && p.stock <= 5 && <span className="small warn-t">Only {p.stock} left</span>}
                </div>
                <div className="p-act">
                  <b className="price">{money(p.price)}</b>
                  {out ? <span className="chip bad">Out of stock</span> : !s.is_open ? <span className="chip">Closed</span> : q > 0 ? (
                    <div className="stepper"><button onClick={() => setQty(p.id, q - 1)} aria-label="Remove one">−</button><span>{q}</span><button onClick={() => setQty(p.id, q + 1)} disabled={q >= p.stock} aria-label="Add one">+</button></div>
                  ) : <button className="btn sm" onClick={() => add(s, p)}>Add</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {count > 0 && cart.shop?.id === s.id && (
        <Link to="/cart" className="cart-bar"><span>{count} item{count > 1 ? "s" : ""} · {money(subtotal)}</span><b>View cart</b></Link>
      )}
    </>
  );
}

export function Cart() {
  const { user } = useAuth();
  const { cart, setQty, clear, sync, subtotal } = useCart();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ address: "", phone: user?.phone || "", note: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const shopId = cart.shop?.id;
  useEffect(() => { if (shopId) api(`/shops/${shopId}`).then(sync).catch(() => {}); /* eslint-disable-next-line */ }, [shopId]);
  if (!cart.items.length) return <Empty icon="🛍️" title="Your cart is empty">Pick a shop and add a few things. <Link to="/">Browse shops</Link></Empty>;
  const delivery = cart.shop.delivery_charge || 0;
  const short = cart.shop.min_order > subtotal;
  async function place(e) {
    e.preventDefault(); setErr("");
    if (!user) return nav("/login", { state: { from: "/cart" } });
    if (user.role !== "customer") return setErr("Please use a customer account to place orders.");
    setBusy(true);
    try {
      await api("/orders", { method: "POST", body: { shop_id: cart.shop.id, items: cart.items.map((i) => ({ product_id: i.product.id, qty: i.qty })), ...f, payment_method: "cod" } });
      clear(); toast("Order placed! The shop has been notified."); nav("/orders");
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <div className="two-col">
      <div>
        <h1>Your cart</h1>
        <p className="muted">Ordering from <b>{cart.shop.name}</b></p>
        <div className="panel">
          {cart.items.map((i) => (
            <div key={i.product.id} className="line">
              <div><b>{i.product.name}</b><div className="muted small">{i.product.unit} · {money(i.product.price)}</div></div>
              <div className="stepper"><button onClick={() => setQty(i.product.id, i.qty - 1)}>−</button><span>{i.qty}</span><button onClick={() => setQty(i.product.id, i.qty + 1)} disabled={i.qty >= i.product.stock}>+</button></div>
              <b className="price">{money(i.qty * i.product.price)}</b>
            </div>
          ))}
          <button className="link-btn" onClick={clear}>Clear cart</button>
        </div>
      </div>
      <form className="panel sticky" onSubmit={place}>
        <h3>Delivery details</h3>
        <ErrorBox msg={err} />
        <label>Delivery address<textarea required minLength={5} rows={3} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="House no., street, landmark" /></label>
        <label>Mobile number<input required minLength={7} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label>Note for the shop (optional)<input value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        <div className="pay">💵 Cash on delivery <span className="muted small">Online payments coming soon</span></div>
        <div className="sum"><span>Items</span><span>{money(subtotal)}</span></div>
        <div className="sum"><span>Delivery</span><span>{delivery ? money(delivery) : "Free"}</span></div>
        <div className="sum total"><span>Total</span><span>{money(subtotal + delivery)}</span></div>
        {short && <div className="alert warn">Add {money(cart.shop.min_order - subtotal)} more to reach the shop's minimum order.</div>}
        <button className="btn block" disabled={busy || short}>{busy ? "Placing order…" : user ? "Place order" : "Log in to place order"}</button>
      </form>
    </div>
  );
}

function Tracker({ status }) {
  if (["rejected", "cancelled", "refunded"].includes(status)) return null;
  const at = STEPS.indexOf(status);
  const labels = { new: "Placed", accepted: "Accepted", preparing: "Preparing", ready: "Ready", picked_up: "On the way", delivered: "Delivered" };
  return <ol className="track">{STEPS.map((s, i) => <li key={s} className={i <= at ? "done" : ""}><i />{labels[s]}</li>)}</ol>;
}

export function MyOrders() {
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api("/orders/mine"), [], 8000);
  async function cancel(o) {
    if (!window.confirm(`Cancel order ${o.code}?`)) return;
    try { await api(`/orders/${o.id}/cancel`, { method: "POST" }); toast("Order cancelled"); reload(true); } catch (e) { toast(e.message, "bad"); }
  }
  if (loading) return <Spinner />;
  return (
    <>
      <h1>My orders</h1><ErrorBox msg={error} />
      {!data?.length ? <Empty icon="🧾" title="No orders yet">When you place an order, you can follow it here. <Link to="/">Start shopping</Link></Empty> : data.map((o) => (
        <div key={o.id} className="panel order">
          <div className="row"><div><b>{o.code}</b> · {o.shop_name}<div className="muted small">{timeAgo(o.created_at)} · Cash on delivery</div></div><div className="grow" /><Badge status={o.status} /></div>
          <Tracker status={o.status} />
          {o.status === "rejected" && <div className="alert bad">The shop couldn't take this order: {o.reject_reason}</div>}
          <ul className="items">{o.items.map((i, k) => <li key={k}><span>{i.qty} × {i.name} <span className="muted small">{i.unit}</span></span><span>{money(i.qty * i.price)}</span></li>)}</ul>
          <div className="row"><span className="muted small">Delivery {money(o.delivery_charge)}</span><div className="grow" /><b>Total {money(o.total)}</b></div>
          {o.status === "new" && <button className="btn ghost sm" onClick={() => cancel(o)}>Cancel order</button>}
        </div>
      ))}
    </>
  );
}
