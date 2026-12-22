// Apply the saved choice before the first paint, including on deep links.
(function () {
  try {
    const saved = localStorage.getItem("betterlife_preferences_v1");
    const theme = saved && JSON.parse(saved).theme;
    if (theme === "dark" || theme === "light") {
      document.documentElement.classList.add(theme);
      document.documentElement.style.colorScheme = theme;
    }
  } catch {
    // The stylesheet follows the OS if storage is unavailable.
  }
})();
