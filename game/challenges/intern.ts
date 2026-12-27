import type { Challenge } from "../contract";

/** One clear mistake in one place. Made for people in their first year of JavaScript. */
export const INTERN: Challenge[] = [
  {
    id: "cart-last-item", title: "Cart total skips the last item", service: "cart", difficulty: "intern", file: "cart/total.js",
    story: "Customers get their last item for free, and finance has noticed. The function should add up price times quantity for every item in the cart.",
    starter: `function cartTotal(items) {
  let total = 0;
  for (let i = 0; i < items.length - 1; i++) {
    total += items[i].price * items[i].qty;
  }
  return total;
}`,
    solution: `function cartTotal(items) {
  let total = 0;
  for (let i = 0; i < items.length; i++) {
    total += items[i].price * items[i].qty;
  }
  return total;
}`,
    hint: "Follow the loop by hand with a cart of exactly one item. How often does it run?",
    entry: "cartTotal",
    tests: [
      { args: [[{ price: 499, qty: 1 }, { price: 120, qty: 2 }]], expect: 739, label: "two items" },
      { args: [[{ price: 250, qty: 4 }]], expect: 1000, label: "a single item" },
      { args: [[]], expect: 0, label: "an empty cart" },
      { args: [[{ price: 10, qty: 1 }, { price: 20, qty: 2 }, { price: 30, qty: 3 }]], expect: 140, label: "three items", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "for (let i = 0; i < items.length; i++) {",
        "for (let i = 1; i < items.length; i++) {",
        "for (let i = 0; i <= items.length; i++) {",
      ],
      why: "The loop stopped one step early, so the last item was never added.",
    },
  },
  {
    id: "free-delivery-edge", title: "₹499 orders still pay for delivery", service: "checkout", difficulty: "intern", file: "checkout/delivery.js",
    story: "The banner says delivery is free from ₹499, but an order of exactly ₹499 is charged ₹40. Orders of ₹499 or more must return 0, all others 40.",
    starter: `const FREE_FROM = 499;

function deliveryFee(orderValue) {
  if (orderValue > FREE_FROM) {
    return 0;
  }
  return 40;
}`,
    solution: `const FREE_FROM = 499;

function deliveryFee(orderValue) {
  if (orderValue >= FREE_FROM) {
    return 0;
  }
  return 40;
}`,
    hint: "What does the comparison say when both numbers are the same?",
    entry: "deliveryFee",
    tests: [
      { args: [499], expect: 0, label: "exactly ₹499" },
      { args: [500], expect: 0, label: "₹500" },
      { args: [498], expect: 40, label: "₹498" },
      { args: [0], expect: 40, label: "an empty order", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "if (orderValue >= FREE_FROM) {",
        "if (orderValue === FREE_FROM) {",
        "if (orderValue < FREE_FROM) {",
      ],
      why: "\"From ₹499\" includes ₹499 itself, so the check needs >= and not >.",
    },
  },
  {
    id: "otp-leading-zero", title: "OTPs that start with 0 never work", service: "OTP login", difficulty: "intern", file: "auth/otp.js",
    story: "The SMS says 427 when the code is 000427, so the login form rejects it. An OTP must always be shown with six digits.",
    starter: `function formatOtp(code) {
  const text = String(code);
  return text;
}`,
    solution: `function formatOtp(code) {
  const text = String(code);
  return text.padStart(6, "0");
}`,
    hint: "Strings have a method that fills them up at the front until they are long enough.",
    entry: "formatOtp",
    tests: [
      { args: [427], expect: "000427", label: "a small number" },
      { args: [918273], expect: "918273", label: "six digits already" },
      { args: [0], expect: "000000", label: "all zeros" },
      { args: [50210], expect: "050210", label: "five digits", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "return text.padStart(6, \"0\");",
        "return text.padEnd(6, \"0\");",
        "return text.slice(0, 6);",
      ],
      why: "A number has no leading zeros. They have to be put back in front when it becomes text.",
    },
  },
  {
    id: "coupon-case", title: "Coupon works only in capital letters", service: "coupons", difficulty: "intern", file: "coupons/check.js",
    story: "People type \"diwali200\" or paste it with a space at the end, and the coupon is refused. Ignore capitals and outer spaces when checking a code.",
    starter: `const ACTIVE = ["DIWALI200", "FIRST50", "CHAI10"];

function isActive(code) {
  const clean = code;
  return ACTIVE.includes(clean);
}`,
    solution: `const ACTIVE = ["DIWALI200", "FIRST50", "CHAI10"];

function isActive(code) {
  const clean = code.trim().toUpperCase();
  return ACTIVE.includes(clean);
}`,
    hint: "Compare like with like: what do all the codes in the list have in common?",
    entry: "isActive",
    tests: [
      { args: ["DIWALI200"], expect: true, label: "as printed" },
      { args: ["diwali200"], expect: true, label: "small letters" },
      { args: [" first50 "], expect: true, label: "spaces around it" },
      { args: ["DIWALI500"], expect: false, label: "a code that does not exist" },
      { args: ["Chai10 "], expect: true, label: "mixed letters and a space", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "const clean = code.trim().toUpperCase();",
        "const clean = code.trim().toLowerCase();",
        "const clean = code.toUpperCase();",
      ],
      why: "The list is in capitals and has no spaces, so the typed code must be brought into the same shape first.",
    },
  },
  {
    id: "missing-qty", title: "Total shows ₹NaN", service: "cart", difficulty: "intern", file: "cart/line.js",
    story: "Old carts were saved without a quantity, and their total is NaN. A missing quantity means one piece, but a quantity of 0 must stay 0.",
    starter: `function lineTotal(item) {
  const qty = item.qty;
  return item.price * qty;
}`,
    solution: `function lineTotal(item) {
  const qty = item.qty ?? 1;
  return item.price * qty;
}`,
    hint: "You need a default that is used for undefined but not for 0.",
    entry: "lineTotal",
    tests: [
      { args: [{ price: 300, qty: 2 }], expect: 600, label: "a normal line" },
      { args: [{ price: 300 }], expect: 300, label: "no quantity saved" },
      { args: [{ price: 300, qty: 0 }], expect: 0, label: "quantity 0" },
      { args: [{ price: 0, qty: 3 }], expect: 0, label: "a free sample", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const qty = item.qty ?? 1;",
        "const qty = item.qty || 1;",
        "const qty = item.qty ?? 0;",
      ],
      why: "?? fills in only when the value is missing. With || a real 0 would also turn into 1.",
    },
  },
  {
    id: "gst-flat", title: "GST adds ₹18 to everything", service: "GST", difficulty: "intern", file: "billing/gst.js",
    story: "A ₹1,000 mixer is billed at ₹1,018 instead of ₹1,180. The rate is a percentage of the price, to be added on top.",
    starter: `function withGst(price, rate) {
  const tax = rate;
  return price + tax;
}`,
    solution: `function withGst(price, rate) {
  const tax = (price * rate) / 100;
  return price + tax;
}`,
    hint: "Work out 18% of 1000 on paper. Which numbers did you use?",
    entry: "withGst",
    tests: [
      { args: [1000, 18], expect: 1180, label: "a mixer at 18%" },
      { args: [200, 5], expect: 210, label: "groceries at 5%" },
      { args: [999, 0], expect: 999, label: "a book at 0%" },
      { args: [50, 28], expect: 64, label: "a cold drink at 28%", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const tax = (price * rate) / 100;",
        "const tax = price * rate;",
        "const tax = rate / 100;",
      ],
      why: "18 means 18 per cent of the price, not 18 rupees.",
    },
  },
  {
    id: "discount-cap", title: "\"Up to ₹100 off\" gives far more", service: "coupons", difficulty: "intern", file: "coupons/cap.js",
    story: "The offer is 20% off, up to ₹100, but a phone just went out with ₹4,000 off. The discount must never be more than the cap.",
    starter: `function discount(price, percent, cap) {
  const amount = (price * percent) / 100;
  return Math.max(amount, cap);
}`,
    solution: `function discount(price, percent, cap) {
  const amount = (price * percent) / 100;
  return Math.min(amount, cap);
}`,
    hint: "Try a price of 200 and a price of 20000. Which of the two numbers should win each time?",
    entry: "discount",
    tests: [
      { args: [20000, 20, 100], expect: 100, label: "an expensive phone" },
      { args: [200, 20, 100], expect: 40, label: "below the cap" },
      { args: [500, 20, 100], expect: 100, label: "exactly at the cap" },
      { args: [0, 20, 100], expect: 0, label: "nothing to discount", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "return Math.min(amount, cap);",
        "return amount - cap;",
        "return Math.max(amount - cap, 0);",
      ],
      why: "A cap is an upper limit, so the smaller of the two numbers wins.",
    },
  },
  {
    id: "all-cancelled", title: "Every order says \"Cancelled\"", service: "orders", difficulty: "intern", file: "orders/label.js",
    story: "Since the last deploy the order page shows \"Cancelled\" for everybody. Only cancelled orders should say so, others show \"On the way\".",
    starter: `function label(order) {
  if (order.status = "cancelled") {
    return "Cancelled";
  }
  return "On the way";
}`,
    solution: `function label(order) {
  if (order.status === "cancelled") {
    return "Cancelled";
  }
  return "On the way";
}`,
    hint: "Look very closely at the condition. Is it asking a question or giving an order?",
    entry: "label",
    tests: [
      { args: [{ status: "shipped" }], expect: "On the way", label: "a shipped order" },
      { args: [{ status: "cancelled" }], expect: "Cancelled", label: "a cancelled order" },
      { args: [{ status: "packed" }], expect: "On the way", label: "a packed order", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "if (order.status === \"cancelled\") {",
        "if (order.status !== \"cancelled\") {",
        "if ((order.status = \"shipped\")) {",
      ],
      why: "One = sets the value. Comparing needs ===.",
    },
  },
  {
    id: "stock-some", title: "Checkout sells what we do not have", service: "inventory", difficulty: "intern", file: "inventory/ready.js",
    story: "An order goes through when only one of its items is in stock. It may be packed only if every item has stock.",
    starter: `function canPack(items) {
  return items.some((item) => item.stock > 0);
}`,
    solution: `function canPack(items) {
  return items.every((item) => item.stock > 0);
}`,
    hint: "Read the line out loud. \"Some item has stock\" is not what the packer needs to know.",
    entry: "canPack",
    tests: [
      { args: [[{ stock: 3 }, { stock: 0 }]], expect: false, label: "one item is sold out" },
      { args: [[{ stock: 3 }, { stock: 1 }]], expect: true, label: "everything is there" },
      { args: [[{ stock: 0 }]], expect: false, label: "a single sold-out item" },
      { args: [[{ stock: 5 }, { stock: 2 }, { stock: 0 }]], expect: false, label: "the last one is missing", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "return items.every((item) => item.stock > 0);",
        "return items.every((item) => item.stock >= 0);",
        "return !items.some((item) => item.stock > 0);",
      ],
      why: "some() is satisfied with a single match. every() needs all of them.",
    },
  },
  {
    id: "card-digits", title: "The page shows too much of the card", service: "payments", difficulty: "intern", file: "payments/mask.js",
    story: "The receipt should show only the last four digits of a card. Right now it hides the first four and prints all the rest.",
    starter: `function maskCard(number) {
  const visible = number.slice(4);
  return "XXXX " + visible;
}`,
    solution: `function maskCard(number) {
  const visible = number.slice(-4);
  return "XXXX " + visible;
}`,
    hint: "slice() can also count from the end.",
    entry: "maskCard",
    tests: [
      { args: ["4111111111111234"], expect: "XXXX 1234", label: "a 16-digit card" },
      { args: ["378282246310005"], expect: "XXXX 0005", label: "a 15-digit card" },
      { args: ["6070123456789012345"], expect: "XXXX 2345", label: "a 19-digit card", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "const visible = number.slice(-4);",
        "const visible = number.slice(0, 4);",
        "const visible = number.slice(4, 8);",
      ],
      why: "A negative start counts from the end, so slice(-4) is the last four characters.",
    },
  },
  {
    id: "slot-day", title: "Monday slots show as Tuesday", service: "delivery slots", difficulty: "intern", file: "delivery/day.js",
    story: "Couriers arrive a day late. The warehouse counts days from 1 (Monday) to 7 (Sunday), and the name shown must match.",
    starter: `const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dayName(day) {
  return DAYS[day];
}`,
    solution: `const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dayName(day) {
  return DAYS[day - 1];
}`,
    hint: "What is DAYS[1]? And DAYS[7]?",
    entry: "dayName",
    tests: [
      { args: [1], expect: "Mon", label: "day 1" },
      { args: [7], expect: "Sun", label: "day 7" },
      { args: [3], expect: "Wed", label: "day 3" },
      { args: [6], expect: "Sat", label: "day 6", hidden: true },
    ],
    noCode: {
      line: 3,
      options: [
        "return DAYS[day - 1];",
        "return DAYS[day + 1];",
        "return DAYS[day % 7];",
      ],
      why: "Arrays start at 0 but the warehouse starts at 1, so the number is one too high.",
    },
  },
  {
    id: "rating-nan", title: "New products are rated NaN", service: "ranking", difficulty: "intern", file: "ranking/average.js",
    story: "A product without reviews shows \"NaN stars\". Return the average rating, or 0 when nobody has rated it yet.",
    starter: `function averageRating(ratings) {
  const sum = ratings.reduce((a, b) => a + b, 0);
  return sum / ratings.length;
}`,
    solution: `function averageRating(ratings) {
  const sum = ratings.reduce((a, b) => a + b, 0);
  return ratings.length ? sum / ratings.length : 0;
}`,
    hint: "What is 0 divided by 0 in JavaScript?",
    entry: "averageRating",
    tests: [
      { args: [[5, 4, 3]], expect: 4, label: "three reviews" },
      { args: [[]], expect: 0, label: "no reviews yet" },
      { args: [[2]], expect: 2, label: "one review" },
      { args: [[5, 5, 4, 4]], expect: 4.5, label: "half a star", hidden: true },
    ],
    noCode: {
      line: 2,
      options: [
        "return ratings.length ? sum / ratings.length : 0;",
        "return sum / (ratings.length + 1);",
        "return ratings.length ? 0 : sum / ratings.length;",
      ],
      why: "With no reviews this divides 0 by 0, which is NaN. The empty list needs its own answer.",
    },
  },
  {
    id: "upi-id-check", title: "Any text passes as a UPI ID", service: "UPI", difficulty: "intern", file: "payments/upi-id.js",
    story: "People enter their name instead of their UPI ID and the payment fails later. A valid ID has an @ with something in front of it.",
    starter: `function looksLikeUpi(id) {
  if (id.indexOf("@")) {
    return true;
  }
  return false;
}`,
    solution: `function looksLikeUpi(id) {
  if (id.indexOf("@") > 0) {
    return true;
  }
  return false;
}`,
    hint: "What does indexOf return when there is no @ at all? Is that number true or false in an if?",
    entry: "looksLikeUpi",
    tests: [
      { args: ["meera@okaxis"], expect: true, label: "a real UPI ID" },
      { args: ["meera"], expect: false, label: "just a name" },
      { args: ["@okaxis"], expect: false, label: "nothing before the @" },
      { args: [""], expect: false, label: "an empty field", hidden: true },
    ],
    noCode: {
      line: 1,
      options: [
        "if (id.indexOf(\"@\") > 0) {",
        "if (id.indexOf(\"@\") >= 0) {",
        "if (id.indexOf(\"@\") === -1) {",
      ],
      why: "indexOf returns -1 when nothing is found, and -1 counts as true.",
    },
  },
];
