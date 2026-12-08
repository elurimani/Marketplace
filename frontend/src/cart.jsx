import { createContext, useContext, useEffect, useState } from "react";

const Ctx = createContext(null);
export const useCart = () => useContext(Ctx);
const EMPTY = { shop: null, items: [] };

export function CartProvider({ children }) {
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem("cart")) || EMPTY; } catch { return EMPTY; }
  });
  useEffect(() => { localStorage.setItem("cart", JSON.stringify(cart)); }, [cart]);

  const shopInfo = (s) => ({ id: s.id, name: s.name, delivery_charge: s.delivery_charge, min_order: s.min_order });
  const snap = (p) => ({ id: p.id, name: p.name, unit: p.unit, price: p.price, stock: p.stock });

  function add(shop, product) {
    if (cart.shop && cart.shop.id !== shop.id && cart.items.length) {
      if (!window.confirm(`Your cart has items from ${cart.shop.name}. Clear it and start a new cart from ${shop.name}?`)) return;
      setCart({ shop: shopInfo(shop), items: [{ product: snap(product), qty: 1 }] });
      return;
    }
    setCart((c) => {
      const ex = c.items.find((i) => i.product.id === product.id);
      const items = ex
        ? c.items.map((i) => (i.product.id === product.id ? { ...i, qty: Math.min(i.qty + 1, product.stock) } : i))
        : [...c.items, { product: snap(product), qty: 1 }];
      return { shop: shopInfo(shop), items };
    });
  }
  const setQty = (id, qty) =>
    setCart((c) => {
      const items = c.items.map((i) => (i.product.id === id ? { ...i, qty: Math.min(qty, i.product.stock) } : i)).filter((i) => i.qty > 0);
      return items.length ? { ...c, items } : EMPTY;
    });
  const clear = () => setCart(EMPTY);
  // refresh prices/stock from the server and drop anything no longer sold
  const sync = (shop) =>
    setCart((c) => {
      if (!c.shop || c.shop.id !== shop.id) return c;
      const items = c.items
        .map((i) => { const p = shop.products.find((x) => x.id === i.product.id); return p && p.stock > 0 ? { product: snap(p), qty: Math.min(i.qty, p.stock) } : null; })
        .filter(Boolean);
      return items.length ? { shop: shopInfo(shop), items } : EMPTY;
    });

  const count = cart.items.reduce((n, i) => n + i.qty, 0);
  const subtotal = cart.items.reduce((n, i) => n + i.qty * i.product.price, 0);
  const qtyOf = (id) => cart.items.find((i) => i.product.id === id)?.qty || 0;
  return <Ctx.Provider value={{ cart, add, setQty, clear, sync, count, subtotal, qtyOf }}>{children}</Ctx.Provider>;
}
