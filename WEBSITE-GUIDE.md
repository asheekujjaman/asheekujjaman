# Portfolio & Blog Website Maintenance Guide (`WEBSITE-GUIDE.md`)

> This file contains the internal setup, customization, and blog admin instructions for the portfolio website hosted at **https://asheekujjaman.github.io/asheekujjaman/** (moved from `README.md` so `README.md` serves as your public GitHub Profile page at `https://github.com/asheekujjaman`).

---

## Update your details

- Update the name, experience, skills, training, or contact email in `index.html` when needed.
- The footer links point to your LinkedIn profile, email, and portfolio website.
- The hero portrait is `profile.jpeg`; the header and footer avatar is `logo.jpg`.
- Replace either image file to update its photo.
- The network-line background texture is `network-texture.svg`.
- Choose from five color themes using the header's **Theme** menu. Your choice is saved in this browser.
- The **Blog** link opens the public blog (`blog.html`), managed directly from `admin.html`.

## Run locally

Open `index.html` in a browser, or start a local static server from this folder, for example:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000`.

---

## Blog Admin Panel (`admin.html`) — Email ও Password দিয়ে লগইন এবং ফর্ম দিয়ে Post ম্যানেজমেন্ট

কোনো আলাদা সার্ভার বা Supabase ছাড়াই সরাসরি ওয়েবসাইটের **`admin.html`** পেজ থেকে (অথবা Blog পেজের **Manage posts** বাটনে ক্লিক করে) নতুন পোস্ট লিখতে, প্রিভিউ দেখতে এবং পুরনো পোস্ট আপডেট বা রিমুভ করতে পারবেন।

### ১. প্রথমবার আপনার Email ও Password সেট করুন (কোডে লুকানো থাকবে, পিসিতে সেভ করতে বলবে না)
1. লাইভ সাইটে `admin.html` খুলুন (`https://asheekujjaman.github.io/asheekujjaman/admin.html`)।
2. প্রথমবার **One-Time Admin Setup** পেজ আসবে:
   - আপনার **Email** দিন।
   - আপনার পছন্দের আলাদা **Admin Password** (কমপক্ষে ৮ অক্ষর) দিন।
   - **Get key in 1 click (pre-filled) ↗** লিংকে ক্লিক করুন (GitHub-এ সব অপশন আগে থেকেই টিক দেওয়া থাকবে—শুধু নিচে সবুজ **Generate token** চাপ দিয়ে কপি করে একবার পেস্ট করুন)।
3. **Activate Email & Password Login**-এ ক্লিক করার সাথে সাথে আপনার Email, Password ও GitHub সংযোগটি `AES-256-GCM` দিয়ে এনক্রিপ্ট হয়ে **সরাসরি GitHub-এর `admin-vault.js`-এ সেভ হয়ে যাবে** (লোকাল পিসিতে সেভ করার কোনো পপআপ আসবে না এবং কোডে Email, Password বা Key কিছুই দেখা যাবে না)।

### ২. Email ও Password দিয়ে Sign In এবং সরাসরি Live Blog-এ Post Publish
1. এরপর থেকে যেকোনো পিসি বা মোবাইল থেকে `admin.html` খুললে **শুধু আপনার Email এবং Password** দিয়ে **Sign in** করবেন।
2. **Write a post** মোডে Title, Category, Date, Visibility (`Published` বা `Draft`), Short description এবং Markdown Content লিখে **Publish post** চাপুন।
3. পোস্টটি কোনো ডাউনলোড ছাড়াই **সরাসরি GitHub-এর `posts.js`-এ সেভ হয়ে লাইভ ব্লগে চলে আসবে!**
4. বাম পাশের তালিকা থেকে যেকোনো পুরনো পোস্টে ক্লিক করে এডিট বা **Remove post** করতে পারবেন এবং **Login settings** থেকে যেকোনো সময় Email বা Password বদলাতে পারবেন।

---

## ম্যানুয়ালি `posts.js` দিয়ে Blog post যোগ করতে চাইলে (ঐচ্ছিক)

`posts.js` ফাইলে public GitHub `.md`/`.txt` file-এর link অথবা webpage-এর link এবং category যোগ করতে পারেন:

```js
{
  url: "https://github.com/YOUR-NAME/YOUR-REPO/blob/main/path/to/file.md",
  category: "Networking",
},
```

Webpage link-এর জন্য title ও short description-ও দিতে পারেন:

```js
{
  url: "https://example.com/article",
  title: "Article title",
  excerpt: "Short description of the article.",
  category: "Networking",
},
```

## Publish with GitHub Pages

1. Push files to the `main` branch of `asheekujjaman/asheekujjaman`.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
4. GitHub Pages publishes the site at `https://asheekujjaman.github.io/asheekujjaman/`.
