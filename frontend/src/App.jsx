import { Routes, Route, Navigate, Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth, homeFor } from "./auth";
import { useCart } from "./cart";
import { Bell, Spinner } from "./ui";
import { Login, Register } from "./pages/AuthPages";
import { Home, ShopPage, Cart, MyOrders } from "./pages/Customer";
import { OwnerDashboard, OwnerOrders, OwnerProducts, OwnerShop } from "./pages/Owner";
import { AdminDashboard, AdminCreate, AdminShops, AdminOrders, AdminUsers } from "./pages/Admin";
import { useLoad } from "./ui";
import { api } from "./api";
import { useState } from "react";

function Protected({ roles, children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="page-center"><Spinner /></div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}

const Logo = ({ to = "/" }) => <Link to={to} className="logo"><span>P</span>aas</Link>;

function CustomerLayout() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const nav = useNavigate();
  return (
    <div className="shell">
      <header className="topbar">
        <div className="wrap row">
          <Logo />
          <div className="grow" />
          <nav className="row gap">
            {user?.role === "customer" && <NavLink to="/orders" className="navlink">My orders</NavLink>}
            {user && user.role !== "customer" && <Link to={homeFor(user.role)} className="btn sm">Open dashboard</Link>}
            <Link to="/cart" className="cart-btn" aria-label="Cart">🛍️{count > 0 && <span className="dot">{count}</span>}</Link>
            {user && <Bell />}
            {user ? (
              <button className="btn ghost sm" onClick={() => { logout(); nav("/"); }}>Log out</button>
            ) : (
              <><Link to="/login" className="btn ghost sm">Log in</Link><Link to="/register" className="btn sm">Sign up</Link></>
            )}
          </nav>
        </div>
      </header>
      <main className="wrap"><Outlet /></main>
      <footer className="foot wrap">Paas · local shops, delivered from your neighbourhood</footer>
    </div>
  );
}

function DashLayout({ kind }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [shopId, setShopId] = useState(null);
  const shops = useLoad(() => (kind === "owner" ? api("/owner/shops") : Promise.resolve([])), []);
  const list = shops.data || [];
  const shop = list.find((s) => s.id === shopId) || list[0] || null;
  const links =
    kind === "owner"
      ? [["", "Dashboard", "📊"], ["orders", "Orders", "🧾"], ["products", "Products & prices", "📦"], ["shop", "My shop", "🏪"]]
      : [["", "Dashboard", "📊"], ["create", "Create shop owner", "➕"], ["shops", "Shops", "🏪"], ["orders", "Orders", "🧾"], ["users", "Owners & customers", "👥"]];
  return (
    <div className="dash">
      <aside className="side">
        <Logo to={`/${kind}`} />
        <div className="side-role">{kind === "owner" ? "Shop owner" : "Super admin"}</div>
        <nav>{links.map(([p, l, ic]) => <NavLink key={p} end={p === ""} to={`/${kind}/${p}`} className="sidelink"><i>{ic}</i>{l}</NavLink>)}</nav>
        <div className="side-foot">
          <Link to="/" className="sidelink"><i>🌐</i>View website</Link>
          <button className="sidelink" onClick={() => { logout(); nav("/login"); }}><i>↩️</i>Log out</button>
        </div>
      </aside>
      <section className="dash-main">
        <div className="dash-top">
          {kind === "owner" && list.length > 1 ? (
            <select value={shop?.id || ""} onChange={(e) => setShopId(Number(e.target.value))} className="shop-pick" aria-label="Select shop">
              {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          ) : <h2 className="top-title">{kind === "owner" ? shop?.name || "Your shop" : "Marketplace control"}</h2>}
          <div className="grow" /><Bell /><span className="who">{user?.name}</span>
        </div>
        {kind === "owner" && shops.loading ? <Spinner /> : kind === "owner" && !shop ? (
          <div className="empty"><h3>No shop assigned yet</h3><p>Ask the admin to create a shop for your account.</p></div>
        ) : <Outlet context={{ shop, shops: list, reloadShops: shops.reload }} />}
      </section>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/shop/:id" element={<ShopPage />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/orders" element={<Protected roles={["customer"]}><MyOrders /></Protected>} />
      </Route>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/owner" element={<Protected roles={["owner"]}><DashLayout kind="owner" /></Protected>}>
        <Route index element={<OwnerDashboard />} />
        <Route path="orders" element={<OwnerOrders />} />
        <Route path="products" element={<OwnerProducts />} />
        <Route path="shop" element={<OwnerShop />} />
      </Route>
      <Route path="/admin" element={<Protected roles={["admin"]}><DashLayout kind="admin" /></Protected>}>
        <Route index element={<AdminDashboard />} />
        <Route path="create" element={<AdminCreate />} />
        <Route path="shops" element={<AdminShops />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="users" element={<AdminUsers />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
