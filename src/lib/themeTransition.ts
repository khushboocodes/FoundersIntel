import { flushSync } from "react-dom";

type DocumentWithVT = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

/**
 * Switches theme with a smooth directional shutter wipe (View Transitions API):
 * - light mode: top-to-bottom reveal
 * - dark mode: bottom-to-top reveal
 * Falls back gracefully to a smooth CSS color transition where unsupported.
 */
export function toggleThemeWithShutter(
  nextTheme: "light" | "dark",
  setTheme: (theme: string) => void,
) {
  const root = document.documentElement;
  const doc = document as DocumentWithVT;
  const prefersReduced =
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  const applyThemeDom = () => {
    flushSync(() => {
      setTheme(nextTheme);
    });
    // Ensure CSS variables flip synchronously before View Transition captures the "new" frame
    root.classList.remove("light", "dark");
    root.classList.add(nextTheme);
    root.style.colorScheme = nextTheme;
  };

  if (prefersReduced || typeof doc.startViewTransition !== "function") {
    root.classList.add("theme-switching");
    applyThemeDom();
    window.setTimeout(() => {
      root.classList.remove("theme-switching");
    }, 380);
    return;
  }

  root.setAttribute("data-theme-transition", nextTheme);
  const transition = doc.startViewTransition(() => {
    applyThemeDom();
  });

  transition.finished.finally(() => {
    root.removeAttribute("data-theme-transition");
  });
}
