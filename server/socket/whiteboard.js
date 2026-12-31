const Room = require('../models/Room');
const User = require('../models/User');
const jwt = require('jsonwebtoken');

// In-memory store: roomId -> { users: Map<socketId, userObj>, canvas: [] }
const activeRooms = {};

const getJoinedRoom = (socket, roomId) => {
  if (typeof roomId !== 'string') return null;
  const normalizedRoomId = roomId.toUpperCase();
  return socket.rooms.has(normalizedRoomId) ? normalizedRoomId : null;
};

module.exports = (io) => {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      if (!user) return next(new Error('Invalid user'));
      socket.data.authUser = user;
      next();
    } catch (err) {
      if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
        return next(new Error('Invalid token'));
      }
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`🔌 Client connected: ${socket.id}`);

    // ─── JOIN ROOM ───────────────────────────────────────────
    socket.on('join-room', async ({ roomId }) => {
      try {
        const authUser = socket.data.authUser;
        const room = await Room.findOne({
          roomId: roomId.toUpperCase(),
          $or: [{ host: authUser._id }, { participants: authUser._id }]
        });
        if (!room) {
          socket.emit('error', { message: 'Room not found or access denied' });
          return;
        }

        roomId = roomId.toUpperCase();
        socket.join(roomId);

        if (!activeRooms[roomId]) {
          activeRooms[roomId] = { users: new Map() };
        }

        const userEntry = {
          socketId: socket.id,
          userId: authUser._id.toString(),
          name: authUser.name,
          role: room.host.toString() === authUser._id.toString() ? 'Host' : 'Participant',
          color: `hsl(${Math.floor(Math.random() * 360)}, 70%, 60%)`
        };
        activeRooms[roomId].users.set(socket.id, userEntry);

        // Send current canvas snapshot from DB to the new user
        if (room?.canvasSnapshot) {
          socket.emit('canvas-restore', { canvasSnapshot: room.canvasSnapshot });
        }

        // Broadcast updated user list to all in room
        const userList = Array.from(activeRooms[roomId].users.values());
        io.to(roomId).emit('users-update', userList);

        // Notify others
        socket.to(roomId).emit('user-joined', {
          user: userEntry,
          message: `${user.name} joined the room`
        });

        socket.data.roomId = roomId;
        socket.data.user = userEntry;

        console.log(`👤 ${authUser.name} joined room ${roomId}`);
      } catch (err) {
        console.error('join-room error:', err);
        socket.emit('error', { message: 'Failed to join room' });
      }
    });

    // ─── DRAW ────────────────────────────────────────────────
    // Broadcast drawing stroke to all OTHER users in the room
    socket.on('draw', ({ roomId, drawData }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      socket.to(joinedRoom).emit('draw', drawData);
    });

    // ─── CURSOR MOVE ─────────────────────────────────────────
    socket.on('cursor-move', ({ roomId, x, y }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      const user = socket.data.user;
      if (user) {
        socket.to(joinedRoom).emit('cursor-move', { socketId: socket.id, name: user.name, color: user.color, x, y });
      }
    });

    // ─── UNDO / REDO (broadcast canvas state) ────────────────
    socket.on('history-change', ({ roomId, canvasSnapshot }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      socket.to(joinedRoom).emit('history-change', { canvasSnapshot });
    });

    // ─── CLEAR BOARD ─────────────────────────────────────────
    socket.on('clear-board', async ({ roomId }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      // Save cleared state to DB
      await Room.findOneAndUpdate({ roomId: joinedRoom }, { canvasSnapshot: '' });
      io.to(joinedRoom).emit('clear-board');
    });

    // ─── CHAT MESSAGE ─────────────────────────────────────────
    socket.on('chat-message', async ({ roomId, text }) => {
      try {
        const joinedRoom = getJoinedRoom(socket, roomId);
        if (!joinedRoom) return;
        const user = socket.data.user;
        if (!user || !text?.trim()) return;

        const message = {
          id: Date.now().toString(),
          senderId: user.userId,
          senderName: user.name,
          senderColor: user.color,
          text: text.trim(),
          timestamp: new Date().toISOString()
        };

        // Persist to DB
        await Room.findOneAndUpdate(
          { roomId: joinedRoom },
          { $push: { messages: { sender: user.userId, senderName: user.name, text: text.trim() } } }
        );

        // Broadcast to all in room (including sender)
        io.to(joinedRoom).emit('chat-message', message);
      } catch (err) {
        console.error('chat-message error:', err);
      }
    });

    // ─── FILE SHARE ──────────────────────────────────────────
    socket.on('file-share', ({ roomId, fileData }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      // Broadcast file to all others
      socket.to(joinedRoom).emit('file-share', fileData);
    });

    // ─── CANVAS SAVE ─────────────────────────────────────────
    socket.on('save-canvas', async ({ roomId, canvasSnapshot }) => {
      try {
        const joinedRoom = getJoinedRoom(socket, roomId);
        if (!joinedRoom) return;
        await Room.findOneAndUpdate({ roomId: joinedRoom }, { canvasSnapshot, updatedAt: Date.now() });
        socket.emit('canvas-saved', { message: 'Canvas saved to cloud!' });
      } catch (err) {
        socket.emit('error', { message: 'Failed to save canvas' });
      }
    });

    // ─── SCREEN SHARE SIGNALING (WebRTC) ─────────────────────
    socket.on('screen-share-start', ({ roomId }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      const user = socket.data.user;
      socket.to(joinedRoom).emit('screen-share-start', { from: socket.id, name: user?.name });
    });

    socket.on('screen-share-offer', ({ roomId, to, offer }) => {
      if (!getJoinedRoom(socket, roomId)) return;
      io.to(to).emit('screen-share-offer', { from: socket.id, offer });
    });

    socket.on('screen-share-answer', ({ to, answer }) => {
      io.to(to).emit('screen-share-answer', { from: socket.id, answer });
    });

    socket.on('ice-candidate', ({ to, candidate }) => {
      io.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    socket.on('screen-share-stop', ({ roomId }) => {
      const joinedRoom = getJoinedRoom(socket, roomId);
      if (!joinedRoom) return;
      socket.to(joinedRoom).emit('screen-share-stop', { from: socket.id });
    });

    // ─── DISCONNECT ──────────────────────────────────────────
    socket.on('disconnect', () => {
      const roomId = socket.data.roomId;
      const user = socket.data.user;

      if (roomId && activeRooms[roomId]) {
        activeRooms[roomId].users.delete(socket.id);

        const userList = Array.from(activeRooms[roomId].users.values());
        io.to(roomId).emit('users-update', userList);

        if (user) {
          socket.to(roomId).emit('user-left', {
            user,
            message: `${user.name} left the room`
          });
        }

        // Cleanup empty rooms from memory
        if (activeRooms[roomId].users.size === 0) {
          delete activeRooms[roomId];
        }
      }

      console.log(`❌ Client disconnected: ${socket.id}`);
    });
  });
};