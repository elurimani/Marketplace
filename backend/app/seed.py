import os
from sqlalchemy import select
from .db import SessionLocal
from .models import User, Shop, Product
from .security import hash_pw


def seed():
    db = SessionLocal()
    try:
        email = os.getenv("ADMIN_EMAIL", "admin@paas.com").lower()
        if not db.scalar(select(User).where(User.role == "admin")):
            db.add(User(name="Super Admin", email=email, phone="", role="admin",
                        password_hash=hash_pw(os.getenv("ADMIN_PASSWORD", "Admin@12345"))))
            db.commit()
        if os.getenv("SEED_DEMO", "true").lower() != "true" or db.scalar(select(Shop)):
            return
        def owner(name, em):
            u = User(name=name, email=em, phone="9000000000", role="owner", password_hash=hash_pw("Owner@123"))
            db.add(u); db.flush(); return u
        o1, o2, o3 = owner("Kiran Reddy", "kiran@paas.com"), owner("Anita Rao", "anita@paas.com"), owner("Dr. Sameer", "sameer@paas.com")
        db.add(User(name="Demo Customer", email="customer@paas.com", phone="9111111111", role="customer",
                    password_hash=hash_pw("Customer@123")))
        shops = [
            Shop(owner_id=o1.id, name="Kiran Store", category="Grocery", address="Lal Bahadur Nagar, Hyderabad", phone="9000000001",
                 delivery_charge=20, min_order=100, commission_pct=8, status="approved"),
            Shop(owner_id=o1.id, name="Sri Fresh Mart", category="Grocery", address="Kothapet, Hyderabad", phone="9000000004",
                 delivery_charge=30, min_order=150, commission_pct=8, status="approved"),
            Shop(owner_id=o2.id, name="Spice Garden", category="Restaurant", address="Dilsukhnagar, Hyderabad", phone="9000000002",
                 delivery_charge=40, min_order=200, commission_pct=15, status="approved"),
            Shop(owner_id=o3.id, name="HealthPlus Pharmacy", category="Pharmacy", address="LB Nagar Circle, Hyderabad", phone="9000000003",
                 delivery_charge=25, min_order=0, commission_pct=5, status="approved"),
        ]
        db.add_all(shops); db.flush()
        P = lambda s, n, u, p, st: Product(shop_id=s.id, name=n, unit=u, price=p, stock=st)
        db.add_all([
            P(shops[0], "Sugar", "1 KG", 30, 100), P(shops[0], "Rice (Sona Masoori)", "5 KG", 250, 40), P(shops[0], "Sunflower Oil", "1 L", 140, 30),
            P(shops[0], "Toor Dal", "1 KG", 160, 25), P(shops[0], "Tea Powder", "250 g", 95, 3),
            P(shops[1], "Sugar", "1 KG", 32, 80), P(shops[1], "Rice (Sona Masoori)", "5 KG", 240, 50), P(shops[1], "Milk", "1 L", 56, 60),
            P(shops[2], "Chicken Biryani", "Full", 280, 30), P(shops[2], "Paneer Butter Masala", "Full", 220, 20), P(shops[2], "Butter Naan", "1 pc", 35, 50),
            P(shops[3], "Paracetamol 500mg", "Strip of 15", 28, 100), P(shops[3], "ORS Sachet", "1 pc", 22, 80), P(shops[3], "Hand Sanitizer", "100 ml", 55, 40),
        ])
        db.commit()
    finally:
        db.close()
