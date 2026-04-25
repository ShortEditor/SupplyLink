# SupplyLink — B2B Inventory Ordering App
### Firebase Setup Guide & Project Documentation

---

## 📋 Table of Contents
1. [Project Overview](#project-overview)
2. [File Structure](#file-structure)
3. [Firebase Setup — Step by Step](#firebase-setup)
4. [Connecting Firebase to the App](#connecting-firebase)
5. [Firestore Database Rules](#firestore-rules)
6. [First-Time App Usage](#first-time-usage)
7. [Admin vs Store Owner Access](#access-roles)
8. [Troubleshooting](#troubleshooting)

---

## 🏪 Project Overview

**SupplyLink** is a real-time B2B wholesale ordering platform for kirana stores.  
Built with: **HTML · CSS · Vanilla JavaScript · Firebase Firestore**

| Feature | Details |
|---|---|
| Real-time data | Firebase Firestore `onSnapshot` listeners |
| Authentication | Session-based (stored in localStorage) |
| Products | Added by admin → instantly visible in store catalog |
| Orders | Placed by store → admin sees them live, can update status |
| Cart | Stored in browser (localStorage) |
| Payments | Credit tracking stored in Firestore |

---

## 📁 File Structure

```
Jio Mart Partner clne/
│
├── index.html          ← Login / Registration page
├── dashboard.html      ← Store Owner Dashboard
├── catalog.html        ← Product Catalog (real-time)
├── cart.html           ← Cart & Checkout
├── orders.html         ← Order History & Tracking (real-time)
├── payments.html       ← Credit & Payment Dashboard
├── profile.html        ← Store Profile Editor
├── admin.html          ← Admin Control Panel
│
├── css/
│   ├── main.css        ← Design tokens, layout, utilities
│   ├── components.css  ← Buttons, cards, inputs, badges
│   └── animations.css  ← Keyframes & animation classes
│
└── js/
    ├── firebase-config.js  ← 🔥 YOUR FIREBASE CREDENTIALS GO HERE
    ├── app.js              ← Core app engine (Firebase + localStorage)
    ├── catalog.js          ← Catalog page logic
    └── admin.js            ← Admin panel logic
```

---

## 🔥 Firebase Setup — Step by Step {#firebase-setup}

> **Time required:** ~5–8 minutes  
> **Cost:** Free (Firebase Spark plan is sufficient)

---

### STEP 1 — Create a Firebase Project

1. Open your browser and go to:  
   👉 **https://console.firebase.google.com/**

2. Click the blue **"Add project"** button

3. Enter a project name, e.g. `supplylink-prod`

4. **Disable Google Analytics** (not needed) → Click **"Create project"**

5. Wait ~30 seconds for the project to be created → Click **"Continue"**

---

### STEP 2 — Register a Web App

1. On the **Project Overview** page, click the **Web icon** (`</>`)  
   *(It's in the center of the page under "Get started by adding Firebase to your app")*

2. Enter an app nickname: `SupplyLink Web`

3. **Do NOT check** "Also set up Firebase Hosting" (optional, skip for now)

4. Click **"Register app"**

5. You will see a code block like this — **copy it carefully**:

```javascript
const firebaseConfig = {
  apiKey: "AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  authDomain: "supplylink-prod.firebaseapp.com",
  projectId: "supplylink-prod",
  storageBucket: "supplylink-prod.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef1234567890abcdef"
};
```

6. Click **"Continue to console"** — you don't need to install the SDK

---

### STEP 3 — Enable Firestore Database

1. In the left sidebar, click **"Build"** → **"Firestore Database"**
2. Click **"Create database"** → Select **"Start in test mode"**
3. Region: `asia-south1 (Mumbai)` → Click **"Enable"**

---

### STEP 3.5 — Enable Firebase Authentication ⚠️ Required

1. In Firebase Console left sidebar → **"Build"** → **"Authentication"**
2. Click **"Get started"**
3. Under **"Sign-in method"** tab → click **"Email/Password"**
4. Toggle **Enable** → Click **Save**

#### Create your Admin account:

1. Go to **"Users"** tab in Firebase Authentication
2. Click **"Add user"**
3. Email: `admin@supplylink.in` (or whatever email you want to use for admin)
4. Password: Choose a strong password
5. Click **"Add user"**

#### Tell the app which email is the Admin:

Open `js/app.js` and find this line near the top:
```javascript
const ADMIN_EMAIL = 'admin@supplylink.in';
```
Change it to match the exact email you just created in Firebase Authentication.

> ⚠️ **Important:** The admin email check is how the app knows if a logged-in user is an admin. Anyone who logs in with a different email will be treated as a Store Owner.

---

### STEP 4 — Connect Firebase to the App {#connecting-firebase}

Open this file in your code editor:

```
js/firebase-config.js
```

You will see this placeholder:

```javascript
window.FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

window.USE_FIREBASE = false; // Change to true after adding your config above
```

**Replace EVERY value** with the values you copied in Step 2.  
Then change `USE_FIREBASE` to `true`:

```javascript
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyXXXXXXXXXXXXXXXXXXXXXX",        // ← paste your apiKey
  authDomain: "supplylink-prod.firebaseapp.com",   // ← paste your authDomain
  projectId: "supplylink-prod",                    // ← paste your projectId
  storageBucket: "supplylink-prod.appspot.com",    // ← paste your storageBucket
  messagingSenderId: "123456789012",               // ← paste your messagingSenderId
  appId: "1:123456789012:web:abcdef1234567890"    // ← paste your appId
};

window.USE_FIREBASE = true;  // ← CHANGE false → true
```

> ⚠️ **Important:** Every field must be filled in. Even one wrong value will break the connection.

**Save the file** — that's it! The app is now connected to Firebase.

---

## 🔒 Firestore Database Rules {#firestore-rules}

By default, "test mode" rules expire after 30 days. To keep the app working, update the Firestore rules:

1. In **Firebase Console** → **Firestore Database** → click **"Rules"** tab

2. Replace the existing rules with:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Products — anyone can read, only write if logged in (admin handles this)
    match /products/{productId} {
      allow read: if true;
      allow write: if true; // Tighten this in production
    }

    // Orders — anyone can read/write (lock down by user ID in production)
    match /orders/{orderId} {
      allow read, write: if true;
    }

    // Store profiles
    match /stores/{storeId} {
      allow read, write: if true;
    }
  }
}
```

3. Click **"Publish"**

> 💡 These are **development rules** — open to all. Before going live (production), restrict access using Firebase Authentication.

---

## 🚀 First-Time App Usage {#first-time-usage}

Once Firebase is connected:

### As Admin (add products first)

1. Open `index.html` in your browser
2. Click the **"Admin"** tab on the login form
3. Enter any credentials → click **"Sign In"**
4. Go to **Products** tab in Admin Panel
5. Click **"Add Product"** → fill in all fields → **Save**
6. The product instantly appears in the store catalog ✅

### As Store Owner

1. Open `index.html` in your browser
2. Stay on **"Store Owner"** tab
3. Click **"Register your store"** link
4. Fill in **Store Name**, **Owner Name**, **Address**
5. Click **"Register & Continue"**
6. Browse the catalog → Add to cart → Place order
7. Admin will see the order live in the Admin panel ✅

---

## 👥 Access Roles {#access-roles}

| Role | Login Tab | What they can do |
|---|---|---|
| **Store Owner** | Store Owner | Browse products, place orders, track deliveries, manage payments |
| **Admin** | Admin | Add/edit/delete products, update order status, view all orders |

> Currently there is no password enforcement — this is a demo/MVP setup. For production, integrate **Firebase Authentication** with phone OTP.

---

## 🗂️ Firestore Collection Structure

Once you start using the app, Firebase will automatically create these collections:

```
Firestore Database/
│
├── products/               ← Created by Admin via Add Product
│   └── {auto-id}/
│       ├── name: "Aashirvaad Chakki Atta"
│       ├── brand: "Aashirvaad"
│       ├── category: "grains"
│       ├── price: 185           ← wholesale price
│       ├── mrp: 215             ← MRP for margin calculation
│       ├── moq: 10              ← minimum order quantity
│       ├── stock: 500
│       ├── unit: "5 kg"
│       └── image: "https://..."
│
├── orders/                 ← Created when store places an order
│   └── {auto-id}/
│       ├── date: "2026-04-22"
│       ├── status: "processing" / "packed" / "shipped" / "delivered"
│       ├── total: 6450
│       ├── paymentMethod: "credit" / "upi" / "cod"
│       ├── storeName: "Sharma General Store"
│       ├── items: [ { name, qty, price, mrp } ]
│       └── createdAt: Timestamp
│
└── stores/                 ← Created on store registration
    └── store1/
        ├── name: "Sharma General Store"
        ├── owner: "Rahul Sharma"
        ├── phone: "9876543210"
        ├── address: "Bengaluru"
        ├── creditLimit: 50000
        └── creditUsed: 15700
```

---

## 🛠️ Troubleshooting {#troubleshooting}

### ❌ "Firebase not connected" / "Offline Mode" badge showing

- Open `js/firebase-config.js`
- Check that `USE_FIREBASE = true` (not `false`)
- Check that all 6 config values are pasted correctly — no `"YOUR_..."` placeholders remaining
- Open browser DevTools (F12) → Console tab → look for red error messages

### ❌ "Permission denied" error in console

- Go to Firebase Console → Firestore → Rules
- Make sure you've published the open rules shown in the [Rules section](#firestore-rules) above

### ❌ Products not showing in catalog

- Log in as **Admin** first
- Go to **Products** tab in Admin panel
- Click **"Add Product"** and add at least one product
- Products only appear after an admin adds them — there are no pre-loaded products

### ❌ Orders not showing in Admin panel

- Orders are created when a Store Owner places an order via cart checkout
- Check the **Orders** tab in admin panel, not the Overview

### ❌ App redirects to login immediately

- The app uses `localStorage` for session. If the browser clears storage, you'll need to log in again
- This is normal behavior. In production, use Firebase Auth tokens

---

## 🔐 Production Checklist (Before Going Live)

- [ ] Replace test Firestore rules with authenticated rules
- [ ] Integrate Firebase Authentication (Phone OTP recommended for kirana stores)
- [ ] Enable Firebase App Check to prevent API key abuse
- [ ] Remove `USE_FIREBASE = true` line from client code and use environment variables
- [ ] Set up Firebase Hosting: `firebase deploy --only hosting`
- [ ] Add a custom domain (e.g. `supplylink.in`)
- [ ] Enable Firebase Crashlytics for error tracking

---

## 📞 Quick Reference

| What | Where |
|---|---|
| Firebase Console | https://console.firebase.google.com/ |
| Your config file | `js/firebase-config.js` |
| Add products | Admin Panel → Products → Add Product |
| View live orders | Admin Panel → Live Orders tab |
| Change order status | Admin Panel → Live Orders → Status dropdown |
| Store profile | Profile page (after login as Store Owner) |

---

*Built with ❤️ using Firebase Firestore + Vanilla JS — SupplyLink MVP v2.0*
