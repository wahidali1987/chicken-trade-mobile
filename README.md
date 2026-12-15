# Chicken Trade App

React Native (Expo) app for a chicken trader: orders, farmer/customer/staff
masters, loading/delivery weighing (multiple readings), route expenses,
vehicle cost, profit/loss, party history, and cumulative dues.

**Offline-first**: everything saves to a local SQLite database on the phone
instantly, no internet needed for day-to-day use. A separate Spring Boot
backend (`../ChickenTradeBackend`) exists for the manual "Sync now" flow —
see Sync below — but the app works fully without it.

## Kaise chalayein (Windows)

1. **Node.js install karein** (agar pehle se nahi hai): https://nodejs.org (LTS version)
2. Apne phone mein **Expo Go** app install karein (Play Store / App Store se)
3. Is folder mein jaayein, phir:
   ```
   npm install
   npx expo start
   ```
4. Terminal mein ek **QR code** dikhega — Expo Go app se scan karein
   (phone aur computer same WiFi pe hone chahiye)
5. App phone pe khul jayega

## Kya hai isme

- **Login** — ek hi form (mobile + password) trader aur staff dono ke liye; credential match se role decide hota hai. Trader signup karta hai; staff account sirf trader banata hai (Manage Staff screen se), password khud set karke share karta hai.
- **Side drawer** — role ke hisaab se alag menu (trader: Orders/Summary/Farmers/Customers/Staff/Sync; staff: Mere orders/Sync)
- **Trader** — order list, naya order banao, farmer/customer/staff select karo, order ka status lifecycle (naya → loading → transit → delivered → settled)
- **Order detail** — loading weighing (multiple readings, avg wajan/bird, delete option), gadi/vehicle cost entry, raste ka kharcha (multiple entries, delete option), delivery weighing, shortage aur profit/loss (staff ko ye card nahi dikhta)
- **Summary** — date-range filter ke saath sab orders ka combined kharid/bikri/kharcha/profit
- **Farmers/Customers** — master list + inline add + edit + cumulative due ledger + last-10-orders history (sort by date/cost/shortage/due)
- **Staff management** — trader staff add/edit/deactivate karta hai, password set karke share karta hai
- **Sync** — manual "Sync now" button: local SQLite se backend ko push karta hai (jo bhi naya/changed hai), phir backend se latest data pull karta hai. Backend URL (computer ka LAN IP) yahi screen se set hota hai.

## Sync ke baare mein

Sync do-tarfa hai (push + pull), lekin **manual** hai — koi background trigger nahi. Har sync pehle push karta hai (jo local changes hain unhe backend bhejta hai), phir pull karta hai (backend se latest sab kuch le aata hai). Backend se ek baar sync ho chuka order dobara pull se overwrite nahi hota — sirf naye orders (kisi doosre device se banaye gaye) hi pull hote hain. Ye is prototype ki jaani-boojhi limitation hai (spec khud assume karta hai ki ek order pe ek waqt sirf ek staff kaam karta hai).

Backend chalane ka tareeka `../ChickenTradeBackend/README.md` mein hai.

## Abhi kya missing hai (next steps)

- JWT/session tokens, password hashing (abhi sirf plain match hai, local ho ya backend)
- Automatic/background sync (abhi sirf manual button)
- Live GPS tracking, stop detection, ETA
- Push notifications
