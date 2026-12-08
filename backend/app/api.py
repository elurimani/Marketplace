from datetime import datetime, timedelta, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session, selectinload
from .db import get_db
from .models import User, Shop, Product, Order, OrderItem, Notification
from .security import hash_pw, check_pw, make_token, current_user, require

router = APIRouter()
CATEGORIES = ["Grocery", "Restaurant", "Pharmacy", "Fruits & Veg", "Meat & Chicken", "Bakery & Sweets", "Household"]
ACTIVE = ["new", "accepted", "preparing", "ready", "picked_up"]
STATUSES = ACTIVE + ["delivered", "rejected", "cancelled", "refunded"]
FLOW = {"new": ["accepted", "rejected"], "accepted": ["preparing"], "preparing": ["ready"],
        "ready": ["picked_up"], "picked_up": ["delivered"]}
MSG = {"accepted": "was accepted", "rejected": "was rejected", "preparing": "is being prepared",
       "ready": "is ready for pickup", "picked_up": "is out for delivery", "delivered": "was delivered",
       "cancelled": "was cancelled", "refunded": "was refunded"}
LOW_STOCK = 5


# ---------- helpers ----------
def iso(d):
    if not d:
        return None
    return (d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d).isoformat()


def today_start():
    ist = timezone(timedelta(hours=5, minutes=30))
    d = datetime.now(ist).replace(hour=0, minute=0, second=0, microsecond=0)
    return d.astimezone(timezone.utc)


def user_out(u):
    return dict(id=u.id, name=u.name, email=u.email, phone=u.phone, role=u.role, is_active=u.is_active,
                created_at=iso(u.created_at))


def shop_out(s, private=False):
    d = dict(id=s.id, name=s.name, category=s.category, address=s.address, phone=s.phone, image_url=s.image_url,
             opening=s.opening, closing=s.closing, delivery_charge=s.delivery_charge, min_order=s.min_order,
             status=s.status, is_open=s.is_open)
    if private:
        d.update(commission_pct=s.commission_pct, owner_id=s.owner_id)
    return d


def product_out(p):
    return dict(id=p.id, shop_id=p.shop_id, name=p.name, description=p.description, unit=p.unit, price=p.price,
                stock=p.stock, image_url=p.image_url, is_available=p.is_available)


def order_out(o):
    return dict(id=o.id, code=o.code, status=o.status, shop_id=o.shop_id, shop_name=o.shop.name,
                customer_name=o.customer.name, customer_phone=o.phone, address=o.address, note=o.note,
                payment_method=o.payment_method, subtotal=o.subtotal, delivery_charge=o.delivery_charge,
                total=o.total, commission=o.commission, reject_reason=o.reject_reason, created_at=iso(o.created_at),
                items=[dict(name=i.name, unit=i.unit, price=i.price, qty=i.qty) for i in o.items])


def notify(db, user_id, message, order_id=None):
    db.add(Notification(user_id=user_id, message=message, order_id=order_id))


def order_query():
    return select(Order).options(selectinload(Order.items), selectinload(Order.shop), selectinload(Order.customer))


def release_stock(db, o):
    for i in o.items:
        if i.product_id:
            p = db.get(Product, i.product_id)
            if p:
                p.stock += i.qty


def get_user_by_email(db, email):
    return db.scalar(select(User).where(User.email == email.lower().strip()))


# ---------- schemas ----------
class LoginIn(BaseModel):
    email: EmailStr
    password: str


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=20)
    password: str = Field(min_length=6, max_length=72)


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str = ""
    unit: str = "1 unit"
    price: float = Field(ge=0)
    stock: int = Field(ge=0, default=0)
    image_url: str = ""
    is_available: bool = True


class ProductPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    description: Optional[str] = None
    unit: Optional[str] = None
    price: Optional[float] = Field(default=None, ge=0)
    stock: Optional[int] = Field(default=None, ge=0)
    image_url: Optional[str] = None
    is_available: Optional[bool] = None


class OwnerShopPatch(BaseModel):
    address: Optional[str] = None
    phone: Optional[str] = None
    image_url: Optional[str] = None
    opening: Optional[str] = None
    closing: Optional[str] = None
    delivery_charge: Optional[float] = Field(default=None, ge=0)
    min_order: Optional[float] = Field(default=None, ge=0)
    is_open: Optional[bool] = None


class AdminShopPatch(OwnerShopPatch):
    name: Optional[str] = None
    category: Optional[str] = None
    commission_pct: Optional[float] = Field(default=None, ge=0, le=100)
    status: Optional[str] = None


class OwnerCreateIn(BaseModel):
    owner_name: str = Field(min_length=2)
    email: EmailStr
    owner_phone: str = Field(min_length=7)
    password: str = Field(min_length=6, max_length=72)
    shop_name: str = Field(min_length=2)
    category: str
    address: str = ""
    shop_phone: str = ""
    image_url: str = ""
    opening: str = "09:00"
    closing: str = "21:00"
    delivery_charge: float = Field(default=0, ge=0)
    min_order: float = Field(default=0, ge=0)
    commission_pct: float = Field(default=10, ge=0, le=100)
    approve: bool = True


class CartLine(BaseModel):
    product_id: int
    qty: int = Field(ge=1, le=100)


class OrderIn(BaseModel):
    shop_id: int
    items: List[CartLine] = Field(min_length=1)
    address: str = Field(min_length=5, max_length=400)
    phone: str = Field(min_length=7, max_length=20)
    note: str = Field(default="", max_length=300)
    payment_method: str = "cod"


class StatusIn(BaseModel):
    status: str
    reason: str = ""


class PasswordIn(BaseModel):
    password: str = Field(min_length=6, max_length=72)


# ---------- auth ----------
@router.post("/auth/register")
def register(d: RegisterIn, db: Session = Depends(get_db)):
    if get_user_by_email(db, d.email):
        raise HTTPException(400, "An account with this email already exists")
    u = User(name=d.name.strip(), email=d.email.lower(), phone=d.phone.strip(), password_hash=hash_pw(d.password),
             role="customer")
    db.add(u)
    db.commit()
    return {"token": make_token(u.id), "user": user_out(u)}


@router.post("/auth/login")
def login(d: LoginIn, db: Session = Depends(get_db)):
    u = get_user_by_email(db, d.email)
    if not u or not check_pw(d.password, u.password_hash):
        raise HTTPException(401, "Wrong email or password")
    if not u.is_active:
        raise HTTPException(403, "This account has been blocked. Contact the admin.")
    return {"token": make_token(u.id), "user": user_out(u)}


@router.get("/auth/me")
def me(u: User = Depends(current_user)):
    return user_out(u)


# ---------- public browsing ----------
@router.get("/categories")
def categories():
    return CATEGORIES


@router.get("/shops")
def list_shops(category: str = "", q: str = "", db: Session = Depends(get_db)):
    st = select(Shop).where(Shop.status == "approved")
    if category:
        st = st.where(Shop.category == category)
    if q.strip():
        like = f"%{q.strip()}%"
        st = st.where(or_(Shop.name.ilike(like), Shop.products.any(Product.name.ilike(like))))
    return [shop_out(s) for s in db.scalars(st.order_by(Shop.is_open.desc(), Shop.name))]


@router.get("/shops/{sid}")
def shop_detail(sid: int, db: Session = Depends(get_db)):
    s = db.get(Shop, sid)
    if not s or s.status != "approved":
        raise HTTPException(404, "Shop not found")
    prods = db.scalars(select(Product).where(Product.shop_id == sid, Product.is_available.is_(True)).order_by(Product.name))
    return {**shop_out(s), "products": [product_out(p) for p in prods]}


@router.get("/products/search")
def search_products(q: str = Query(min_length=1), db: Session = Depends(get_db)):
    st = (select(Product, Shop).join(Shop).where(Shop.status == "approved", Product.is_available.is_(True),
                                                 Product.stock > 0, Product.name.ilike(f"%{q.strip()}%"))
          .order_by(Product.price).limit(40))
    return [{**product_out(p), "shop_name": s.name, "shop_open": s.is_open, "shop_category": s.category}
            for p, s in db.execute(st)]


# ---------- customer orders ----------
@router.post("/orders")
def place_order(d: OrderIn, u: User = Depends(require("customer")), db: Session = Depends(get_db)):
    shop = db.get(Shop, d.shop_id)
    if not shop or shop.status != "approved":
        raise HTTPException(404, "Shop not found")
    if not shop.is_open:
        raise HTTPException(400, f"{shop.name} is closed right now")
    qty = {}
    for i in d.items:
        qty[i.product_id] = qty.get(i.product_id, 0) + i.qty
    prods = db.scalars(select(Product).where(Product.id.in_(list(qty)), Product.shop_id == shop.id).with_for_update()).all()
    if len(prods) != len(qty):
        raise HTTPException(400, "Some items are no longer sold by this shop. Please refresh your cart.")
    subtotal, lines = 0.0, []
    for p in prods:
        n = qty[p.id]
        if not p.is_available or p.stock < n:
            raise HTTPException(400, f"{p.name}: only {max(p.stock, 0)} left in stock")
        subtotal += p.price * n
        lines.append((p, n))
    subtotal = round(subtotal, 2)
    if subtotal < shop.min_order:
        raise HTTPException(400, f"Minimum order for {shop.name} is ₹{shop.min_order:g}")
    o = Order(customer_id=u.id, shop_id=shop.id, subtotal=subtotal, delivery_charge=shop.delivery_charge,
              total=round(subtotal + shop.delivery_charge, 2), commission=round(subtotal * shop.commission_pct / 100, 2),
              address=d.address.strip(), phone=d.phone.strip(), note=d.note.strip(), payment_method="cod")
    for p, n in lines:
        p.stock -= n
        o.items.append(OrderItem(product_id=p.id, name=p.name, unit=p.unit, price=p.price, qty=n))
        if p.stock <= LOW_STOCK:
            notify(db, shop.owner_id, f"Low stock: {p.name} has {p.stock} left at {shop.name}")
    db.add(o)
    db.flush()
    o.code = f"ORD{1000 + o.id}"
    notify(db, shop.owner_id, f"New order {o.code} from {u.name} (₹{o.total:g})", o.id)
    db.commit()
    o = db.scalar(order_query().where(Order.id == o.id))
    return order_out(o)


@router.get("/orders/mine")
def my_orders(u: User = Depends(require("customer")), db: Session = Depends(get_db)):
    rows = db.scalars(order_query().where(Order.customer_id == u.id).order_by(Order.id.desc()))
    return [order_out(o) for o in rows]


@router.post("/orders/{oid}/cancel")
def cancel_order(oid: int, u: User = Depends(require("customer")), db: Session = Depends(get_db)):
    o = db.scalar(order_query().where(Order.id == oid, Order.customer_id == u.id))
    if not o:
        raise HTTPException(404, "Order not found")
    if o.status != "new":
        raise HTTPException(400, "This order is already being handled and can't be cancelled")
    o.status = "cancelled"
    release_stock(db, o)
    notify(db, o.shop.owner_id, f"Order {o.code} was cancelled by the customer", o.id)
    db.commit()
    return order_out(o)


# ---------- status updates (owner + admin) ----------
@router.post("/orders/{oid}/status")
def set_status(oid: int, d: StatusIn, u: User = Depends(require("owner", "admin")), db: Session = Depends(get_db)):
    o = db.scalar(order_query().where(Order.id == oid))
    if not o:
        raise HTTPException(404, "Order not found")
    old = o.status
    if u.role == "owner":
        if o.shop.owner_id != u.id:
            raise HTTPException(403, "This order belongs to another shop")
        if d.status not in FLOW.get(old, []):
            raise HTTPException(400, f"Can't move an order from {old} to {d.status}")
        if d.status == "rejected" and not d.reason.strip():
            raise HTTPException(400, "Please give a reason for rejecting the order")
    else:
        if d.status not in STATUSES or d.status == old:
            raise HTTPException(400, "Invalid status change")
        if old in ("rejected", "cancelled", "refunded") and d.status in ACTIVE:
            raise HTTPException(400, "A closed order can't be reopened")
    if d.status in ("rejected", "cancelled") and old in ACTIVE:
        release_stock(db, o)
    o.status = d.status
    if d.status == "rejected":
        o.reject_reason = d.reason.strip()[:300]
    text = f"Your order {o.code} from {o.shop.name} {MSG.get(d.status, 'was updated')}"
    if d.status == "rejected":
        text += f": {o.reject_reason}"
    notify(db, o.customer_id, text, o.id)
    db.commit()
    return order_out(o)


# ---------- notifications ----------
@router.get("/notifications")
def notifications(u: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notification).where(Notification.user_id == u.id).order_by(Notification.id.desc()).limit(30)).all()
    unread = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == u.id, Notification.is_read.is_(False)))
    return {"unread": unread, "items": [dict(id=n.id, message=n.message, order_id=n.order_id, is_read=n.is_read,
                                              created_at=iso(n.created_at)) for n in rows]}


@router.post("/notifications/read")
def mark_read(u: User = Depends(current_user), db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.user_id == u.id, Notification.is_read.is_(False))):
        n.is_read = True
    db.commit()
    return {"ok": True}


# ---------- shop owner ----------
def my_shop(db, u, sid):
    s = db.get(Shop, sid)
    if not s or s.owner_id != u.id:
        raise HTTPException(404, "Shop not found")
    return s


@router.get("/owner/shops")
def owner_shops(u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    return [shop_out(s, True) for s in db.scalars(select(Shop).where(Shop.owner_id == u.id).order_by(Shop.id))]


@router.patch("/owner/shops/{sid}")
def owner_update_shop(sid: int, d: OwnerShopPatch, u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    s = my_shop(db, u, sid)
    for k, v in d.model_dump(exclude_none=True).items():
        setattr(s, k, v)
    db.commit()
    return shop_out(s, True)


@router.get("/owner/shops/{sid}/products")
def owner_products(sid: int, u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    my_shop(db, u, sid)
    return [product_out(p) for p in db.scalars(select(Product).where(Product.shop_id == sid).order_by(Product.name))]


@router.post("/owner/shops/{sid}/products")
def owner_add_product(sid: int, d: ProductIn, u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    my_shop(db, u, sid)
    p = Product(shop_id=sid, **d.model_dump())
    db.add(p)
    db.commit()
    return product_out(p)


def my_product(db, u, pid):
    p = db.get(Product, pid)
    if not p or p.shop.owner_id != u.id:
        raise HTTPException(404, "Product not found")
    return p


@router.patch("/owner/products/{pid}")
def owner_update_product(pid: int, d: ProductPatch, u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    p = my_product(db, u, pid)
    for k, v in d.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    db.commit()
    return product_out(p)


@router.delete("/owner/products/{pid}")
def owner_delete_product(pid: int, u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    db.delete(my_product(db, u, pid))
    db.commit()
    return {"ok": True}


@router.get("/owner/orders")
def owner_orders(shop_id: Optional[int] = None, status: str = "", u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    st = order_query().join(Shop, Order.shop_id == Shop.id).where(Shop.owner_id == u.id)
    if shop_id:
        st = st.where(Order.shop_id == shop_id)
    if status:
        st = st.where(Order.status == status)
    return [order_out(o) for o in db.scalars(st.order_by(Order.id.desc()).limit(200))]


@router.get("/owner/stats")
def owner_stats(shop_id: Optional[int] = None, u: User = Depends(require("owner")), db: Session = Depends(get_db)):
    ids = list(db.scalars(select(Shop.id).where(Shop.owner_id == u.id, *([Shop.id == shop_id] if shop_id else []))))
    counts = {s: 0 for s in STATUSES}
    for s, c in db.execute(select(Order.status, func.count()).where(Order.shop_id.in_(ids)).group_by(Order.status)):
        counts[s] = c
    live = ("rejected", "cancelled", "refunded")
    today = db.execute(select(func.count(), func.coalesce(func.sum(Order.subtotal), 0)).where(
        Order.shop_id.in_(ids), Order.created_at >= today_start(), Order.status.notin_(live))).one()
    sales_total = db.scalar(select(func.coalesce(func.sum(Order.subtotal), 0)).where(Order.shop_id.in_(ids), Order.status == "delivered"))
    commission = db.scalar(select(func.coalesce(func.sum(Order.commission), 0)).where(Order.shop_id.in_(ids), Order.status == "delivered"))
    low = db.scalars(select(Product).where(Product.shop_id.in_(ids), Product.stock <= LOW_STOCK).order_by(Product.stock).limit(10))
    return dict(counts=counts, total_orders=sum(counts.values()), today_orders=today[0], today_sales=round(today[1], 2),
                delivered_sales=round(sales_total, 2), commission=round(commission, 2),
                low_stock=[product_out(p) for p in low])


# ---------- admin ----------
admin = Depends(require("admin"))


@router.get("/admin/stats")
def admin_stats(u=admin, db: Session = Depends(get_db)):
    def count(model, *w):
        return db.scalar(select(func.count()).select_from(model).where(*w))
    counts = {s: 0 for s in STATUSES}
    for s, c in db.execute(select(Order.status, func.count()).group_by(Order.status)):
        counts[s] = c
    return dict(
        shops=count(Shop, Shop.status == "approved"), pending_shops=count(Shop, Shop.status == "pending"),
        owners=count(User, User.role == "owner"), customers=count(User, User.role == "customer"),
        orders=sum(counts.values()), today_orders=count(Order, Order.created_at >= today_start()), counts=counts,
        revenue=round(db.scalar(select(func.coalesce(func.sum(Order.total), 0)).where(Order.status == "delivered")), 2),
        commission=round(db.scalar(select(func.coalesce(func.sum(Order.commission), 0)).where(Order.status == "delivered")), 2))


@router.post("/admin/owners")
def admin_create_owner(d: OwnerCreateIn, u=admin, db: Session = Depends(get_db)):
    if d.category not in CATEGORIES:
        raise HTTPException(400, "Choose a valid shop category")
    owner = get_user_by_email(db, d.email)
    reused = False
    if owner:
        if owner.role != "owner":
            raise HTTPException(400, "This email already belongs to a non-owner account")
        reused = True
    else:
        owner = User(name=d.owner_name.strip(), email=d.email.lower(), phone=d.owner_phone.strip(),
                     password_hash=hash_pw(d.password), role="owner")
        db.add(owner)
        db.flush()
    shop = Shop(owner_id=owner.id, name=d.shop_name.strip(), category=d.category, address=d.address, phone=d.shop_phone,
                image_url=d.image_url, opening=d.opening, closing=d.closing, delivery_charge=d.delivery_charge,
                min_order=d.min_order, commission_pct=d.commission_pct, status="approved" if d.approve else "pending")
    db.add(shop)
    db.flush()
    notify(db, owner.id, f"Your shop {shop.name} was created" + (" and is live" if d.approve else ", awaiting approval"))
    db.commit()
    return {"owner": user_out(owner), "shop": shop_out(shop, True), "existing_owner": reused}


@router.get("/admin/owners")
def admin_owners(u=admin, db: Session = Depends(get_db)):
    out = []
    for o in db.scalars(select(User).where(User.role == "owner").order_by(User.id.desc())):
        shops = db.scalars(select(Shop.name).where(Shop.owner_id == o.id)).all()
        out.append({**user_out(o), "shops": list(shops)})
    return out


@router.get("/admin/customers")
def admin_customers(u=admin, db: Session = Depends(get_db)):
    return [user_out(c) for c in db.scalars(select(User).where(User.role == "customer").order_by(User.id.desc()).limit(300))]


@router.patch("/admin/users/{uid}/active")
def admin_toggle_user(uid: int, active: bool, u=admin, db: Session = Depends(get_db)):
    t = db.get(User, uid)
    if not t or t.role == "admin":
        raise HTTPException(404, "User not found")
    t.is_active = active
    db.commit()
    return user_out(t)


@router.post("/admin/users/{uid}/password")
def admin_reset_password(uid: int, d: PasswordIn, u=admin, db: Session = Depends(get_db)):
    t = db.get(User, uid)
    if not t or t.role == "admin":
        raise HTTPException(404, "User not found")
    t.password_hash = hash_pw(d.password)
    db.commit()
    return {"ok": True}


@router.get("/admin/shops")
def admin_shops(status: str = "", u=admin, db: Session = Depends(get_db)):
    st = select(Shop, User.name).join(User, Shop.owner_id == User.id)
    if status:
        st = st.where(Shop.status == status)
    return [{**shop_out(s, True), "owner_name": n} for s, n in db.execute(st.order_by(Shop.id.desc()))]


@router.patch("/admin/shops/{sid}")
def admin_update_shop(sid: int, d: AdminShopPatch, u=admin, db: Session = Depends(get_db)):
    s = db.get(Shop, sid)
    if not s:
        raise HTTPException(404, "Shop not found")
    data = d.model_dump(exclude_none=True)
    if "status" in data and data["status"] not in ("pending", "approved", "suspended"):
        raise HTTPException(400, "Invalid shop status")
    if "category" in data and data["category"] not in CATEGORIES:
        raise HTTPException(400, "Invalid category")
    was = s.status
    for k, v in data.items():
        setattr(s, k, v)
    if s.status != was:
        notify(db, s.owner_id, f"Your shop {s.name} is now {s.status}")
    db.commit()
    return shop_out(s, True)


@router.get("/admin/products")
def admin_products(shop_id: Optional[int] = None, u=admin, db: Session = Depends(get_db)):
    st = select(Product, Shop.name).join(Shop)
    if shop_id:
        st = st.where(Product.shop_id == shop_id)
    return [{**product_out(p), "shop_name": n} for p, n in db.execute(st.order_by(Shop.name, Product.name).limit(500))]


@router.get("/admin/orders")
def admin_orders(status: str = "", u=admin, db: Session = Depends(get_db)):
    st = order_query()
    if status:
        st = st.where(Order.status == status)
    return [order_out(o) for o in db.scalars(st.order_by(Order.id.desc()).limit(200))]
