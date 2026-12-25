const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".navigation");

if (menuButton && navigation) {
  menuButton.addEventListener("click", () => {
    const isExpanded = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isExpanded));
    menuButton.setAttribute("aria-label", isExpanded ? "Open navigation" : "Close navigation");
    navigation.classList.toggle("is-open", !isExpanded);
  });

  navigation.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) {
      menuButton.setAttribute("aria-expanded", "false");
      menuButton.setAttribute("aria-label", "Open navigation");
      navigation.classList.remove("is-open");
    }
  });
}

const yearElement = document.querySelector("#current-year");
if (yearElement) {
  yearElement.textContent = String(new Date().getFullYear());
}

const themeSwitcher = document.querySelector(".theme-switcher");
const themeToggle = document.querySelector(".theme-toggle");
const themeOptions = document.querySelector(".theme-options");
const themeCurrent = document.querySelector(".theme-current");
const themeButtons = [...document.querySelectorAll(".theme-option")];
const themeStorageKey = "asheekujjaman-portfolio-theme";

if (themeSwitcher && themeToggle && themeOptions && themeCurrent && themeButtons.length > 0) {
  const isValidTheme = (theme) => themeButtons.some((button) => button.dataset.theme === theme);

  const setThemeMenuOpen = (isOpen) => {
    themeToggle.setAttribute("aria-expanded", String(isOpen));
    themeOptions.hidden = !isOpen;
  };

  const applyTheme = (theme, savePreference) => {
    const selectedButton = themeButtons.find((button) => button.dataset.theme === theme);
    if (!selectedButton) {
      return;
    }

    document.documentElement.dataset.theme = theme;
    themeCurrent.textContent = selectedButton.lastElementChild.textContent.trim();
    themeButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button === selectedButton));
    });

    if (savePreference) {
      const root = document.documentElement;
      root.classList.add("theme-transition");
      window.clearTimeout(applyTheme.timer);
      applyTheme.timer = window.setTimeout(() => root.classList.remove("theme-transition"), 500);
      try {
        window.localStorage.setItem(themeStorageKey, theme);
      } catch (error) {
        console.warn("Could not save your color theme preference.", error);
      }
    }
  };

  let savedTheme = null;
  try {
    savedTheme = window.localStorage.getItem(themeStorageKey);
  } catch (error) {
    console.warn("Could not load your saved color theme.", error);
  }

  const initialTheme = isValidTheme(savedTheme)
    ? savedTheme
    : document.documentElement.dataset.theme;
  if (isValidTheme(initialTheme)) {
    applyTheme(initialTheme, false);
  }

  themeToggle.addEventListener("click", () => {
    const isExpanded = themeToggle.getAttribute("aria-expanded") === "true";
    setThemeMenuOpen(!isExpanded);
  });

  themeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      applyTheme(button.dataset.theme, true);
      setThemeMenuOpen(false);
    });
  });

  document.addEventListener("click", (event) => {
    if (!themeSwitcher.contains(event.target)) {
      setThemeMenuOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && themeToggle.getAttribute("aria-expanded") === "true") {
      setThemeMenuOpen(false);
      themeToggle.focus();
    }
  });
}


/* ==========================================================================
   Motion & interaction enhancements
   ========================================================================== */

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const supportsObserver = "IntersectionObserver" in window;

/* ---------- Scroll progress, sticky header, back to top ---------- */

const siteHeader = document.querySelector(".site-header");
const progressBar = document.createElement("div");
progressBar.className = "scroll-progress";
progressBar.setAttribute("aria-hidden", "true");
document.body.prepend(progressBar);

const backToTop = document.createElement("button");
backToTop.type = "button";
backToTop.className = "back-to-top";
backToTop.setAttribute("aria-label", "Back to top");
backToTop.innerHTML =
  '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" /></svg>';
document.body.append(backToTop);
backToTop.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
});

let scrollTicking = false;
const updateScrollUI = () => {
  const scrollY = window.scrollY;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const progress = maxScroll > 0 ? Math.min(scrollY / maxScroll, 1) : 0;
  progressBar.style.transform = `scaleX(${progress})`;
  if (siteHeader) {
    siteHeader.classList.toggle("is-scrolled", scrollY > 12);
  }
  backToTop.classList.toggle("is-visible", scrollY > 600);
  scrollTicking = false;
};

window.addEventListener(
  "scroll",
  () => {
    if (!scrollTicking) {
      scrollTicking = true;
      window.requestAnimationFrame(updateScrollUI);
    }
  },
  { passive: true }
);
window.addEventListener("resize", updateScrollUI);
updateScrollUI();

/* ---------- Reveal on scroll ---------- */

const revealSelector = [
  ".about .section-label",
  ".about h2",
  ".about-details",
  ".stat",
  ".stats-note",
  ".work-heading > div",
  ".work-heading > p",
  ".experience-item",
  ".toolkit > .section-label",
  ".toolkit h2",
  ".toolkit-right > p",
  ".tool-tags span",
  ".credential-group",
  ".contact-card",
  ".blog-intro > *",
  ".blog-filter",
  ".site-footer",
].join(",");

if (!prefersReducedMotion && supportsObserver) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        const element = entry.target;
        revealObserver.unobserve(element);
        element.classList.add("is-visible");

        // Remove the helper classes once revealed so hover effects work normally.
        let cleaned = false;
        const cleanup = () => {
          if (cleaned) {
            return;
          }
          cleaned = true;
          element.classList.remove("reveal", "is-visible");
          element.style.removeProperty("--reveal-delay");
        };
        element.addEventListener("transitionend", (event) => {
          if (event.target === element && event.propertyName === "opacity") {
            cleanup();
          }
        });
        window.setTimeout(cleanup, 1800);
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
  );

  document.querySelectorAll(revealSelector).forEach((element) => {
    const siblings = [...element.parentElement.children].filter((child) =>
      child.matches(revealSelector)
    );
    const index = Math.min(Math.max(siblings.indexOf(element), 0), 8);
    element.style.setProperty("--reveal-delay", `${index * 70}ms`);
    element.classList.add("reveal");
    revealObserver.observe(element);
  });
}

/* ---------- Animated stat counters ---------- */

if (!prefersReducedMotion && supportsObserver) {
  const counterObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        counterObserver.unobserve(entry.target);
        const textNode = entry.target.firstChild;
        if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
          return;
        }
        const finalText = textNode.textContent.trim();
        const target = Number.parseInt(finalText, 10);
        if (Number.isNaN(target)) {
          return;
        }
        const padLength = finalText.length;
        const duration = 1400;
        const start = performance.now();
        const tick = (now) => {
          const progress = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          textNode.textContent = String(Math.round(target * eased)).padStart(padLength, "0");
          if (progress < 1) {
            window.requestAnimationFrame(tick);
          }
        };
        window.requestAnimationFrame(tick);
      });
    },
    { threshold: 0.6 }
  );

  document.querySelectorAll(".stat strong").forEach((counter) => counterObserver.observe(counter));
}

/* ---------- Highlight the current section in the navigation ---------- */

const sectionLinks = [...document.querySelectorAll('.navigation > a[href^="#"]:not(.nav-contact)')];
if (sectionLinks.length > 0 && supportsObserver) {
  const trackedSections = [
    document.querySelector("#home"),
    ...sectionLinks.map((link) => document.querySelector(link.getAttribute("href"))),
  ].filter(Boolean);

  const navObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        sectionLinks.forEach((link) => {
          link.classList.toggle("is-active", link.getAttribute("href") === `#${entry.target.id}`);
        });
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  trackedSections.forEach((section) => navObserver.observe(section));
}

/* ---------- Cursor spotlight on cards ---------- */

document.addEventListener(
  "pointermove",
  (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const card = event.target.closest(".contact-card, .post-card");
    if (!card) {
      return;
    }
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    card.style.setProperty("--my", `${event.clientY - rect.top}px`);
  },
  { passive: true }
);
