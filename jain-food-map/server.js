const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 4173);
const SESSION_COOKIE = "jain_food_sid";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";
const MAX_BODY_SIZE = 1024 * 1024;
const ALLOWED_TAGS = new Set([
  "Pure Veg",
  "Vegan Options",
  "Custom Jain Prep",
  "Family Friendly",
  "Clearly Marked Menu"
]);
const STATIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/styles.css", "styles.css"],
  ["/app.js", "app.js"]
]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8"
};

const sessions = new Map();

ensureDataFile();

const server = http.createServer(async (request, response) => {
  try {
    cleanupSessions();
    const url = new URL(request.url || "/", "http://" + (request.headers.host || "localhost"));

    if (url.pathname.startsWith("/api/")) {
      await handleApiRequest(request, response, url);
      return;
    }

    if (request.method === "GET" || request.method === "HEAD") {
      serveStaticFile(response, url.pathname, request.method === "HEAD");
      return;
    }

    sendJson(response, 405, {
      error: "Method not allowed."
    });
  } catch (error) {
    console.error(error);
    sendJson(response, 500, {
      error: "Internal server error."
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log("Jain Food Map server running on http://" + HOST + ":" + PORT);
});

async function handleApiRequest(request, response, url) {
  try {
    if (request.method === "GET" && url.pathname === "/api/health") {
      sendJson(response, 200, {
        ok: true
      });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/bootstrap") {
      const db = readDb();
      const user = getCurrentUser(request, db);
      sendJson(response, 200, buildBootstrapPayload(db, user));
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/auth/register") {
      const body = await readRequestBody(request);
      const db = readDb();
      const displayName = cleanString(body.displayName, 2, 60, "Display name");
      const email = cleanEmail(body.email);
      const password = cleanPassword(body.password);

      if (db.users.some((user) => user.email === email)) {
        sendJson(response, 409, {
          error: "An account with that email already exists."
        });
        return;
      }

      const user = {
        id: createId("user"),
        displayName,
        email,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };

      db.users.push(user);
      writeDb(db);
      createSession(response, user.id);

      sendJson(response, 201, {
        user: sanitizeUser(user)
      });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/auth/login") {
      const body = await readRequestBody(request);
      const db = readDb();
      const email = cleanEmail(body.email);
      const password = String(body.password || "");
      const user = db.users.find((entry) => entry.email === email);

      if (!user || !verifyPassword(password, user.passwordHash)) {
        sendJson(response, 401, {
          error: "Invalid email or password."
        });
        return;
      }

      createSession(response, user.id);
      sendJson(response, 200, {
        user: sanitizeUser(user)
      });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/auth/logout") {
      clearSession(request, response);
      sendJson(response, 200, {
        ok: true
      });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/restaurants") {
      const db = readDb();
      const user = requireUser(request, response, db);
      if (!user) {
        return;
      }

      const body = await readRequestBody(request);
      const restaurant = sanitizeRestaurant(body, user);
      const activityItem = createActivityItem({
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        user,
        action: "added",
        note: restaurant.notes || "Added a new Jain-friendly place."
      });

      db.restaurants.unshift(restaurant);
      db.activity.unshift(activityItem);
      writeDb(db);

      sendJson(response, 201, {
        restaurant: enrichRestaurant(restaurant, db.activity)
      });
      return;
    }

    const verifyMatch = url.pathname.match(/^\/api\/restaurants\/([^/]+)\/verify$/);
    if (request.method === "POST" && verifyMatch) {
      const db = readDb();
      const user = requireUser(request, response, db);
      if (!user) {
        return;
      }

      const restaurantId = decodeURIComponent(verifyMatch[1]);
      const restaurant = db.restaurants.find((entry) => entry.id === restaurantId);
      if (!restaurant) {
        sendJson(response, 404, {
          error: "Restaurant not found."
        });
        return;
      }

      const body = await readRequestBody(request);
      const action = body.action === "needs_review" ? "needs_review" : "verified";
      const note = cleanOptionalString(body.note, 0, 320);

      if (action === "needs_review" && !note) {
        sendJson(response, 400, {
          error: "Please explain what changed so others know what needs review."
        });
        return;
      }

      restaurant.status = action === "verified" ? "verified" : "needs_review";
      restaurant.updatedAt = new Date().toISOString();
      db.activity.unshift(
        createActivityItem({
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          user,
          action,
          note:
            note ||
            (action === "verified"
              ? "Confirmed the menu or Jain ordering instructions are still accurate."
              : "Flagged this listing for review.")
        })
      );

      writeDb(db);

      sendJson(response, 200, {
        ok: true
      });
      return;
    }

    sendJson(response, 404, {
      error: "Route not found."
    });
  } catch (error) {
    if (error && error.statusCode) {
      sendJson(response, error.statusCode, {
        error: error.message
      });
      return;
    }

    throw error;
  }
}

function buildBootstrapPayload(db, currentUser) {
  const sortedActivity = [...db.activity].sort(sortByNewest);
  const enrichedRestaurants = db.restaurants
    .map((restaurant) => enrichRestaurant(restaurant, sortedActivity))
    .sort((left, right) => {
      const statusPriority = {
        needs_review: 0,
        new: 1,
        verified: 2
      };
      const statusDelta = statusPriority[left.status] - statusPriority[right.status];
      if (statusDelta !== 0) {
        return statusDelta;
      }

      return new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
    });

  return {
    user: currentUser ? sanitizeUser(currentUser) : null,
    restaurants: enrichedRestaurants,
    activity: sortedActivity.slice(0, 30),
    stats: {
      spots: db.restaurants.length,
      contributors: countContributors(db),
      verified: enrichedRestaurants.filter((restaurant) => restaurant.status === "verified").length,
      needsReview: enrichedRestaurants.filter((restaurant) => restaurant.status === "needs_review").length
    }
  };
}

function enrichRestaurant(restaurant, activity) {
  const restaurantActivity = activity
    .filter((item) => item.restaurantId === restaurant.id)
    .sort(sortByNewest);
  const verifyCount = restaurantActivity.filter((item) => item.action === "verified").length;
  const needsReviewCount = restaurantActivity.filter((item) => item.action === "needs_review").length;
  const lastVerified = restaurantActivity.find((item) => item.action === "verified") || null;

  return {
    id: restaurant.id,
    name: restaurant.name,
    address: restaurant.address,
    notes: restaurant.notes,
    latitude: restaurant.latitude,
    longitude: restaurant.longitude,
    tags: restaurant.tags,
    dishOptions: restaurant.dishOptions,
    createdAt: restaurant.createdAt,
    createdByName: restaurant.createdByName,
    updatedAt: restaurant.updatedAt,
    status: restaurant.status,
    verifyCount,
    needsReviewCount,
    lastVerifiedAt: lastVerified ? lastVerified.createdAt : null,
    lastVerifiedByName: lastVerified ? lastVerified.userName : null
  };
}

function sanitizeRestaurant(body, user) {
  const name = cleanString(body.name, 2, 90, "Restaurant name");
  const address = cleanString(body.address, 2, 160, "Address");
  const notes = cleanOptionalString(body.notes, 0, 400);
  const latitude = cleanLatitude(body.latitude);
  const longitude = cleanLongitude(body.longitude);
  const tags = cleanTags(body.tags);
  const dishOptions = cleanDishOptions(body.dishOptions);
  const now = new Date().toISOString();

  return {
    id: createId("spot"),
    name,
    address,
    notes,
    latitude,
    longitude,
    tags,
    dishOptions,
    createdAt: now,
    updatedAt: now,
    createdByUserId: user.id,
    createdByName: user.displayName,
    status: "new"
  };
}

function cleanDishOptions(value) {
  if (!Array.isArray(value) || !value.length) {
    throw createRequestError("Please add at least one Jain dish option.");
  }

  const cleaned = value
    .map((entry) => {
      return {
        name: cleanString(entry && entry.name, 2, 90, "Dish name"),
        note: cleanOptionalString(entry && entry.note, 0, 180)
      };
    })
    .filter((entry, index, list) => {
      return (
        list.findIndex((candidate) => candidate.name.toLowerCase() === entry.name.toLowerCase()) === index
      );
    });

  if (!cleaned.length) {
    throw createRequestError("Please add at least one Jain dish option.");
  }

  return cleaned.slice(0, 10);
}

function cleanTags(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((tag) => String(tag || "").trim())
    .filter((tag, index, list) => tag && ALLOWED_TAGS.has(tag) && list.indexOf(tag) === index)
    .slice(0, 8);
}

function cleanLatitude(value) {
  const latitude = Number(value);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw createRequestError("Latitude must be a valid number between -90 and 90.");
  }
  return Number(latitude.toFixed(6));
}

function cleanLongitude(value) {
  const longitude = Number(value);
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw createRequestError("Longitude must be a valid number between -180 and 180.");
  }
  return Number(longitude.toFixed(6));
}

function cleanEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (!email || !email.includes("@") || email.length > 120) {
    throw createRequestError("Please enter a valid email address.");
  }
  return email;
}

function cleanPassword(value) {
  const password = String(value || "");
  if (password.length < 6 || password.length > 120) {
    throw createRequestError("Password must be between 6 and 120 characters.");
  }
  return password;
}

function cleanString(value, min, max, fieldName) {
  const cleaned = String(value || "").trim();
  if (cleaned.length < min || cleaned.length > max) {
    throw createRequestError(fieldName + " must be between " + min + " and " + max + " characters.");
  }
  return cleaned;
}

function cleanOptionalString(value, min, max) {
  const cleaned = String(value || "").trim();
  if (!cleaned) {
    return "";
  }

  if (cleaned.length < min || cleaned.length > max) {
    throw createRequestError("Text must be between " + min + " and " + max + " characters.");
  }

  return cleaned;
}

function countContributors(db) {
  const contributors = new Set();

  db.restaurants.forEach((restaurant) => {
    contributors.add(restaurant.createdByUserId || restaurant.createdByName);
  });

  db.activity.forEach((item) => {
    contributors.add(item.userId || item.userName);
  });

  return contributors.size;
}

function createActivityItem(input) {
  return {
    id: createId("activity"),
    restaurantId: input.restaurantId,
    restaurantName: input.restaurantName,
    userId: input.user.id,
    userName: input.user.displayName,
    action: input.action,
    note: input.note,
    createdAt: new Date().toISOString()
  };
}

function readDb() {
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  const tempFile = DB_FILE + ".tmp";
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2));
  fs.renameSync(tempFile, DB_FILE);
}

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, {
    recursive: true
  });

  if (!fs.existsSync(DB_FILE)) {
    writeDb(createSeedDatabase());
  }
}

function createSeedDatabase() {
  const seedUser = {
    id: "seed-community",
    displayName: "Community Seed",
    email: "seed@example.com",
    passwordHash: hashPassword("seed-pass-123"),
    createdAt: "2026-05-01T12:00:00.000Z"
  };

  const restaurants = [
    {
      id: "seed-1",
      name: "Saffron Courtyard",
      address: "Journal Square, Jersey City",
      notes: "Kitchen understands Jain prep. Ask them to avoid potato in the gravies.",
      latitude: 40.7312,
      longitude: -74.0648,
      tags: ["Pure Veg", "Custom Jain Prep", "Family Friendly"],
      dishOptions: [
        {
          name: "Jain pani puri",
          note: "Confirm the filling is made without potato."
        },
        {
          name: "Paneer tikka",
          note: "Ask for no onion or garlic in the marinade."
        }
      ],
      createdAt: "2026-05-01T12:00:00.000Z",
      updatedAt: "2026-05-03T12:30:00.000Z",
      createdByUserId: seedUser.id,
      createdByName: seedUser.displayName,
      status: "verified"
    },
    {
      id: "seed-2",
      name: "Lotus Tiffin House",
      address: "Edison, New Jersey",
      notes: "Great for breakfast. Confirm the sambar recipe because it changes seasonally.",
      latitude: 40.5187,
      longitude: -74.4121,
      tags: ["Pure Veg", "Vegan Options", "Clearly Marked Menu"],
      dishOptions: [
        {
          name: "Jain masala dosa",
          note: "Ask for a version without potato filling."
        },
        {
          name: "Idli and tomato chutney",
          note: "Confirm no onion or garlic in the chutney."
        }
      ],
      createdAt: "2026-05-02T09:00:00.000Z",
      updatedAt: "2026-05-04T10:15:00.000Z",
      createdByUserId: seedUser.id,
      createdByName: seedUser.displayName,
      status: "needs_review"
    },
    {
      id: "seed-3",
      name: "Turmeric Table",
      address: "Murray Hill, Manhattan",
      notes: "Best results when you clearly mention no onion, no garlic, and no root vegetables.",
      latitude: 40.7486,
      longitude: -73.9787,
      tags: ["Custom Jain Prep"],
      dishOptions: [
        {
          name: "Jain hakka noodles",
          note: "Works when the kitchen substitutes cabbage and peppers only."
        },
        {
          name: "Veg fried rice",
          note: "Ask them to skip carrots, onions, and garlic."
        }
      ],
      createdAt: "2026-05-03T16:00:00.000Z",
      updatedAt: "2026-05-03T16:00:00.000Z",
      createdByUserId: seedUser.id,
      createdByName: seedUser.displayName,
      status: "new"
    }
  ];

  const activity = [
    {
      id: "activity-seed-1",
      restaurantId: "seed-1",
      restaurantName: "Saffron Courtyard",
      userId: seedUser.id,
      userName: seedUser.displayName,
      action: "verified",
      note: "Confirmed the Jain pani puri and paneer tikka still work with a quick note to the staff.",
      createdAt: "2026-05-03T12:30:00.000Z"
    },
    {
      id: "activity-seed-2",
      restaurantId: "seed-2",
      restaurantName: "Lotus Tiffin House",
      userId: seedUser.id,
      userName: seedUser.displayName,
      action: "needs_review",
      note: "Someone should recheck the sambar because the recipe may now include onion.",
      createdAt: "2026-05-04T10:15:00.000Z"
    },
    {
      id: "activity-seed-3",
      restaurantId: "seed-3",
      restaurantName: "Turmeric Table",
      userId: seedUser.id,
      userName: seedUser.displayName,
      action: "added",
      note: "Added as a new place that can prepare Jain-style Indo-Chinese dishes on request.",
      createdAt: "2026-05-03T16:00:00.000Z"
    }
  ];

  return {
    version: 1,
    users: [seedUser],
    restaurants,
    activity
  };
}

async function readRequestBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_SIZE) {
      throw createRequestError("Request body is too large.");
    }
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (_error) {
    throw createRequestError("Request body must be valid JSON.");
  }
}

function serveStaticFile(response, pathname, isHeadRequest) {
  const fileName = STATIC_FILES.get(pathname);
  if (!fileName) {
    sendText(response, 404, "Not found.");
    return;
  }

  const filePath = path.join(ROOT_DIR, fileName);
  const extension = path.extname(filePath);
  const content = fs.readFileSync(filePath);
  response.writeHead(200, {
    "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  if (!isHeadRequest) {
    response.end(content);
    return;
  }
  response.end();
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8"
  });
  response.end(text);
}

function requireUser(request, response, db) {
  const user = getCurrentUser(request, db);
  if (!user) {
    sendJson(response, 401, {
      error: "Please log in to perform this action."
    });
    return null;
  }

  return user;
}

function getCurrentUser(request, db) {
  const cookies = parseCookies(request.headers.cookie || "");
  const sessionId = cookies[SESSION_COOKIE];
  if (!sessionId) {
    return null;
  }

  const session = sessions.get(sessionId);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(sessionId);
    return null;
  }

  return db.users.find((user) => user.id === session.userId) || null;
}

function createSession(response, userId) {
  const sessionId = crypto.randomUUID();
  sessions.set(sessionId, {
    userId,
    expiresAt: Date.now() + SESSION_TTL_MS
  });

  response.setHeader(
    "Set-Cookie",
    serializeCookie(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "Lax",
      secure: COOKIE_SECURE,
      path: "/",
      maxAge: SESSION_TTL_MS / 1000
    })
  );
}

function clearSession(request, response) {
  const cookies = parseCookies(request.headers.cookie || "");
  const sessionId = cookies[SESSION_COOKIE];
  if (sessionId) {
    sessions.delete(sessionId);
  }

  response.setHeader(
    "Set-Cookie",
    serializeCookie(SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "Lax",
      secure: COOKIE_SECURE,
      path: "/",
      maxAge: 0
    })
  );
}

function cleanupSessions() {
  const now = Date.now();
  sessions.forEach((session, sessionId) => {
    if (session.expiresAt < now) {
      sessions.delete(sessionId);
    }
  });
}

function parseCookies(cookieHeader) {
  return cookieHeader.split(";").reduce((cookies, pair) => {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex === -1) {
      return cookies;
    }

    const key = pair.slice(0, separatorIndex).trim();
    const value = pair.slice(separatorIndex + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(value);
    }
    return cookies;
  }, {});
}

function serializeCookie(name, value, options) {
  const parts = [name + "=" + encodeURIComponent(value)];

  if (options.maxAge !== undefined) {
    parts.push("Max-Age=" + String(options.maxAge));
  }
  if (options.path) {
    parts.push("Path=" + options.path);
  }
  if (options.httpOnly) {
    parts.push("HttpOnly");
  }
  if (options.secure) {
    parts.push("Secure");
  }
  if (options.sameSite) {
    parts.push("SameSite=" + options.sameSite);
  }

  return parts.join("; ");
}

function sanitizeUser(user) {
  return {
    id: user.id,
    displayName: user.displayName,
    email: user.email,
    createdAt: user.createdAt
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

function verifyPassword(password, storedValue) {
  const parts = String(storedValue || "").split(":");
  if (parts.length !== 2) {
    return false;
  }

  const salt = parts[0];
  const expectedHash = parts[1];
  const actualHash = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(expectedHash, "hex"), Buffer.from(actualHash, "hex"));
}

function createId(prefix) {
  return prefix + "-" + crypto.randomBytes(8).toString("hex");
}

function sortByNewest(left, right) {
  return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
}

function createRequestError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

process.on("uncaughtException", (error) => {
  console.error(error);
});

process.on("unhandledRejection", (error) => {
  console.error(error);
});
