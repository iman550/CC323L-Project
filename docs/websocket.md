
# ChatCore WebSocket API Documentation

## Overview

ChatCore uses WebSocket communication for real-time messaging between connected clients and the server.

## Connection

WebSocket connections are used for live communication.

## Supported Events

### 1. AUTH
Authenticates a connected user.

Example:
```json
{
  "type": "AUTH",
  "token": "example-token"
}
```

### 2. JOIN
Allows a user to join a chat room.

Example:
```json
{
  "type": "JOIN",
  "roomId": 1
}
```

### 3. LEAVE
Allows a user to leave a chat room.

Example:
```json
{
  "type": "LEAVE",
  "roomId": 1
}
```

### 4. MSG
Sends a message to a chat room.

Example:
```json
{
  "type": "MSG",
  "roomId": 1,
  "message": "Hello everyone"
}
```

### 5. DM
Sends a private message to another user.

Example:
```json
{
  "type": "DM",
  "receiverId": 2,
  "message": "Hello!"
}
```

### 6. PING
Checks whether the connection is active.

Example:
```json
{
  "type": "PING"
}
```

## Server Responses

- **OK:** Request processed successfully.
- **ERR:** An error occurred while processing the request.

## Notes

- WebSocket supports real-time communication.
- Users can join and leave rooms.
- Messages can be sent to rooms or individual users.
- Authentication is required for protected operations.
