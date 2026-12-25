const statusElement = document.querySelector("#blog-status");
const postGrid = document.querySelector("#post-grid");
const categoryFilter = document.querySelector("#category-filter");
let postSources = getFilteredPosts(window.PORTFOLIO_POSTS);
let loadedPosts = [];

categoryFilter.addEventListener("change", renderPosts);

if (!window.DOMPurify || !window.marked || typeof window.marked.parse !== "function") {
  statusElement.textContent = "The blog viewer could not load. Check your internet connection and reload.";
} else {
  initBlog();
}

function getFilteredPosts(list) {
  return (Array.isArray(list) ? list : []).filter((post) => post && !post.draft);
}

function parseRemotePostsJs(text) {
  const match = text.match(/window\.PORTFOLIO_POSTS\s*=\s*(\[[\s\S]*\])/);
  if (!match) {
    return null;
  }
  const parsed = new Function(`"use strict"; return (${match[1]});`)();
  return Array.isArray(parsed) ? parsed : null;
}

async function initBlog() {
  if (/\.github\.io$/i.test(window.location.hostname)) {
    try {
      const res = await fetch(
        `https://raw.githubusercontent.com/asheekujjaman/asheekujjaman/main/posts.js?t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const fresh = parseRemotePostsJs(await res.text());
        if (fresh) {
          window.PORTFOLIO_POSTS = fresh;
          postSources = getFilteredPosts(fresh);
        }
      }
    } catch (error) {
      // Fall back to bundled posts.js
    }
  }

  if (postSources.length === 0) {
    statusElement.textContent = "No posts yet. Open Manage posts to publish your first article.";
  } else {
    loadPosts();
  }
}

async function loadPosts() {
  statusElement.textContent = "Loading posts…";
  postGrid.replaceChildren(
    ...Array.from({ length: Math.min(postSources.length, 3) }, createSkeletonCard)
  );
  const results = await Promise.all(postSources.map(loadPostSummary));
  loadedPosts = results.filter(Boolean);
  const categories = [...new Set(loadedPosts.map((post) => post.category))]
    .sort((a, b) => a.localeCompare(b));

  for (const category of categories) {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    categoryFilter.append(option);
  }

  const failedCount = postSources.length - loadedPosts.length;
  statusElement.textContent = failedCount
    ? `${failedCount} link${failedCount === 1 ? "" : "s"} could not be loaded. Check the URL and make sure GitHub files are public.`
    : "";
  if (loadedPosts.length === 0 && failedCount === 0) {
    statusElement.textContent = "No posts yet. Add a public GitHub file or webpage link and category in posts.js.";
  }
  renderPosts();
}

async function loadPostSummary(source) {
  try {
    const type = getPostType(source);
    const category = getCategory(source);
    if (type === "inline") {
      const html = renderMarkdown(source.content);
      return {
        ...source,
        ...readMarkdownDetails(html, source),
        id: source.id || "post",
        type,
        category,
      };
    }
    if (type === "webpage") {
      const url = normalizeWebpageUrl(source.url);
      return {
        ...source,
        type,
        url,
        category,
        title: source.title || new URL(url).hostname,
        excerpt: source.excerpt || "Open the original webpage.",
      };
    }

    const rawUrl = toRawGitHubFileUrl(source.url);
    const response = await fetch(rawUrl);
    if (!response.ok) {
      throw new Error(`GitHub returned ${response.status} for ${source.url}`);
    }
    const content = await response.text();
    if (!content.trim()) {
      throw new Error(`The GitHub file is empty: ${source.url}`);
    }

    if (type === "text") {
      return {
        ...source,
        type,
        category,
        title: source.title || getFileTitle(source.url),
        excerpt: source.excerpt || getTextExcerpt(content),
        text: content,
      };
    }

    const html = renderMarkdown(content, rawUrl);
    return {
      ...source,
      ...readMarkdownDetails(html, source),
      type,
      category,
      rawUrl,
    };
  } catch (error) {
    console.error("Could not load a blog post source.", error);
    return null;
  }
}

function renderPosts() {
  const category = categoryFilter.value;
  const visiblePosts = category === "all"
    ? loadedPosts
    : loadedPosts.filter((post) => post.category === category);

  if (loadedPosts.length === 0) {
    postGrid.replaceChildren();
    return;
  }
  if (visiblePosts.length === 0) {
    statusElement.textContent = "There are no posts in this category yet.";
    postGrid.replaceChildren();
    return;
  }
  if (statusElement.textContent === "There are no posts in this category yet.") {
    statusElement.textContent = "";
  }

  postGrid.replaceChildren(...visiblePosts.map(createPostCard));
}

function createSkeletonCard() {
  const card = document.createElement("div");
  card.className = "post-card is-skeleton";
  card.setAttribute("aria-hidden", "true");
  card.innerHTML = `
    <div class="skeleton-block"></div>
    <div class="post-card-content">
      <div class="skeleton-line is-chip"></div>
      <div class="skeleton-line is-title"></div>
      <div class="skeleton-line is-title is-short"></div>
      <div class="skeleton-line"></div>
      <div class="skeleton-line is-short"></div>
    </div>`;
  return card;
}

function createPostCard(post, index = 0) {
  const card = document.createElement("article");
  card.className = "post-card";
  card.style.setProperty("--i", String(Math.min(index, 8)));
  const imageUrl = post.coverImage || post.firstImage;
  if (isSafeHttpUrl(imageUrl)) {
    const image = document.createElement("img");
    image.className = "post-card-image";
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    card.append(image);
  }

  const content = document.createElement("div");
  content.className = "post-card-content";
  const meta = document.createElement("div");
  meta.className = "post-card-meta";
  const category = document.createElement("span");
  category.className = "post-category";
  category.textContent = post.category;
  meta.append(category);
  if (post.date) {
    const date = document.createElement("span");
    date.className = "post-date";
    date.textContent = post.date;
    meta.append(date);
  }

  const title = document.createElement("h2");
  title.textContent = post.title;
  const excerpt = document.createElement("p");
  excerpt.textContent = post.excerpt || "Read the full post.";

  const link = document.createElement("a");
  link.className = "post-read-link";
  if (post.type === "webpage") {
    link.href = post.url;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.append(document.createTextNode("Open webpage "));
  } else if (post.type === "inline") {
    link.href = `post.html?post=${encodeURIComponent(post.id)}`;
    link.append(document.createTextNode("Read post "));
  } else {
    link.href = `post.html?source=${encodeURIComponent(post.url)}`;
    link.append(document.createTextNode("Read post "));
  }
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "↗";
  link.append(arrow);

  content.append(meta, title, excerpt, link);
  card.append(content);
  return card;
}

function renderMarkdown(markdown, rawUrl) {
  const options = { gfm: true };
  if (rawUrl) {
    options.baseUrl = new URL(".", rawUrl).href;
  }
  return DOMPurify.sanitize(window.marked.parse(markdown, options), {
    USE_PROFILES: { html: true },
  });
}

function readMarkdownDetails(html, source) {
  const parsed = document.createElement("div");
  parsed.innerHTML = html;
  const heading = parsed.querySelector("h1, h2");
  const fallbackTitle = source.url ? getFileTitle(source.url) : source.id || "Untitled post";
  const title = source.title || (heading && heading.textContent.trim()) || fallbackTitle;
  if (
    heading
    && heading === parsed.firstElementChild
    && (heading.textContent.trim() === title || heading.tagName === "H1")
  ) {
    heading.remove();
  }
  const excerpt = source.excerpt || parsed.querySelector("p")?.textContent.trim() || "";
  const firstImage = parsed.querySelector("img")?.getAttribute("src") || "";

  return {
    title,
    excerpt: excerpt.replace(/\s+/g, " ").slice(0, 280),
    date: source.date || "",
    firstImage,
    html: DOMPurify.sanitize(parsed.innerHTML, { USE_PROFILES: { html: true } }),
  };
}

function getPostType(source) {
  if (typeof source.content === "string") {
    return "inline";
  }
  if (source.type === "webpage" || source.type === "link") {
    return "webpage";
  }
  if (source.type === "text") {
    return "text";
  }

  const pathname = new URL(source.url).pathname.toLowerCase();
  if (pathname.endsWith(".md")) {
    return "markdown";
  }
  if (pathname.endsWith(".txt")) {
    return "text";
  }
  return "webpage";
}

function getCategory(source) {
  return typeof source.category === "string" && source.category.trim()
    ? source.category.trim()
    : "Uncategorized";
}

function getFileTitle(value) {
  return decodeURIComponent(new URL(value).pathname.split("/").pop())
    .replace(/\.(md|txt)$/i, "")
    .replace(/[-_]+/g, " ") || "Untitled post";
}

function getTextExcerpt(content) {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !/^[=_*~\-\s]+$/.test(line))
    ?.slice(0, 280) || "";
}

function toRawGitHubFileUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:") {
    throw new Error("GitHub file links must use https.");
  }

  if (url.hostname === "github.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 5 || parts[2] !== "blob") {
      throw new Error("Use a GitHub file link with /blob/branch/filename.");
    }
    url.hostname = "raw.githubusercontent.com";
    url.pathname = `/${parts[0]}/${parts[1]}/${parts.slice(3).join("/")}`;
    url.search = "";
    url.hash = "";
  } else if (url.hostname !== "raw.githubusercontent.com") {
    throw new Error("Use a github.com or raw.githubusercontent.com file link.");
  }

  if (!/\.(md|txt)$/i.test(url.pathname)) {
    throw new Error("GitHub file links must point to a .md or .txt file.");
  }
  return url.href;
}

function normalizeWebpageUrl(value) {
  const url = new URL(value);
  if (!["https:", "http:"].includes(url.protocol)) {
    throw new Error("Webpage links must use http:// or https://.");
  }
  return url.href;
}

function isSafeHttpUrl(value) {
  if (!value) {
    return false;
  }
  try {
    return ["https:", "http:"].includes(new URL(value, window.location.href).protocol);
  } catch (error) {
    return false;
  }
}
