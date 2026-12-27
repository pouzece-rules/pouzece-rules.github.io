// Registers the page's operations with the agent runtime. agent-manifest.json loads this
// module through "actions.module"; the names in "actions.agentTools" become website_<name>.
// Every action wraps a method of the page object, so the assistant and the page's own
// controls show the same rules. Nothing here sends data anywhere.
import { App } from "./js/rules-page.js";
import { COMPARE_DESCRIPTION, COMPARE_INPUT, RULES_DESCRIPTION, RULES_INPUT, SHOW_INPUT } from "./js/action-specs.js";

/**
 * Describes the page's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.rulesAction());
    actions.register(SiteActions.compareAction());
    actions.register(SiteActions.showAction());
  }

  /** The read action that returns carriers' rules, with the rule the page shows open. */
  static rulesAction() {
    return {
      name: "get_carrier_rules",
      description: `${RULES_DESCRIPTION} On this page it also says which rule the page shows open; call it again in each turn that needs it.`,
      effect: "read",
      inputSchema: RULES_INPUT,
      execute: (args) => App.page.rules(args),
    };
  }

  /** The read action that compares one topic across every carrier. */
  static compareAction() {
    return {
      name: "compare_topic",
      description: COMPARE_DESCRIPTION,
      effect: "read",
      inputSchema: COMPARE_INPUT,
      execute: (args) => App.page.compare(args),
    };
  }

  /** The write action that opens one rule on the page. */
  static showAction() {
    return {
      name: "show_rule_on_page",
      description: "Open one carrier's rule on this page, in the table and in the one-topic view, replacing the rule open before, and scroll it into view. Call it only when the visitor asks for the exact wording or to see the rule on the page. Returns the same rule as website_get_carrier_rules.",
      effect: "write",
      inputSchema: SHOW_INPUT,
      execute: SiteActions.show,
    };
  }

  /**
   * Open the rule and bring it into view, where the visitor asked to see it.
   *
   * :param args: {carrierId, topic}.
   * :return: The page's result.
   */
  static show(args) {
    const result = App.page.showRule(args);
    if (result.ok) {
      App.page.reveal("center");
    }
    return result;
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
