import os, tempfile
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/t.db"
os.environ["ADMIN_EMAIL"] = "admin@test.com"; os.environ["ADMIN_PASSWORD"] = "Admin@12345"; os.environ["SEED_DEMO"] = "false"
from fastapi.testclient import TestClient
from app.main import app


def login(c, e, p):
    r = c.post("/auth/login", json={"email": e, "password": p}); assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def test_end_to_end():
    with TestClient(app) as c:
        A = login(c, "admin@test.com", "Admin@12345")
        r = c.post("/admin/owners", headers=A, json=dict(owner_name="Kiran", email="k@x.com", owner_phone="9999999999", password="Temp@123",
                                                         shop_name="Kiran Store", category="Grocery", delivery_charge=20, min_order=50, commission_pct=10))
        assert r.status_code == 200, r.text
        sid = r.json()["shop"]["id"]
        assert c.post("/admin/owners", headers=A, json=dict(owner_name="Kiran", email="k@x.com", owner_phone="9999999999", password="Temp@123",
                                                            shop_name="Second", category="Grocery")).json()["existing_owner"]
        O = login(c, "k@x.com", "Temp@123")
        r = c.post(f"/owner/shops/{sid}/products", headers=O, json=dict(name="Sugar", unit="1 KG", price=30, stock=10)); assert r.status_code == 200, r.text
        pid = r.json()["id"]
        assert c.patch(f"/owner/products/{pid}", headers=O, json=dict(price=32)).json()["price"] == 32
        r = c.post("/auth/register", json=dict(name="Cust", email="c@x.com", phone="8888888888", password="Cust@123")); assert r.status_code == 200
        C = {"Authorization": "Bearer " + r.json()["token"]}
        assert c.get("/shops").json()[0]["name"] == "Kiran Store"
        assert c.get("/products/search?q=sug").json()[0]["price"] == 32
        # permissions
        assert c.get("/admin/stats", headers=O).status_code == 403
        assert c.get("/owner/shops", headers=C).status_code == 403
        assert c.get("/owner/shops").status_code == 401
        body = dict(shop_id=sid, address="Flat 1, LB Nagar", phone="8888888888", items=[dict(product_id=pid, qty=2)])
        assert c.post("/orders", headers=C, json={**body, "items": [dict(product_id=pid, qty=50)]}).status_code == 400  # stock
        r = c.post("/orders", headers=C, json=body); assert r.status_code == 200, r.text
        o = r.json(); assert o["total"] == 84 and o["commission"] == 6.4 and o["code"].startswith("ORD")
        assert c.get(f"/shops/{sid}").json()["products"][0]["stock"] == 8
        assert c.get("/notifications", headers=O).json()["unread"] >= 1
        assert c.post(f"/orders/{o['id']}/status", headers=O, json={"status": "delivered"}).status_code == 400  # skip steps
        assert c.post(f"/orders/{o['id']}/status", headers=O, json={"status": "rejected"}).status_code == 400  # reason
        for s in ["accepted", "preparing", "ready", "picked_up", "delivered"]:
            assert c.post(f"/orders/{o['id']}/status", headers=O, json={"status": s}).status_code == 200, s
        assert c.get("/orders/mine", headers=C).json()[0]["status"] == "delivered"
        # reject restores stock; customer cancel restores stock
        o2 = c.post("/orders", headers=C, json=body).json()
        assert c.post(f"/orders/{o2['id']}/status", headers=O, json={"status": "rejected", "reason": "Out of stock"}).status_code == 200
        o3 = c.post("/orders", headers=C, json=body).json()
        assert c.post(f"/orders/{o3['id']}/cancel", headers=C).status_code == 200
        assert c.get(f"/shops/{sid}").json()["products"][0]["stock"] == 8
        st = c.get("/admin/stats", headers=A).json(); assert st["orders"] == 3 and st["revenue"] == 84 and st["commission"] == 6.4
        so = c.get("/owner/stats", headers=O).json(); assert so["delivered_sales"] == 64
        # suspend hides shop
        assert c.patch(f"/admin/shops/{sid}", headers=A, json={"status": "suspended"}).status_code == 200
        assert "Kiran Store" not in [s["name"] for s in c.get("/shops").json()]
        # block user
        cid = c.get("/auth/me", headers=C).json()["id"]
        c.patch(f"/admin/users/{cid}/active?active=false", headers=A)
        assert c.get("/auth/me", headers=C).status_code == 401
