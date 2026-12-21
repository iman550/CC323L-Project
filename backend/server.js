require("dotenv").config();

const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { sendToCore } = require("./coreClient");

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from backend/.env");
}

function createToken(user) {
    return jwt.sign(
        { id: user.id, username: user.username },
        JWT_SECRET,
        { expiresIn: "2h" }
    );
}

function authenticateToken(req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({
            ok: false,
            error: "Authentication token required"
        });
    }

    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({
            ok: false,
            error: "Invalid or expired token"
        });
    }
}

function verifyLegacyPassword(password, storedHash) {
    const match = storedHash.match(
        /^pbkdf2:sha256:(\\d+)\\$([^$]+)\\$([a-f0-9]+)$/i
    );

    if (!match) return false;

    const iterations = Number(match[1]);
    const salt = match[2];
    const expected = Buffer.from(match[3], "hex");

    if (!Number.isSafeInteger(iterations) ||
        iterations < 1 || iterations > 1000000 ||
        expected.length === 0) return false;

    const actual = crypto.pbkdf2Sync(
        password, salt, iterations, expected.length, "sha256"
    );

    return crypto.timingSafeEqual(actual, expected);
}

// Register a new user and automatically add them to the lobby
app.post("/api/register", (req, res) => {
    const { username, password } = req.body || {};

    if (
        typeof username !== "string" ||
        !/^[a-zA-Z0-9_]{3,20}$/.test(username) ||
        typeof password !== "string" ||
        password.length < 8 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        return res.status(400).json({
            ok: false,
            error: "Username must be 3-20 characters and password 8-72 bytes"
        });
    }

    try {
        const passwordHash = bcrypt.hashSync(password, 12);

        const registerUser = db.transaction(() => {
            const result = db.prepare(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)"
            ).run(username, passwordHash);

            const userId = Number(result.lastInsertRowid);
            const lobby = db.prepare(
                "SELECT id FROM rooms WHERE name = 'lobby'"
            ).get();

            if (lobby) {
                db.prepare(
                    "INSERT INTO room_members (room_id, user_id) VALUES (?, ?)"
                ).run(lobby.id, userId);
            }

            return { id: userId, username };
        });

        const user = registerUser();

        return res.status(201).json({
            ok: true,
            message: "User registered successfully",
            token: createToken(user),
            user
        });
    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                ok: false,
                error: "Username already exists"
            });
        }

        console.error("Registration error:", error.message);
        return res.status(500).json({
            ok: false,
            error: "Registration failed"
        });
    }
});

// Login using bcrypt or an existing legacy PBKDF2 hash
app.post("/api/login", (req, res) => {
    const { username, password } = req.body || {};

    if (typeof username !== "string" ||
        typeof password !== "string" ||
        !username || !password) {
        return res.status(400).json({
            ok: false,
            error: "Username and password are required"
        });
    }

    const user = db.prepare(
        "SELECT id, username, password_hash FROM users WHERE username = ?"
    ).get(username);

    if (!user) {
        return res.status(401).json({
            ok: false,
            error: "Invalid username or password"
        });
    }

    let valid = false;

    if (user.password_hash.startsWith("pbkdf2:sha256:")) {
        valid = verifyLegacyPassword(password, user.password_hash);

        if (valid) {
            const upgradedHash = bcrypt.hashSync(password, 12);
            db.prepare(
                "UPDATE users SET password_hash = ? WHERE id = ?"
            ).run(upgradedHash, user.id);
        }
    } else {
        valid = bcrypt.compareSync(password, user.password_hash);
    }

    if (!valid) {
        return res.status(401).json({
            ok: false,
            error: "Invalid username or password"
        });
    }

    return res.json({
        ok: true,
        message: "Login successful",
        token: createToken(user),
        user: { id: user.id, username: user.username }
    });
});

const dbPath = path.join(__dirname, "..", "chatcore.db");
const db = new Database(dbPath);

// Home route
app.get("/", (req, res) => {
    res.json({
        message: "Welcome to ChatCore API",
        status: "Server is running"
    });
});

// Get all rooms
app.get("/api/rooms", (req, res) => {
    const rooms = db.prepare(
        "SELECT id, name, created_at FROM rooms ORDER BY id"
    ).all();

    res.json(rooms);
});

// Get messages of a room
app.get("/api/rooms/:roomId/messages", (req, res) => {
    const roomId = Number(req.params.roomId);

    if (!Number.isInteger(roomId) || roomId <= 0) {
        return res.status(400).json({
            ok: false,
            error: "Invalid room ID"
        });
    }

    const room = db.prepare(
        "SELECT id FROM rooms WHERE id = ?"
    ).get(roomId);

    if (!room) {
        return res.status(404).json({
            ok: false,
            error: "Room not found"
        });
    }

    const messages = db.prepare(`
        SELECT m.id, m.room_id, m.sender_id,
               u.username, m.body, m.sent_at
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.room_id = ?
        ORDER BY m.id
    `).all(roomId);

    res.json(messages);
});

// Send message through API to C Core and save it in SQLite
app.post("/api/rooms/:roomId/messages", authenticateToken, async (req, res) => {
    const roomId = Number(req.params.roomId);
    const { message } = req.body || {};
    const nick = req.user.username;

    if (!Number.isInteger(roomId) || roomId <= 0) {
        return res.status(400).json({ ok: false, error: "Invalid room ID" });
    }

    if (
        typeof message !== "string" ||
        !message.trim() ||
        message.length > 500 ||
        /[\r\n]/.test(message)
    ) {
        return res.status(400).json({
            ok: false,
            error: "Valid nick and message are required"
        });
    }

    const room = db.prepare(
        "SELECT id, name FROM rooms WHERE id = ?"
    ).get(roomId);

    if (!room) {
        return res.status(404).json({ ok: false, error: "Room not found" });
    }

    const user = db.prepare(
        "SELECT id FROM users WHERE username = ?"
    ).get(nick);

    if (!user) {
        return res.status(401).json({ ok: false, error: "Unknown user" });
    }

    const member = db.prepare(
        "SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?"
    ).get(roomId, user.id);

    if (!member) {
        return res.status(403).json({
            ok: false,
            error: "User is not a member of this room"
        });
    }

    const cleanMessage = message.trim();
    const commands =
        `NICK ${nick}\n` +
        `JOIN ${room.name}\n` +
        `MSG ${cleanMessage}\n`;

    try {
        const responses = await sendToCore(commands);

        const result = db.prepare(
            "INSERT INTO messages (room_id, sender_id, body) VALUES (?, ?, ?)"
        ).run(roomId, user.id, cleanMessage);

        res.status(200).json({
            ok: true,
            data: {
                messageId: Number(result.lastInsertRowid),
                room: room.name,
                nick,
                message: cleanMessage,
                core: { accepted: true },
                responses
            }
        });
    } catch (error) {
        if (error.code === "CORE_TIMEOUT") {
            return res.status(504).json({
                ok: false, error: "Core response timeout"
            });
        }

        if (error.code === "CORE_UNAVAILABLE" ||
            error.code === "CORE_CLOSED") {
            return res.status(503).json({
                ok: false, error: "Core service unavailable"
            });
        }

        if (error.code === "CORE_REJECTED") {
            return res.status(422).json({
                ok: false, error: "Core rejected the request"
            });
        }

        console.error("Unexpected API error:", error.message);
        return res.status(500).json({
            ok: false, error: "Internal server error"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`ChatCore API running on port ${PORT}`);
});
