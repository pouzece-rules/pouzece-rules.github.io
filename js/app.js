// Wires the page's own controls to the page object: the matrix cells, the close buttons,
// the topic picker and rule links such as #rule-aks-storage_period. Focus moves, scrolling
// and the address bar live here, never in the operations, because the assistant calls the
// same operations.
import { App } from "./rules-page.js";
import { parseRuleHash } from "./catalog.js";

/**
 * Event handlers for the visitor's own use of the page.
 */
class PageHandlers {
  /** Draw the page, attach every handler and open the rule the address names. */
  static start() {
    App.page.renderAll();
    document.getElementById("matrix-body").addEventListener("click", PageHandlers.onMatrixClick);
    document.getElementById("topic-select").addEventListener("change", PageHandlers.onTopicChange);
    if (typeof window !== "undefined") {
      window.addEventListener("hashchange", PageHandlers.openFromHash);
      PageHandlers.openFromHash();
    }
  }

  /** Open the rule a link such as #rule-aks-storage_period names. */
  static openFromHash() {
    const target = parseRuleHash(window.location.hash);
    if (!target) {
      return;
    }
    App.page.showRule(target);
    App.page.reveal();
  }

  /**
   * Keep the open rule in the address bar, so it can be shared, without a new history step.
   *
   * :param shown: {carrierId, topic}, or null to clear it.
   */
  static rememberInAddress(shown) {
    if (typeof history === "undefined" || typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    url.hash = shown ? `rule-${shown.carrierId}-${shown.topic}` : "";
    history.replaceState(null, "", url.hash ? url : url.pathname + url.search);
  }

  /** A click in the matrix: open or close a cell, or close the open rule. */
  static onMatrixClick(event) {
    const close = event.target.closest("button[data-close]");
    if (close) {
      const topic = close.dataset.close;
      const shown = App.page.shownOnPage();
      App.page.hideRule();
      PageHandlers.rememberInAddress(null);
      if (shown && shown.topic === topic) {
        // The cell that opened the rule takes focus back, so the keyboard stays in place.
        App.page.cellButtons.get(`${shown.carrierId}/${shown.topic}`)?.focus();
      }
      return;
    }
    const button = event.target.closest("button[data-carrier]");
    if (!button) {
      return;
    }
    const shown = App.page.shownOnPage();
    if (shown && shown.carrierId === button.dataset.carrier && shown.topic === button.dataset.topic) {
      App.page.hideRule();
      PageHandlers.rememberInAddress(null);
      return;
    }
    const result = App.page.showRule({ carrierId: button.dataset.carrier, topic: button.dataset.topic });
    if (result.ok) {
      PageHandlers.rememberInAddress(result.shownOnPage);
      App.page.reveal();
    }
  }

  /** A new topic in the narrow-screen picker. */
  static onTopicChange(event) {
    App.page.showTopic(event.target.value);
  }
}

PageHandlers.start();
