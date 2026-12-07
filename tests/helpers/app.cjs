'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [];
const markup = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, attributes, source) => {
  const src = attributes.match(/\bsrc="([^"]+)"/)?.[1];
  if (!src || !/^(?:https?:)?\/\//i.test(src)) {
    scripts.push(new vm.Script(src ? fs.readFileSync(path.join(root, src), 'utf8') : source, {
      filename: src || 'index.html'
    }));
  }
  return '';
});

function matches(element, selector) {
  if (selector.startsWith('.')) return element.classList.contains(selector.slice(1));
  if (selector.startsWith('#')) return element.id === selector.slice(1);
  const attr = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
  if (attr) return element.hasAttribute(attr[1]) && (attr[2] === undefined || element.getAttribute(attr[1]) === attr[2]);
  return element.tag === selector;
}

// Only models the DOM operations used by these interaction tests. No layout, native
// validation or browser networking runs here; all records and auth events stay in memory.
class Element {
  constructor(tag, attributes = {}, parent = null) {
    this.tag = tag;
    this.parentElement = parent;
    this.attributes = attributes;
    this.children = [];
    this.listeners = new Map();
    this.style = {};
    this.firstChild = {};
    this.value = attributes.value ?? '';
    this.textContent = '';
    this.disabled = 'disabled' in attributes;
    this.classList = {
      contains: name => this.className.split(/\s+/).includes(name),
      add: name => this.classList.toggle(name, true),
      remove: name => this.classList.toggle(name, false),
      toggle: (name, force = !this.classList.contains(name)) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        if (force) classes.add(name);
        else classes.delete(name);
        this.className = [...classes].join(' ');
        return force;
      }
    };
  }
  get id() { return this.attributes.id; }
  get value() { return this.inputValue; }
  set value(value) { this.inputValue = String(value); }
  get className() { return this.attributes.class || ''; }
  set className(value) { this.attributes.class = value; }
  get innerHTML() { return this.markup || ''; }
  set innerHTML(value) {
    this.markup = value;
    this.children = [];
    parse(this, value);
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  removeAttribute(name) { delete this.attributes[name]; }
  contains(node) {
    return node === this || this.children.some(child => child.contains(node));
  }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
  getElementById(id) { return this.querySelector('#' + id); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selectors) {
    const choices = selectors.split(',').map(selector => selector.trim());
    return [...this.descendants()].filter(node => choices.some(selector => matches(node, selector)));
  }
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(callback);
  }
  dispatchEvent(event) {
    for (const callback of this.listeners.get(event.type) || []) {
      callback.call(this, { type: event.type, target: this, currentTarget: this });
    }
  }
  click() { if (!this.disabled) this.dispatchEvent({ type: 'click' }); }
}

function parse(rootElement, source) {
  const stack = [rootElement];
  const voidTags = new Set(['input', 'img', 'meta', 'link', 'br', 'hr']);
  for (const token of source.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([\w-]+)([^<>]*)>/g)) {
    const [, closing, tag, attrs] = token;
    if (closing) {
      if (stack.at(-1).tag === tag) stack.pop();
      continue;
    }
    const attributes = {};
    for (const match of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      attributes[match[1]] = match[2] ?? '';
    }
    const parent = stack.at(-1);
    const child = new Element(tag, attributes, parent);
    parent.children.push(child);
    if (!voidTags.has(tag) && !attrs.trimEnd().endsWith('/')) stack.push(child);
  }
}

function makeStorage() {
  const entries = new Map();
  return {
    getItem(key) { return entries.get(key) ?? null; },
    setItem(key, value) { entries.set(key, String(value)); },
    removeItem(key) { entries.delete(key); }
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));
const denied = () => Object.assign(new Error('Permission denied'), { code: 'permission-denied' });

function mergeMaps(previous, patch) {
  const result = { ...previous };
  for (const [key, value] of Object.entries(patch)) {
    result[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? mergeMaps(previous?.[key], value) : value;
  }
  return result;
}

function makeFirebase({ user, rejectInitialReads, records: seed = {} }) {
  const records = Object.create(null);
  const listeners = new Set();
  const writes = [];
  const authListeners = new Set();
  let nextWrite = null;
  let serial = 0;
  for (const [name, data] of Object.entries(seed)) {
    records[name] = new Map(Object.entries(structuredClone(data)));
  }
  function docs(name) { return records[name] ||= new Map(); }
  function snap(name, id) {
    const collection = docs(name);
    const metadata = { fromCache: control.cachedSnapshots, hasPendingWrites: false };
    if (id === undefined) return { metadata, docs: [...collection.keys()].map(key => snap(name, key)) };
    return { id, metadata, exists: collection.has(id), data: () => structuredClone(collection.get(id)) };
  }
  function listen(name, id, ...args) {
    // Compat SDK accepts both (onData, onError) and (options, onData, onError).
    const [ok, error] = typeof args[0] === 'function' ? args : args.slice(1);
    const listener = { name, id, ok, error };
    listeners.add(listener);
    queueMicrotask(() => {
      if (!listeners.has(listener)) return;
      if (control.rejectInitialReads) error(denied());
      else ok(snap(name, id));
    });
    return () => listeners.delete(listener);
  }
  function notify(name) {
    for (const listener of listeners) {
      if (listener.name === name) listener.ok(snap(name, listener.id));
    }
  }
  async function write(kind, name, id, change) {
    writes.push({ kind, name, id });
    const gate = nextWrite;
    nextWrite = null;
    if (gate) await gate();
    change(docs(name));
    notify(name);
  }
  const database = {
    collection(name) {
      docs(name);
      return {
        onSnapshot: (...args) => listen(name, undefined, ...args),
        add(data) {
          const id = 'auto-' + ++serial;
          return write('add', name, id, collection => collection.set(id, structuredClone(data)));
        },
        doc(id) {
          return {
            onSnapshot: (...args) => listen(name, id, ...args),
            set: (data, options) => write('set', name, id, collection => {
              collection.set(id, options?.merge ? mergeMaps(collection.get(id), data) : structuredClone(data));
            }),
            update: data => write('update', name, id, collection => {
              if (!collection.has(id)) throw Object.assign(new Error('Missing document'), { code: 'not-found' });
              collection.set(id, { ...collection.get(id), ...structuredClone(data) });
            }),
            delete: () => write('delete', name, id, collection => collection.delete(id))
          };
        }
      };
    }
  };
  const auth = {
    get currentUser() { return user; },
    onAuthStateChanged(callback) { authListeners.add(callback); callback(user); },
    async signOut() { control.switchUser(null); }
  };
  const control = {
    writes, records, rejectInitialReads, cachedSnapshots: false, notify,
    switchUser(next) {
      user = next;
      for (const callback of authListeners) callback(user);
    },
    revokeReadPermission(name) {
      for (const listener of Array.from(listeners)) {
        if (listener.name === name) {
          listeners.delete(listener);
          listener.error(denied());
        }
      }
    },
    failNextWrite() { nextWrite = () => Promise.reject(denied()); },
    holdNextWrite() {
      let release, reject;
      const promise = new Promise((resolve, fail) => { release = resolve; reject = fail; });
      nextWrite = () => promise;
      return { release, reject: () => reject(denied()) };
    }
  };
  return { sdk: { initializeApp: () => ({}), auth: () => auth, firestore: () => database }, control };
}

const defaultUser = { uid: 'alpha', displayName: 'A' };
async function startApp({ user = defaultUser, storage = makeStorage(), records, rejectInitialReads = false,
                          darkMode = false, confirm, replace, href = 'https://example.test/futari-expense/' } = {}) {
  const document = new Element('document');
  parse(document, markup);
  document.documentElement = document.querySelector('html');
  document.body = document.querySelector('body');
  const { sdk, control } = makeFirebase({ user, records, rejectInitialReads });
  const instant = new Date(2026, 11, 6, 12).getTime();
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  const media = new Element('media-query');
  media.matches = darkMode;
  control.setDarkMode = matches => {
    media.matches = matches;
    media.dispatchEvent({ type: 'change' });
  };
  const globals = {
    document, localStorage: storage, firebase: sdk, Date: Clock,
    URL, confirm, location: { href, replace },
    matchMedia: () => media,
    setTimeout: () => 0, clearTimeout() {}
  };
  globals.window = globals;
  const context = vm.createContext(globals);
  for (const script of scripts) script.runInContext(context);
  await settle();

  function byId(id) {
    const node = document.getElementById(id);
    assert.ok(node, 'Missing element: ' + id);
    return node;
  }
  return {
    document, byId, control, storage, settle,
    evaluate: code => vm.runInContext(code, context),
    input(id, value, type = 'input') {
      const element = byId(id);
      element.value = String(value);
      element.dispatchEvent({ type });
    },
    tab: name => document.querySelector('[data-tab="' + name + '"]').click(),
    visible(id) {
      for (let el = byId(id); el; el = el.parentElement) {
        if (el.hasAttribute('hidden') || el.classList.contains('hidden')) return false;
      }
      return true;
    }
  };
}

module.exports = { startApp, makeStorage };
