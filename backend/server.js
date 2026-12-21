require("dotenv").config();

const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");
const { sendToCore } = require("./coreClient");

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json());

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
app.post("/api/rooms/:roomId/messages", async (req, res) => {
    const roomId = Number(req.params.roomId);
    const { nick, message } = req.body || {};

    if (!Number.isInteger(roomId) || roomId <= 0) {
        return res.status(400).json({ ok: false, error: "Invalid room ID" });
    }

    if (
        typeof nick !== "string" ||
        !/^[a-zA-Z0-9_]{1,20}$/.test(nick) ||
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
