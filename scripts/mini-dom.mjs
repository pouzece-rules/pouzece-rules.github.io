// A minimal document for the build: just enough of the DOM for js/rules-page.js to render
// into, and a serializer that turns what it rendered into HTML. The build uses it to put
// the rendered rules into index.html, so the page arrives complete and nothing moves when
// the page script draws the same rules again in the browser.

/** Attributes written with no value when true. */
const BOOLEAN_ATTRIBUTES = ["hidden", "open", "selected"];

/** Element properties that the page sets directly and HTML writes as attributes. */
const PROPERTY_ATTRIBUTES = ["id", "type", "href", "target", "rel", "value"];

/**
 * Escape text for HTML element content.
 *
 * :param text: The text.
 * :return: The escaped text.
 */
function escapeText(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Escape text for a double-quoted HTML attribute value.
 *
 * :param text: The text.
 * :return: The escaped text.
 */
function escapeAttribute(text) {
  return escapeText(text).replace(/"/g, "&quot;");
}

/**
 * One element: its tag, properties, attributes and children.
 */
export class MiniElement {
  /**
   * :param tag: The tag name.
   */
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.className = "";
    this.hidden = false;
    this.open = false;
    this.text = "";
  }

  /** The text, as the page sets it; setting it removes the children. */
  get textContent() {
    return this.text + this.children.map((child) => child.textContent).join("");
  }

  set textContent(value) {
    this.text = String(value);
    this.children = [];
  }

  /**
   * :param name: Attribute name.
   * :param value: Attribute value.
   */
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  /**
   * :param name: Attribute name.
   * :return: The value, or null.
   */
  getAttribute(name) {
    return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null;
  }

  /**
   * :param nodes: Elements to add at the end.
   */
  append(...nodes) {
    this.children.push(...nodes);
  }

  /**
   * :param nodes: Elements to put in place of the children.
   */
  replaceChildren(...nodes) {
    this.text = "";
    this.children = [...nodes];
  }

  /**
   * The children as HTML. A select marks the option whose value it holds as selected.
   *
   * :return: The HTML.
   */
  innerHTML() {
    if (this.tag === "select") {
      for (const option of this.children) {
        option.selected = option.value === this.value;
      }
    }
    return escapeText(this.text) + this.children.map((child) => child.outerHTML()).join("");
  }

  /**
   * The element and its children as HTML.
   *
   * :return: The HTML.
   */
  outerHTML() {
    const parts = [this.tag];
    for (const name of PROPERTY_ATTRIBUTES) {
      if (this[name] !== undefined && this[name] !== "") {
        parts.push(`${name}="${escapeAttribute(this[name])}"`);
      }
    }
    if (this.className) {
      parts.push(`class="${escapeAttribute(this.className)}"`);
    }
    for (const [key, value] of Object.entries(this.dataset)) {
      parts.push(`data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}="${escapeAttribute(value)}"`);
    }
    for (const [name, value] of Object.entries(this.attributes)) {
      parts.push(`${name}="${escapeAttribute(value)}"`);
    }
    for (const name of BOOLEAN_ATTRIBUTES) {
      if (this[name] === true) {
        parts.push(name);
      }
    }
    return `<${parts.join(" ")}>${this.innerHTML()}</${this.tag}>`;
  }
}

/**
 * A document whose getElementById gives one element per id, made on first use.
 */
export class MiniDocument {
  constructor() {
    this.elements = new Map();
  }

  /**
   * :param tag: The tag name.
   * :return: A new element.
   */
  createElement(tag) {
    return new MiniElement(tag);
  }

  /**
   * :param id: An element id.
   * :return: The element for that id.
   */
  getElementById(id) {
    if (!this.elements.has(id)) {
      const element = new MiniElement("div");
      element.id = id;
      this.elements.set(id, element);
    }
    return this.elements.get(id);
  }
}
