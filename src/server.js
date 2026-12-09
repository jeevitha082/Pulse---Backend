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
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true },
});
app.set('io', io);

app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/notifications', notificationRoutes);

app.use((error, req, res, next) => {
  logger.error(error.message, { stack: error.stack, endpoint: req.originalUrl, method: req.method });
  const status = error.status || (error.name === 'ZodError' ? 400 : 500);
  res.status(status).json({
    message: error.name === 'ZodError' ? 'Invalid request data' : error.message || 'Server error',
  });
});

io.use((socket, next) => {
  try {
    const cookie = socket.handshake.headers.cookie || '';
    const token = cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith('token='))
      ?.split('=')[1];
    if (!token) return next(new Error('Authentication required'));
    const payload = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET || 'development-pulseworks-secret');
    socket.userId = payload.id;
    socket.join(`user:${payload.id}`);
    next();
  } catch (error) {
    next(new Error('Invalid socket token'));
  }
});

io.on('connection', (socket) => {
  io.emit('presence:update', { userId: socket.userId, online: true });
  socket.on('disconnect', () => io.emit('presence:update', { userId: socket.userId, online: false }));
});

async function start() {
  require('dotenv').config();
  await connectDB();
  const port = process.env.PORT || 5000;
  server.listen(port, () => console.log(`PulseWorks API listening on port ${port}`));
}

if (require.main === module) {
  start().catch((error) => {
    logger.error('Failed to start server', { message: error.message });
    process.exit(1);
  });
}

module.exports = { app, start };
