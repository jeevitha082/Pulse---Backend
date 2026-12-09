
require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const logger = require('./utils/logger');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const taskRoutes = require('./routes/taskRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const aiRoutes = require('./routes/aiRoutes');
const messageRoutes = require('./routes/messageRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

const app = express();
const server = http.createServer(app);

// Frontend URL
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// Socket.IO configuration
const io = new Server(server, {
  cors: {
    origin: CLIENT_URL,
    credentials: true,
  },
});

app.set('io', io);

// Security middleware
app.use(helmet());

app.use(cors({
  origin: CLIENT_URL,
  credentials: true,
}));

// Body parser
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Rate limiter
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}));

// Health check
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'PulseWorks API is running',
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/notifications', notificationRoutes);

// Error handling middleware
app.use((error, req, res, next) => {
  logger.error(error.message, {
    stack: error.stack,
    endpoint: req.originalUrl,
    method: req.method,
  });

  const status =
    error.status || (error.name === 'ZodError' ? 400 : 500);

  res.status(status).json({
    message:
      error.name === 'ZodError'
        ? 'Invalid request data'
        : error.message || 'Server error',
  });
});

// Socket.IO authentication
io.use((socket, next) => {
  try {
    const cookie = socket.handshake.headers.cookie || '';

    const token = cookie
      .split(';')
      .map((item) => item.trim())
      .find((item) => item.startsWith('token='))
      ?.split('=')[1];

    if (!token) {
      return next(new Error('Authentication required'));
    }

    if (!process.env.JWT_SECRET) {
      return next(new Error('JWT_SECRET is not configured'));
    }

    const payload = jwt.verify(
      decodeURIComponent(token),
      process.env.JWT_SECRET
    );

    socket.userId = payload.id;
    socket.join(`user:${payload.id}`);

    next();
  } catch (error) {
    next(new Error('Invalid socket token'));
  }
});

// Socket.IO connection
io.on('connection', (socket) => {
  console.log('Socket connected:', socket.userId);

  io.emit('presence:update', {
    userId: socket.userId,
    online: true,
  });

  socket.on('disconnect', () => {
    io.emit('presence:update', {
      userId: socket.userId,
      online: false,
    });
  });
});

// Start server
async function start() {
  try {
    // Connect MongoDB first
    await connectDB();

    const PORT = process.env.PORT || 5000;

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`PulseWorks API listening on port ${PORT}`);
    });

  } catch (error) {
    logger.error('Failed to start server', {
      message: error.message,
    });

    process.exit(1);
  }
}

// Run server
if (require.main === module) {
  start();
}

module.exports = { app, server, start };

module.exports = {
  app,
  server,
  io,
  start,
};
