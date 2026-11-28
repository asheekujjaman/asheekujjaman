# Md. Asheekujjaman — IT Systems & Network Engineering

A responsive portfolio for Md. Asheekujjaman, highlighting his experience in IT support, systems administration, and enterprise networking. It uses plain HTML, CSS, and JavaScript, with no build step or package install required.

## Update your details

- Update the name, experience, skills, training, or contact email in `index.html` when needed.
- The footer links point to your LinkedIn profile, email, and existing portfolio website.
- The hero portrait is `profile.jpeg`; the header and footer avatar is `logo.jpg`.
- Replace either image file to update its photo.
- The network-line background texture is `network-texture.svg`.
- Choose from five color themes using the header's **Theme** menu. Your choice is saved in this browser.
- The **Blog** link opens the public blog. Add links to public GitHub Markdown files in `posts.js`; the site displays each file as a post.

## Run locally

Open `index.html` in a browser, or start a local static server from this folder, for example:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## GitHub file বা webpage দিয়ে Blog post যোগ করুন

Supabase, account বা login লাগবে না। `posts.js` ফাইলে public GitHub `.md`/`.txt` file-এর link অথবা webpage-এর link এবং category যোগ করুন।

1. GitHub file-টি public রাখুন। Webpage-এর জন্য তার `https://` link ব্যবহার করুন।
2. `posts.js` খুলে একটি entry যোগ করুন। GitHub file হলে `url` ও `category` দিন:

   ```js
   {
     url: "https://github.com/YOUR-NAME/YOUR-REPO/blob/main/path/to/file.md",
     category: "Networking",
   },
   ```

   `.txt` file-ও একইভাবে যোগ হবে। Webpage link-এর জন্য title ও short description-ও দিন:

   ```js
   {
     url: "https://example.com/article",
     title: "Article title",
     excerpt: "Short description of the article.",
     category: "Networking",
   },
   ```

3. ফাইল save করে website-এর সঙ্গে GitHub-এ upload করুন। `.md`/`.txt` file website-এ post হিসেবে খুলবে। Webpage link-এ click করলে মূল webpage খুলবে। Category menu দিয়ে visitor category বেছে post দেখতে পারবে।

Headline নিজে থেকে নেওয়া হয়: `.md`-এ প্রথম heading, `.txt`-এ file name, আর webpage link-এ website name। যেকোনো entry-তে `title: "আপনার পছন্দের headline"` যোগ করলে card-এ সেই headline দেখাবে। GitHub `.md`/`.txt` post-এর post page-এও এটি দেখাবে; webpage link-এ click করলে মূল website খুলবে।

## Publish with GitHub Pages

1. Create a GitHub repository and push these files to its `main` branch, including `posts.js`.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
4. GitHub Pages will publish the site at `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

DM Sans, DM Mono, and Playfair Display are loaded from Google Fonts, with system font fallbacks if unavailable.
