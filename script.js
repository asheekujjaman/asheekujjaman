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
