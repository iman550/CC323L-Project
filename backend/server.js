const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = 3000;

// Read JSON request data
app.use(express.json());

// Connect to existing ChatCore database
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
        return res.status(400).json({ error: "Invalid room ID" });
    }

    const room = db.prepare(
        "SELECT id FROM rooms WHERE id = ?"
    ).get(roomId);

    if (!room) {
        return res.status(404).json({ error: "Room not found" });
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

// Send a message to a room
app.post("/api/rooms/:roomId/messages", (req, res) => {
    const roomId = Number(req.params.roomId);
    const { senderId, body } = req.body;

    if (!Number.isInteger(roomId) || roomId <= 0) {
        return res.status(400).json({ error: "Invalid room ID" });
    }

    if (!Number.isInteger(senderId) || senderId <= 0 ||
        typeof body !== "string" || !body.trim()) {
        return res.status(400).json({
            error: "Valid senderId and message body are required"
        });
    }

    const room = db.prepare(
        "SELECT id FROM rooms WHERE id = ?"
    ).get(roomId);

    if (!room) {
        return res.status(404).json({ error: "Room not found" });
    }

    const user = db.prepare(
        "SELECT id FROM users WHERE id = ?"
    ).get(senderId);

    if (!user) {
        return res.status(404).json({ error: "User not found" });
    }

    const result = db.prepare(
        "INSERT INTO messages (room_id, sender_id, body) VALUES (?, ?, ?)"
    ).run(roomId, senderId, body.trim());

    const message = db.prepare(`
        SELECT m.id, m.room_id, m.sender_id,
               u.username, m.body, m.sent_at
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.id = ?
    `).get(result.lastInsertRowid);

    res.status(201).json(message);
});
app.listen(PORT, "0.0.0.0", () => {
    console.log(`ChatCore API running on port ${PORT}`);
});
