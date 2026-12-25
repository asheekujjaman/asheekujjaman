const statusElement = document.querySelector("#post-status");
const articleElement = document.querySelector("#post-article");
const searchParams = new URLSearchParams(window.location.search);
const postId = searchParams.get("post");
const sourceUrl = searchParams.get("source");
let postSources = getFilteredPosts(window.PORTFOLIO_POSTS);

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

if (!window.DOMPurify || !window.marked || typeof window.marked.parse !== "function") {
  statusElement.textContent = "The blog viewer could not load. Check your internet connection and reload.";
} else {
  initPostView();
}

async function initPostView() {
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

  if (postId) {
    const inlinePost = postSources.find((post) => post.id === postId && typeof post.content === "string");
    if (!inlinePost) {
      statusElement.textContent = "This post is not in the blog list.";
    } else {
      renderInlinePost(inlinePost);
    }
  } else if (!sourceUrl) {
    statusElement.textContent = "This post link is incomplete. Return to the blog and choose a post.";
  } else {
    const source = postSources.find((post) => post.url === sourceUrl);
    if (!source) {
      statusElement.textContent = "This post is not in the blog list.";
    } else if (getPostType(source) === "webpage") {
      statusElement.textContent = "This link opens the original webpage from the blog list.";
    } else {
      loadPost(source);
    }
  }
}

function renderInlinePost(source) {
  const html = DOMPurify.sanitize(window.marked.parse(source.content || "", { gfm: true }), {
    USE_PROFILES: { html: true },
  });
  const parsed = document.createElement("div");
  parsed.innerHTML = html;
  const heading = parsed.querySelector("h1, h2");
  const headingTitle = heading && heading.textContent.trim();
  const postTitle = source.title || headingTitle || source.id || "Untitled post";
  if (
    heading &&
    heading === parsed.firstElementChild &&
    (headingTitle === postTitle || heading.tagName === "H1")
  ) {
    heading.remove();
  }
  const postExcerpt = source.excerpt || "";
  const excerptEl = document.querySelector("#post-excerpt");
  excerptEl.textContent = postExcerpt;
  excerptEl.hidden = !postExcerpt;

  document.querySelector("#post-body").innerHTML = DOMPurify.sanitize(parsed.innerHTML, {
    USE_PROFILES: { html: true },
  });
  document.querySelector("#post-title").textContent = postTitle;
  document.querySelector("#post-category").textContent = getCategory(source);
  document.querySelector("#post-date").textContent = source.date || "";
  document.title = `${postTitle} — Md. Asheekujjaman`;
  document.querySelector('meta[name="description"]').content = postExcerpt || postTitle;

  const sourceLink = document.querySelector("#post-source");
  if (source.url) {
    sourceLink.href = source.url;
    sourceLink.hidden = false;
  } else {
    sourceLink.hidden = true;
  }

  statusElement.textContent = "";
  articleElement.hidden = false;
}

async function loadPost(source) {
  statusElement.textContent = "Loading post…";
  let rawUrl;
  let content;
  try {
    rawUrl = toRawGitHubFileUrl(source.url);
    const response = await fetch(rawUrl);
    if (!response.ok) {
      throw new Error(`GitHub returned ${response.status} for ${source.url}`);
    }
    content = await response.text();
  } catch (error) {
    console.error("Could not load this GitHub file.", error);
    statusElement.textContent = "Could not load this post. Check that the GitHub repository is public and the file link is correct.";
    return;
  }
  if (!content.trim()) {
    statusElement.textContent = "This GitHub file is empty.";
    return;
  }

  const type = getPostType(source);
  const title = source.title || getFileTitle(source.url);
  const category = getCategory(source);
  const excerpt = source.excerpt || (type === "text" ? getTextExcerpt(content) : "");

  if (type === "markdown") {
    const html = DOMPurify.sanitize(window.marked.parse(content, {
      gfm: true,
      baseUrl: new URL(".", rawUrl).href,
    }), { USE_PROFILES: { html: true } });
    const parsed = document.createElement("div");
    parsed.innerHTML = html;
    const heading = parsed.querySelector("h1, h2");
    const headingTitle = heading && heading.textContent.trim();
    const postTitle = source.title || headingTitle || title;
    if (
      heading
      && heading === parsed.firstElementChild
      && (headingTitle === postTitle || heading.tagName === "H1")
    ) {
      heading.remove();
    }
    const postExcerpt = source.excerpt || parsed.querySelector("p")?.textContent.trim() || "";
    document.querySelector("#post-excerpt").textContent = postExcerpt;
    document.querySelector("#post-body").innerHTML = DOMPurify.sanitize(parsed.innerHTML, {
      USE_PROFILES: { html: true },
    });
    document.querySelector("#post-title").textContent = postTitle;
    document.title = `${postTitle} — Md. Asheekujjaman`;
    document.querySelector('meta[name="description"]').content = postExcerpt || postTitle;
  } else {
    const plainText = document.createElement("pre");
    plainText.className = "post-plain-text";
    plainText.textContent = content;
    document.querySelector("#post-body").replaceChildren(plainText);
    document.querySelector("#post-excerpt").textContent = excerpt;
    document.querySelector("#post-title").textContent = title;
    document.title = `${title} — Md. Asheekujjaman`;
    document.querySelector('meta[name="description"]').content = excerpt || title;
  }

  document.querySelector("#post-category").textContent = category;
  document.querySelector("#post-date").textContent = source.date || "";
  const sourceLink = document.querySelector("#post-source");
  sourceLink.href = source.url;
  sourceLink.textContent = "Open original file ↗";
  statusElement.textContent = "";
  articleElement.hidden = false;
}

function getPostType(source) {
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
