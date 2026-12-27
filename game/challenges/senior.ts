import type { Challenge } from "../contract";

/** Bugs that hide behind code that looks fine: mutation, promises, sorting, time and money. */
export const SENIOR: Challenge[] = [
  {
    id: "sort-as-text", title: "\"Price: low to high\" is not", service: "search", difficulty: "senior", file: "search/sort.js",
    story: "Sorting by price puts ₹1,099 before ₹249. Return the prices from the lowest to the highest.",
    starter: `function sortPrices(prices) {
  const list = [...prices];
  list.sort();
  return list;
}`,
    solution: `function sortPrices(prices) {
  const list = [...prices];
  list.sort((a, b) => a - b);
  return list;
}`,
    hint: "Without a compare function, sort() turns everything into text first. \"1099\" comes before \"249\" in a dictionary.",
    entry: "sortPrices",
    tests: [
      { args: [[249, 1099, 99]], expect: [99, 249, 1099], label: "three prices" },
      { args: [[5, 40, 300]], expect: [5, 40, 300], label: "already in order" },
      { args: [[]], expect: [], label: "no results" },
      { args: [[1000, 200, 30, 4]], expect: [4, 30, 200, 1000], label: "different lengths", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "list.sort((a, b) => a - b);",
        "list.sort((a, b) => b - a);",
        "list.sort((a, b) => a > b);",
      ],
      why: "sort() compares as text unless you give it a function that compares numbers.",
    },
  },
  {
    id: "shared-defaults", title: "Gift wrap leaks into the next cart", service: "cart", difficulty: "senior", file: "cart/create.js",
    story: "One customer picks gift wrap, and every cart after that has it too. Each new cart must start from clean defaults.",
    starter: `const DEFAULTS = { giftWrap: false, express: false };

function newCart(choices) {
  return Object.assign(DEFAULTS, choices);
}`,
    solution: `const DEFAULTS = { giftWrap: false, express: false };

function newCart(choices) {
  return Object.assign({}, DEFAULTS, choices);
}`,
    hint: "Which object does Object.assign change? Who else is using that object?",
    entry: "newCart",
    tests: [
      { args: [{ giftWrap: true }], expect: { giftWrap: true, express: false }, label: "a cart with gift wrap" },
      { args: [{}], expect: { giftWrap: false, express: false }, label: "the next cart, no choices" },
      { args: [{ express: true }], expect: { giftWrap: false, express: true }, label: "express only" },
      { args: [{}], expect: { giftWrap: false, express: false }, label: "and one more plain cart", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "return Object.assign({}, DEFAULTS, choices);",
        "return Object.assign(DEFAULTS, {}, choices);",
        "return Object.assign({}, choices, DEFAULTS);",
      ],
      why: "Object.assign writes into its first argument. Here that was the shared defaults object.",
    },
  },
  {
    id: "promise-total", title: "Order total is \"[object Promise]\"", service: "checkout", difficulty: "senior", file: "checkout/total.js",
    story: "The price service became async last week, and totals turned into nonsense. Wait for every price, then return the sum.",
    starter: `const PRICES = { mug: 249, kettle: 1299, chai: 180 };
const lookUp = async (id) => PRICES[id];

async function orderTotal(ids) {
  const prices = ids.map((id) => lookUp(id));
  return prices.reduce((sum, p) => sum + p, 0);
}`,
    solution: `const PRICES = { mug: 249, kettle: 1299, chai: 180 };
const lookUp = async (id) => PRICES[id];

async function orderTotal(ids) {
  const prices = await Promise.all(ids.map((id) => lookUp(id)));
  return prices.reduce((sum, p) => sum + p, 0);
}`,
    hint: "await on an array of promises does nothing useful. Which helper waits for a whole list?",
    entry: "orderTotal",
    tests: [
      { args: [["mug", "chai"]], expect: 429, label: "two items" },
      { args: [["kettle"]], expect: 1299, label: "one item" },
      { args: [[]], expect: 0, label: "nothing in the order" },
      { args: [["mug", "mug", "kettle"]], expect: 1797, label: "the same item twice", hidden: true },
    ],
    noCode: {
      line: 4,
      options: [
        "const prices = await Promise.all(ids.map((id) => lookUp(id)));",
        "const prices = await ids.map((id) => lookUp(id));",
        "const prices = ids.map(async (id) => await lookUp(id));",
      ],
      why: "map() with an async function gives a list of promises. Promise.all turns that into a list of values.",
    },
  },
  {
    id: "reminder-loop", title: "All reminders are about the same slot", service: "notifications", difficulty: "senior", file: "push/reminders.js",
    story: "Three customers get the same message, \"Arriving at undefined\". Every reminder must mention its own slot.",
    starter: `function buildReminders(slots) {
  const jobs = [];
  for (var i = 0; i < slots.length; i++) {
    jobs.push(() => "Arriving at " + slots[i]);
  }
  return jobs.map((job) => job());
}`,
    solution: `function buildReminders(slots) {
  const jobs = [];
  for (let i = 0; i < slots.length; i++) {
    jobs.push(() => "Arriving at " + slots[i]);
  }
  return jobs.map((job) => job());
}`,
    hint: "The functions run after the loop has ended. What is i by then?",
    entry: "buildReminders",
    tests: [
      { args: [["9 am", "1 pm"]], expect: ["Arriving at 9 am", "Arriving at 1 pm"], label: "two slots" },
      { args: [["6 pm"]], expect: ["Arriving at 6 pm"], label: "one slot" },
      { args: [[]], expect: [], label: "no slots" },
      { args: [["7 am", "8 am", "9 am"]], expect: ["Arriving at 7 am", "Arriving at 8 am", "Arriving at 9 am"], label: "three slots", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "for (let i = 0; i < slots.length; i++) {",
        "for (var i = 0; i < slots.length - 1; i++) {",
        "for (var i = slots.length - 1; i >= 0; i--) {",
      ],
      why: "var gives all functions the same i, and by the time they run the loop is over. let makes a new i for every round.",
    },
  },
  {
    id: "paise-rounding", title: "One paisa is missing in the ledger", service: "payments", difficulty: "senior", file: "payments/paise.js",
    story: "The bank counts in paise, and our numbers are off by one for some prices. Turn rupees into a whole number of paise.",
    starter: `function toPaise(rupees) {
  return Math.floor(rupees * 100);
}`,
    solution: `function toPaise(rupees) {
  return Math.round(rupees * 100);
}`,
    hint: "Try 1.15 * 100 in a console.",
    entry: "toPaise",
    tests: [
      { args: [1.15], expect: 115, label: "₹1.15" },
      { args: [499], expect: 49900, label: "a round price" },
      { args: [8.2], expect: 820, label: "₹8.20" },
      { args: [0.29], expect: 29, label: "₹0.29", hidden: true },
      { args: [1234.56], expect: 123456, label: "₹1,234.56", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "return Math.round(rupees * 100);",
        "return Math.round(rupees) * 100;",
        "return rupees * 100;",
      ],
      why: "1.15 * 100 is 114.99999999999999 for a computer. Rounding to the nearest number repairs that, cutting off does not.",
    },
  },
  {
    id: "duplicate-push", title: "The same notification arrives twice", service: "notifications", difficulty: "senior", file: "push/dedupe.js",
    story: "The queue sometimes delivers a message twice. Keep the first one for every id, in the same order.",
    starter: `function dedupe(messages) {
  return messages.filter((m, i) => messages.indexOf(m) === i);
}`,
    solution: `function dedupe(messages) {
  return messages.filter((m, i) => messages.findIndex((x) => x.id === m.id) === i);
}`,
    hint: "Two objects with equal contents are not === to each other. What makes two messages \"the same\" here?",
    entry: "dedupe",
    tests: [
      { args: [[{ id: 1, text: "Packed" }, { id: 1, text: "Packed" }, { id: 2, text: "Shipped" }]], expect: [{ id: 1, text: "Packed" }, { id: 2, text: "Shipped" }], label: "one repeated" },
      { args: [[{ id: 5, text: "Sale!" }, { id: 6, text: "Sale!" }]], expect: [{ id: 5, text: "Sale!" }, { id: 6, text: "Sale!" }], label: "same text, different ids" },
      { args: [[]], expect: [], label: "an empty queue" },
      { args: [[{ id: 3, text: "A" }, { id: 4, text: "B" }, { id: 3, text: "A2" }]], expect: [{ id: 3, text: "A" }, { id: 4, text: "B" }], label: "repeated later with new text", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "return messages.filter((m, i) => messages.findIndex((x) => x.id === m.id) === i);",
        "return messages.filter((m, i) => messages.findIndex((x) => x.text === m.text) === i);",
        "return [...new Set(messages)];",
      ],
      why: "indexOf and Set compare objects by identity. Two messages with the same id are still two different objects.",
    },
  },
  {
    id: "pin-regex", title: "The PIN code is valid only every second time", service: "delivery slots", difficulty: "senior", file: "delivery/pin.js",
    story: "Press \"Check\" twice and the same PIN code fails. A PIN has exactly six digits and does not start with 0.",
    starter: `const PIN = /^[1-9]\\d{5}$/g;

function isPin(text) {
  return PIN.test(text);
}`,
    solution: `const PIN = /^[1-9]\\d{5}$/;

function isPin(text) {
  return PIN.test(text);
}`,
    hint: "What does the g flag make test() remember between calls?",
    entry: "isPin",
    tests: [
      { args: ["560001"], expect: true, label: "first check" },
      { args: ["560001"], expect: true, label: "the same PIN again" },
      { args: ["060001"], expect: false, label: "starts with 0" },
      { args: ["5600012"], expect: false, label: "seven digits" },
      { args: ["560001"], expect: true, label: "and once more", hidden: true },
    ],
    noCode: {
      line: 0,
      options: [
        "const PIN = /^[1-9]\\d{5}$/;",
        "const PIN = /[1-9]\\d{5}/;",
        "const PIN = /^\\d{6}$/;",
      ],
      why: "A regex with the g flag remembers where it stopped and starts there next time. For a yes or no question, leave g out.",
    },
  },
  {
    id: "slot-overlap", title: "Back-to-back slots are refused", service: "delivery slots", difficulty: "senior", file: "delivery/overlap.js",
    story: "A courier with a 9 to 11 slot cannot take 11 to 13. Two slots clash only if they share some time, not when one starts as the other ends.",
    starter: `function clash(a, b) {
  return a.from <= b.to && b.from <= a.to;
}`,
    solution: `function clash(a, b) {
  return a.from < b.to && b.from < a.to;
}`,
    hint: "Put a = 9 to 11 and b = 11 to 13 into the condition.",
    entry: "clash",
    tests: [
      { args: [{ from: 9, to: 11 }, { from: 11, to: 13 }], expect: false, label: "back to back" },
      { args: [{ from: 9, to: 12 }, { from: 11, to: 13 }], expect: true, label: "one shared hour" },
      { args: [{ from: 9, to: 18 }, { from: 11, to: 12 }], expect: true, label: "one inside the other" },
      { args: [{ from: 14, to: 16 }, { from: 9, to: 11 }], expect: false, label: "far apart" },
      { args: [{ from: 11, to: 12 }, { from: 9, to: 18 }], expect: true, label: "inside, the other way round", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "return a.from < b.to && b.from < a.to;",
        "return a.from < b.to || b.from < a.to;",
        "return a.from <= b.from && a.to >= b.to;",
      ],
      why: "At exactly 11 one slot is over and the next begins. Strict comparisons leave that touching point out.",
    },
  },
  {
    id: "page-two", title: "Page 2 of the search is empty", service: "search", difficulty: "senior", file: "search/page.js",
    story: "The first page is fine, all others are blank or wrong. Pages start at 1, and each shows `size` results.",
    starter: `function pageOf(results, page, size) {
  const start = (page - 1) * size;
  return results.slice(start, size);
}`,
    solution: `function pageOf(results, page, size) {
  const start = (page - 1) * size;
  return results.slice(start, start + size);
}`,
    hint: "slice(start, end). What is the end on page 2?",
    entry: "pageOf",
    tests: [
      { args: [["a", "b", "c", "d", "e"], 1, 2], expect: ["a", "b"], label: "page 1" },
      { args: [["a", "b", "c", "d", "e"], 2, 2], expect: ["c", "d"], label: "page 2" },
      { args: [["a", "b", "c", "d", "e"], 3, 2], expect: ["e"], label: "the last, shorter page" },
      { args: [["a", "b", "c", "d", "e", "f", "g"], 2, 3], expect: ["d", "e", "f"], label: "three per page", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "return results.slice(start, start + size);",
        "return results.slice(start, page + size);",
        "return results.splice(start, start + size);",
      ],
      why: "The second argument of slice() is where to stop, not how many to take.",
    },
  },
  {
    id: "upi-backoff", title: "UPI retries hammer the bank", service: "UPI retries", difficulty: "senior", file: "payments/backoff.js",
    story: "The bank asked us to slow down. The wait should double after every failed try (1, 2, 4, 8 seconds with base 1), and never go over 30 seconds.",
    starter: `function retryDelays(base, tries) {
  const delays = [];
  for (let i = 0; i < tries; i++) {
    delays.push(Math.min(base * (i + 1), 30));
  }
  return delays;
}`,
    solution: `function retryDelays(base, tries) {
  const delays = [];
  for (let i = 0; i < tries; i++) {
    delays.push(Math.min(base * 2 ** i, 30));
  }
  return delays;
}`,
    hint: "Write down the first four waits you want. How do you get from i to each of them?",
    entry: "retryDelays",
    tests: [
      { args: [1, 4], expect: [1, 2, 4, 8], label: "base 1" },
      { args: [2, 3], expect: [2, 4, 8], label: "base 2" },
      { args: [5, 5], expect: [5, 10, 20, 30, 30], label: "capped at 30" },
      { args: [1, 0], expect: [], label: "no retries", hidden: true },
      { args: [3, 2], expect: [3, 6], label: "base 3", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "delays.push(Math.min(base * 2 ** i, 30));",
        "delays.push(Math.min(base * 2 * i, 30));",
        "delays.push(Math.min(base ** i, 30));",
      ],
      why: "Adding the same amount each time grows slowly. Doubling means a power of two.",
    },
  },
  {
    id: "alert-zero", title: "Low-stock alerts cannot be switched off", service: "inventory", difficulty: "senior", file: "inventory/alert.js",
    story: "A seller sets the alert level to 0 to stop the emails, and still gets them. Use 5 only when no level was chosen.",
    starter: `function needsAlert(stock, settings) {
  const level = settings.level || 5;
  return stock < level;
}`,
    solution: `function needsAlert(stock, settings) {
  const level = settings.level ?? 5;
  return stock < level;
}`,
    hint: "What does 0 || 5 give?",
    entry: "needsAlert",
    tests: [
      { args: [3, { level: 0 }], expect: false, label: "alerts switched off" },
      { args: [3, {}], expect: true, label: "no level chosen" },
      { args: [8, { level: 10 }], expect: true, label: "a higher level" },
      { args: [0, { level: 0 }], expect: false, label: "sold out, still switched off", hidden: true },
      { args: [7, {}], expect: false, label: "enough stock", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const level = settings.level ?? 5;",
        "const level = settings.level && 5;",
        "const level = settings.level === 0 ? 5 : settings.level;",
      ],
      why: "0 is a real choice here, but || treats it like nothing. ?? looks only for null and undefined.",
    },
  },
  {
    id: "rank-order", title: "Two-star products lead the page", service: "ranking", difficulty: "senior", file: "ranking/order.js",
    story: "The best rated products must come first. Only when two have the same rating should the cheaper one win.",
    starter: `function rank(products) {
  return [...products].sort((a, b) => a.price - b.price || b.rating - a.rating).map((p) => p.id);
}`,
    solution: `function rank(products) {
  return [...products].sort((a, b) => b.rating - a.rating || a.price - b.price).map((p) => p.id);
}`,
    hint: "In x || y, when is y looked at?",
    entry: "rank",
    tests: [
      { args: [[{ id: "a", rating: 2, price: 99 }, { id: "b", rating: 5, price: 499 }]], expect: ["b", "a"], label: "cheap but bad" },
      { args: [[{ id: "a", rating: 4, price: 300 }, { id: "b", rating: 4, price: 200 }]], expect: ["b", "a"], label: "same rating" },
      { args: [[]], expect: [], label: "nothing found" },
      { args: [[{ id: "a", rating: 3, price: 100 }, { id: "b", rating: 5, price: 900 }, { id: "c", rating: 5, price: 700 }, { id: "d", rating: 1, price: 10 }]], expect: ["c", "b", "a", "d"], label: "four products", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "return [...products].sort((a, b) => b.rating - a.rating || a.price - b.price).map((p) => p.id);",
        "return [...products].sort((a, b) => a.rating - b.rating || a.price - b.price).map((p) => p.id);",
        "return [...products].sort((a, b) => b.rating - a.rating && a.price - b.price).map((p) => p.id);",
      ],
      why: "The second comparison is only asked when the first one gives 0, so the more important rule goes first.",
    },
  },
  {
    id: "gst-inside", title: "GST on the invoice is too high", service: "GST", difficulty: "senior", file: "billing/invoice.js",
    story: "Shelf prices already include GST. For ₹1,180 at 18% the invoice must show ₹180 of tax, but it shows ₹212.",
    starter: `function gstInside(total, rate) {
  const tax = (total * rate) / 100;
  return Math.round(tax);
}`,
    solution: `function gstInside(total, rate) {
  const tax = (total * rate) / (100 + rate);
  return Math.round(tax);
}`,
    hint: "If the price without tax is 100, how much is the total? What share of that total is tax?",
    entry: "gstInside",
    tests: [
      { args: [1180, 18], expect: 180, label: "₹1,180 at 18%" },
      { args: [105, 5], expect: 5, label: "₹105 at 5%" },
      { args: [500, 0], expect: 0, label: "no tax" },
      { args: [999, 12], expect: 107, label: "₹999 at 12%", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const tax = (total * rate) / (100 + rate);",
        "const tax = total - (total * rate) / 100;",
        "const tax = (total / 100) * (rate - 1);",
      ],
      why: "The total is 118 parts, not 100, and 18 of them are tax.",
    },
  },
];
