// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// Both reads return only public data: the carriers' general terms as the page shows them,
// with the quote and the document of each rule. Nothing here belongs to one visitor, and
// nothing here reads or changes a page.
import { compareTopic, getCarrierRules } from "../js/catalog.js";
import { COMPARE_DESCRIPTION, COMPARE_INPUT, RULES_DESCRIPTION, RULES_INPUT } from "../js/action-specs.js";

/**
 * Shares the site's reads with every agent site that calls its network.
 */
class BridgeActions {
  /** Every site on the web: both reads return only the published terms the page shows. */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.rulesAction());
    actions.register(BridgeActions.compareAction());
  }

  /** The shared read of carriers' rules, with the same name and input as the page's. */
  static rulesAction() {
    return {
      name: "get_carrier_rules",
      description: RULES_DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: RULES_INPUT,
      execute: (args) => getCarrierRules(args),
    };
  }

  /** The shared comparison of one topic across every carrier, as the page's. */
  static compareAction() {
    return {
      name: "compare_topic",
      description: COMPARE_DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: COMPARE_INPUT,
      execute: (args) => compareTopic(args),
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
