import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth, homeFor } from "../auth";
import { ErrorBox } from "../ui";

function Frame({ title, sub, children, foot }) {
  return (
    <div className="auth">
      <div className="auth-art">
        <Link to="/" className="logo big"><span>P</span>aas</Link>
        <h1>Your neighbourhood shops, one tap away.</h1>
        <p>Order groceries, meals and medicines from stores near you. Prices are set by the shop owner each day.</p>
      </div>
      <div className="auth-card">
        <h2>{title}</h2><p className="muted">{sub}</p>{children}<div className="auth-foot">{foot}</div>
      </div>
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={loc.state?.from && user.role === "customer" ? loc.state.from : homeFor(user.role)} replace />;
  async function submit(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { const u = await login(f.email, f.password); nav(loc.state?.from && u.role === "customer" ? loc.state.from : homeFor(u.role), { replace: true }); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Frame title="Welcome back" sub="Log in as a customer, shop owner or admin." foot={<>New here? <Link to="/register">Create a customer account</Link></>}>
      <form onSubmit={submit} className="form">
        <ErrorBox msg={err} />
        <label>Email<input type="email" required autoFocus value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Password<input type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <button className="btn block" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
    </Frame>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await register(f); nav("/", { replace: true }); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Frame title="Create your account" sub="Takes less than a minute." foot={<>Already registered? <Link to="/login">Log in</Link></>}>
      <form onSubmit={submit} className="form">
        <ErrorBox msg={err} />
        <label>Full name<input required minLength={2} value={f.name} onChange={set("name")} /></label>
        <label>Email<input type="email" required value={f.email} onChange={set("email")} /></label>
        <label>Mobile number<input type="tel" required minLength={7} value={f.phone} onChange={set("phone")} /></label>
        <label>Password (min 6 characters)<input type="password" required minLength={6} value={f.password} onChange={set("password")} /></label>
        <button className="btn block" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      </form>
    </Frame>
  );
}
