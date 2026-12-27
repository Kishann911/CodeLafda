import type { Challenge } from "../contract";

/** Bugs that need a careful read: races, stale values, floating point, time zones and edge cases that meet each other. */
export const STAFF: Challenge[] = [
  {
    id: "search-race", title: "The search shows results for the wrong word", service: "search", difficulty: "staff", file: "search/live.js",
    story: "Type \"shoe\" quickly and you sometimes see results for \"sh\", because the older answer came back later. Only the answer to the newest request may be shown.",
    starter: `const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function liveSearch(typed) {
  let shown = "", latest = -1;
  await Promise.all(typed.map(async ({ word, ms }, i) => {
    latest = i;
    await wait(ms); // the server thinks
    if (i <= latest) shown = word;
  }));
  return shown;
}`,
    solution: `const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function liveSearch(typed) {
  let shown = "", latest = -1;
  await Promise.all(typed.map(async ({ word, ms }, i) => {
    latest = i;
    await wait(ms); // the server thinks
    if (i === latest) shown = word;
  }));
  return shown;
}`,
    hint: "When an answer arrives, how can it know that a newer request has been sent since?",
    entry: "liveSearch",
    tests: [
      { args: [[{ word: "sh", ms: 30 }, { word: "shoe", ms: 5 }]], expect: "shoe", label: "the old answer is slower" },
      { args: [[{ word: "sh", ms: 5 }, { word: "shoe", ms: 25 }]], expect: "shoe", label: "the old answer is faster" },
      { args: [[{ word: "mug", ms: 5 }]], expect: "mug", label: "one search" },
      { args: [[{ word: "k", ms: 20 }, { word: "ke", ms: 35 }, { word: "kettle", ms: 10 }]], expect: "kettle", label: "three searches", hidden: true },
    ],
    noCode: {
      line: 7,
      options: [
        "if (i === latest) shown = word;",
        "if (shown === \"\") shown = word;",
        "if (i < latest) shown = word;",
      ],
      why: "Every request has a number below or equal to the newest one, so the old check let all of them through.",
    },
  },
  {
    id: "oversell", title: "Two people buy the last phone", service: "inventory", difficulty: "staff", file: "inventory/sell.js",
    story: "In the flash sale we sold 5 phones and had 2. Buyers check out at the same moment, and nobody may buy when the stock is already gone.",
    starter: `const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function flashSale(stock, buyers) {
  let left = stock, sold = 0;
  const buy = async () => {
    const seen = left;
    await wait(1); // the payment
    if (seen > 0) { left = seen - 1; sold++; }
  };
  await Promise.all(Array.from({ length: buyers }, buy));
  return { sold, left };
}`,
    solution: `const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function flashSale(stock, buyers) {
  let left = stock, sold = 0;
  const buy = async () => {
    const seen = left;
    await wait(1); // the payment
    if (left > 0) { left--; sold++; }
  };
  await Promise.all(Array.from({ length: buyers }, buy));
  return { sold, left };
}`,
    hint: "How old is the value in `seen` when the payment is done?",
    entry: "flashSale",
    tests: [
      { args: [2, 5], expect: { sold: 2, left: 0 }, label: "2 phones, 5 buyers" },
      { args: [3, 1], expect: { sold: 1, left: 2 }, label: "more phones than buyers" },
      { args: [0, 4], expect: { sold: 0, left: 0 }, label: "sold out" },
      { args: [10, 10], expect: { sold: 10, left: 0 }, label: "exactly enough", hidden: true },
    ],
    noCode: {
      line: 7,
      options: [
        "if (left > 0) { left--; sold++; }",
        "if (seen > 0) { left--; sold++; }",
        "if (left > 0) { left = seen - 1; sold++; }",
      ],
      why: "The stock was read before the payment and used after it. By then other buyers had changed it.",
    },
  },
  {
    id: "split-paise", title: "The split payment loses a paisa", service: "payments", difficulty: "staff", file: "payments/split.js",
    story: "Three flatmates split ₹100 and pay ₹99.99 together. Amounts are whole paise, the shares must add up to the total, and the first people pay the extra paisa.",
    starter: `function split(paise, people) {
  const each = Math.floor(paise / people);
  const rest = paise % people;
  return Array.from({ length: people }, (_, i) => each);
}`,
    solution: `function split(paise, people) {
  const each = Math.floor(paise / people);
  const rest = paise % people;
  return Array.from({ length: people }, (_, i) => each + (i < rest ? 1 : 0));
}`,
    hint: "`rest` is worked out but never used. How many people have to pay one paisa more?",
    entry: "split",
    tests: [
      { args: [10000, 3], expect: [3334, 3333, 3333], label: "₹100 among three" },
      { args: [10000, 4], expect: [2500, 2500, 2500, 2500], label: "no remainder" },
      { args: [5, 3], expect: [2, 2, 1], label: "5 paise among three" },
      { args: [7, 1], expect: [7], label: "only one person", hidden: true },
      { args: [1001, 2], expect: [501, 500], label: "₹10.01 among two", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "return Array.from({ length: people }, (_, i) => each + (i < rest ? 1 : 0));",
        "return Array.from({ length: people }, (_, i) => each + (i <= rest ? 1 : 0));",
        "return Array.from({ length: people }, (_, i) => each + rest / people);",
      ],
      why: "The remainder has to go somewhere: one paisa each to the first `rest` people.",
    },
  },
  {
    id: "ist-midnight", title: "Orders after midnight land on yesterday", service: "orders", difficulty: "staff", file: "orders/day.js",
    story: "An order placed at 00:30 in Bengaluru is counted for the day before. Return the date in India (UTC + 5:30) for a UTC timestamp.",
    starter: `const HOUR = 60 * 60 * 1000;

function orderDay(utcMs) {
  const local = new Date(utcMs);
  return local.toISOString().slice(0, 10);
}`,
    solution: `const HOUR = 60 * 60 * 1000;

function orderDay(utcMs) {
  const local = new Date(utcMs + 5.5 * HOUR);
  return local.toISOString().slice(0, 10);
}`,
    hint: "19:00 in UTC is already half past midnight in India.",
    entry: "orderDay",
    tests: [
      { args: [1761418800000], expect: "2025-10-26", label: "00:30 at night" },
      { args: [1761372000000], expect: "2025-10-25", label: "late morning" },
      { args: [1767205860000], expect: "2026-01-01", label: "one minute into the new year" },
      { args: [1761416999000], expect: "2025-10-25", label: "one second before midnight", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "const local = new Date(utcMs + 5.5 * HOUR);",
        "const local = new Date(utcMs - 5.5 * HOUR);",
        "const local = new Date(utcMs + 5.3 * HOUR);",
      ],
      why: "toISOString always speaks UTC, so the clock has to be moved to India first. 5:30 is 5.5 hours, not 5.3.",
    },
  },
  {
    id: "word-count", title: "Trending searches crash on one word", service: "search", difficulty: "staff", file: "search/trending.js",
    story: "The trending list is fine until somebody searches for \"constructor\". Count how often each word was searched, whatever the word is.",
    starter: `function countWords(words) {
  const counts = {};
  for (const w of words) counts[w] = (counts[w] || 0) + 1;
  return Object.entries(counts);
}`,
    solution: `function countWords(words) {
  const counts = Object.create(null);
  for (const w of words) counts[w] = (counts[w] || 0) + 1;
  return Object.entries(counts);
}`,
    hint: "What is ({})[\"constructor\"]?",
    entry: "countWords",
    tests: [
      { args: [["shoe", "mug", "shoe"]], expect: [["shoe", 2], ["mug", 1]], label: "ordinary words" },
      { args: [["constructor"]], expect: [["constructor", 1]], label: "the word that crashes it" },
      { args: [[]], expect: [], label: "a quiet day" },
      { args: [["toString", "mug", "toString"]], expect: [["toString", 2], ["mug", 1]], label: "another strange word", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const counts = Object.create(null);",
        "const counts = new Object();",
        "const counts = [];",
      ],
      why: "{} already has things like \"constructor\" and \"toString\" from its prototype. Object.create(null) is truly empty.",
    },
  },
  {
    id: "await-in-try", title: "The failed payment is not caught", service: "payments", difficulty: "staff", file: "payments/charge.js",
    story: "When the bank refuses, the page crashes, although there is a catch right there. Return \"paid\" or, if the bank refuses, \"try again\".",
    starter: `const bank = async (amount) => {
  if (amount > 100000) throw new Error("limit");
  return "paid";
};

async function charge(amount) {
  try {
    return bank(amount);
  } catch {
    return "try again";
  }
}`,
    solution: `const bank = async (amount) => {
  if (amount > 100000) throw new Error("limit");
  return "paid";
};

async function charge(amount) {
  try {
    return await bank(amount);
  } catch {
    return "try again";
  }
}`,
    hint: "When exactly does the promise fail: inside the try block, or after it has been returned?",
    entry: "charge",
    tests: [
      { args: [500], expect: "paid", label: "a normal payment" },
      { args: [200000], expect: "try again", label: "over the limit" },
      { args: [100000], expect: "paid", label: "exactly at the limit" },
      { args: [100001], expect: "try again", label: "one rupee over", hidden: true },
    ],
    noCode: {
      line: 7,
      options: [
        "return await bank(amount);",
        "return Promise.resolve(bank(amount));",
        "return bank(amount).then((r) => r);",
      ],
      why: "Without await the function hands the promise out and leaves the try block. It fails later, when nobody is there to catch it.",
    },
  },
  {
    id: "cache-key", title: "Mysuru sees prices for Mumbai", service: "cart", difficulty: "staff", file: "cart/price-cache.js",
    story: "Delivery prices depend on the product and the PIN code, but the cache mixes them up. Every combination needs its own entry.",
    starter: `const cache = new Map();
const compute = (product, pin) => product + " to " + pin;

function price(product, pin) {
  const key = product;
  if (!cache.has(key)) cache.set(key, compute(product, pin));
  return cache.get(key);
}`,
    solution: `const cache = new Map();
const compute = (product, pin) => product + " to " + pin;

function price(product, pin) {
  const key = JSON.stringify([product, pin]);
  if (!cache.has(key)) cache.set(key, compute(product, pin));
  return cache.get(key);
}`,
    hint: "What does the result depend on? And can two different pairs give the same key?",
    entry: "price",
    tests: [
      { args: ["tv", "400001"], expect: "tv to 400001", label: "the first city" },
      { args: ["tv", "570001"], expect: "tv to 570001", label: "same product, other city" },
      { args: ["mug", "400001"], expect: "mug to 400001", label: "same city, other product" },
      { args: ["tv5", "60001"], expect: "tv5 to 60001", label: "an unlucky name", hidden: true },
      { args: ["tv", "560001"], expect: "tv to 560001", label: "and its twin", hidden: true },
    ],
    noCode: {
      line: 4,
      options: [
        "const key = JSON.stringify([product, pin]);",
        "const key = product + pin;",
        "const key = pin;",
      ],
      why: "The key must hold everything the answer depends on. Gluing the two together is not enough: \"tv5\" + \"60001\" equals \"tv\" + \"560001\".",
    },
  },
  {
    id: "tier-lookup", title: "Big spenders get the smallest reward", service: "coupons", difficulty: "staff", file: "coupons/tier.js",
    story: "A ₹12,000 order gets 2% cashback instead of 10%. The tiers are listed from low to high, and the highest one that was reached counts.",
    starter: `const TIERS = [{ min: 0, back: 0 }, { min: 500, back: 2 }, { min: 2000, back: 5 }, { min: 10000, back: 10 }];

function cashback(value) {
  const tier = TIERS.find((t) => value >= t.min && t.back > 0);
  return tier ? tier.back : 0;
}`,
    solution: `const TIERS = [{ min: 0, back: 0 }, { min: 500, back: 2 }, { min: 2000, back: 5 }, { min: 10000, back: 10 }];

function cashback(value) {
  const tier = TIERS.findLast((t) => value >= t.min);
  return tier ? tier.back : 0;
}`,
    hint: "A ₹12,000 order passes the check for several tiers. Which of them does find() return?",
    entry: "cashback",
    tests: [
      { args: [12000], expect: 10, label: "₹12,000" },
      { args: [2500], expect: 5, label: "₹2,500" },
      { args: [500], expect: 2, label: "exactly ₹500" },
      { args: [499], expect: 0, label: "just below" },
      { args: [10000], expect: 10, label: "exactly ₹10,000", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "const tier = TIERS.findLast((t) => value >= t.min);",
        "const tier = TIERS.find((t) => value <= t.min);",
        "const tier = TIERS.findLast((t) => value > t.min);",
      ],
      why: "find() stops at the first match, which is the lowest tier. findLast() starts from the top.",
    },
  },
  {
    id: "otp-limit", title: "Pressing \"resend\" locks you out for good", service: "OTP login", difficulty: "staff", file: "auth/limit.js",
    story: "We send at most 3 OTPs in 60 seconds. But refused presses are counted too, so an impatient person never gets one again. Return true for every press that sends an OTP.",
    starter: `function otpSent(presses) {
  let sent = [];
  return presses.map((now) => {
    sent = sent.filter((t) => now - t < 60);
    sent.push(now);
    return sent.length <= 3;
  });
}`,
    solution: `function otpSent(presses) {
  let sent = [];
  return presses.map((now) => {
    sent = sent.filter((t) => now - t < 60);
    if (sent.length < 3) sent.push(now); else return false;
    return sent.length <= 3;
  });
}`,
    hint: "Follow four presses at 0, 1, 2 and 3 seconds. What is in `sent` afterwards, and what should be?",
    entry: "otpSent",
    tests: [
      { args: [[0, 1, 2, 3]], expect: [true, true, true, false], label: "the fourth press" },
      { args: [[0, 1, 2, 30, 50, 61]], expect: [true, true, true, false, false, true], label: "an impatient person" },
      { args: [[0, 100, 200]], expect: [true, true, true], label: "plenty of time" },
      { args: [[0, 1, 2, 59, 60, 61, 62]], expect: [true, true, true, false, true, true, true], label: "around the minute", hidden: true },
    ],
    noCode: {
      line: 4,
      options: [
        "if (sent.length < 3) sent.push(now); else return false;",
        "if (sent.length <= 3) sent.push(now);",
        "if (sent.length < 3) sent.push(now);",
      ],
      why: "Only an OTP that was really sent may count. A refused press has to end before it is written down.",
    },
  },
  {
    id: "shallow-address", title: "A gift changes the home address", service: "orders", difficulty: "staff", file: "orders/gift.js",
    story: "Sending one order to a friend also changes the address on the original order. The copy gets the new PIN code, the original keeps its own.",
    starter: `function sendAsGift(order, pin) {
  const copy = { ...order };
  copy.address.pin = pin;
  return { original: order.address.pin, gift: copy.address.pin };
}`,
    solution: `function sendAsGift(order, pin) {
  const copy = structuredClone(order);
  copy.address.pin = pin;
  return { original: order.address.pin, gift: copy.address.pin };
}`,
    hint: "How many address objects exist after the first line?",
    entry: "sendAsGift",
    tests: [
      { args: [{ id: 1, address: { pin: "560001" } }, "400001"], expect: { original: "560001", gift: "400001" }, label: "to Mumbai" },
      { args: [{ id: 2, address: { pin: "110001" } }, "110001"], expect: { original: "110001", gift: "110001" }, label: "to the same PIN" },
      { args: [{ id: 3, address: { pin: "700001", name: "Oindrila" } }, "600001"], expect: { original: "700001", gift: "600001" }, label: "to Chennai", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const copy = structuredClone(order);",
        "const copy = Object.assign({}, order);",
        "const copy = Object.freeze({ ...order });",
      ],
      why: "Spread copies only the first level. Both orders still pointed to the same address object.",
    },
  },
  {
    id: "all-or-nothing", title: "One slow banner takes the home page down", service: "ranking", difficulty: "staff", file: "home/load.js",
    story: "If the offers service fails, the whole home page stays empty. Show the parts that did load, in order, and leave out the ones that failed.",
    starter: `const load = async (part) => {
  if (part.startsWith("broken")) throw new Error(part);
  return part;
};

async function homePage(parts) {
  const done = await Promise.all(parts.map(load));
  return done.filter((d) => d.status === "fulfilled").map((d) => d.value);
}`,
    solution: `const load = async (part) => {
  if (part.startsWith("broken")) throw new Error(part);
  return part;
};

async function homePage(parts) {
  const done = await Promise.allSettled(parts.map(load));
  return done.filter((d) => d.status === "fulfilled").map((d) => d.value);
}`,
    hint: "Look at the last line: which helper gives results that have a `status`?",
    entry: "homePage",
    tests: [
      { args: [["banner", "offers"]], expect: ["banner", "offers"], label: "everything loads" },
      { args: [["banner", "broken offers", "recent"]], expect: ["banner", "recent"], label: "one part fails" },
      { args: [["broken a", "broken b"]], expect: [], label: "everything fails" },
      { args: [[]], expect: [], label: "an empty page", hidden: true },
    ],
    noCode: {
      line: 6,
      options: [
        "const done = await Promise.allSettled(parts.map(load));",
        "const done = [await Promise.race(parts.map(load))];",
        "const done = [await Promise.any(parts.map(load))];",
      ],
      why: "Promise.all gives up at the first failure. allSettled waits for all and says how each one ended.",
    },
  },
  {
    id: "merge-windows", title: "The delivery calendar has holes", service: "delivery slots", difficulty: "staff", file: "delivery/merge.js",
    story: "Overlapping delivery windows are merged into one, but a long window shrinks when a short one lies inside it. Merge them without losing time.",
    starter: `function merge(windows) {
  const out = [];
  for (const [from, to] of [...windows].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = to;
    else out.push([from, to]);
  }
  return out;
}`,
    solution: `function merge(windows) {
  const out = [];
  for (const [from, to] of [...windows].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}`,
    hint: "Try 9 to 18 followed by 10 to 11. When does the merged window end?",
    entry: "merge",
    tests: [
      { args: [[[9, 12], [11, 14]]], expect: [[9, 14]], label: "two that overlap" },
      { args: [[[9, 18], [10, 11]]], expect: [[9, 18]], label: "a short one inside a long one" },
      { args: [[[14, 16], [9, 11]]], expect: [[9, 11], [14, 16]], label: "apart and out of order" },
      { args: [[[9, 11], [11, 13]]], expect: [[9, 13]], label: "back to back" },
      { args: [[[8, 20], [9, 10], [19, 22], [23, 24]]], expect: [[8, 22], [23, 24]], label: "a busy day", hidden: true },
    ],
    noCode: {
      line: 4,
      options: [
        "if (last && from <= last[1]) last[1] = Math.max(last[1], to);",
        "if (last && from <= last[1]) last[1] = Math.min(last[1], to);",
        "if (last && from < last[1]) last[1] = Math.max(last[0], to);",
      ],
      why: "The next window can end before the current one does. The later of the two ends has to win.",
    },
  },
  {
    id: "invoice-bigint", title: "Two invoices got the same number", service: "GST", difficulty: "staff", file: "billing/number.js",
    story: "Invoice numbers have 17 digits now, and the next number sometimes comes out the same as the last. Return the number after the given one, as text.",
    starter: `function nextInvoice(id) {
  const next = Number(id) + 1;
  return String(next);
}`,
    solution: `function nextInvoice(id) {
  const next = BigInt(id) + 1n;
  return String(next);
}`,
    hint: "Try 9007199254740992 + 1 in a console.",
    entry: "nextInvoice",
    tests: [
      { args: ["41"], expect: "42", label: "a small number" },
      { args: ["9007199254740992"], expect: "9007199254740993", label: "just past the limit" },
      { args: ["20260000000000017"], expect: "20260000000000018", label: "a real invoice" },
      { args: ["99999999999999999"], expect: "100000000000000000", label: "one more digit", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const next = BigInt(id) + 1n;",
        "const next = parseInt(id, 10) + 1;",
        "const next = BigInt(Number(id)) + 1n;",
      ],
      why: "Above 9,007,199,254,740,991 a normal number can no longer hold every whole value. BigInt can.",
    },
  },
];
