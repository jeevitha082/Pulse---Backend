const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../models/User');
const { authenticate } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();

function signToken(id) {
  return jwt.sign({ id }, process.env.JWT_SECRET || 'development-pulseworks-secret', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
}

function setCookie(res, token) {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/register', async (req, res, next) => {
  try {
    const data = z.object({
      name: z.string().trim().min(2),
      email: z.string().email(),
      password: z.string().min(8),
    }).parse(req.body);
    if (await User.findOne({ email: data.email })) {
      return res.status(409).json({ message: 'Email already registered' });
    }
    const password = await bcrypt.hash(data.password, 12);
    const count = await User.countDocuments();
    const user = await User.create({ ...data, password, role: count === 0 ? 'Admin' : 'Member' });
    const token = signToken(user._id);
    setCookie(res, token);
    logger.info('User registered', { user: user._id, endpoint: '/api/auth/register' });
    res.status(201).json({ id: user._id, name: user.name, email: user.email, role: user.role });
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const data = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await User.findOne({ email: data.email }).select('+password');
    if (!user || !user.active || !(await bcrypt.compare(data.password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    const token = signToken(user._id);
    setCookie(res, token);
    logger.info('User logged in', { user: user._id, endpoint: '/api/auth/login' });
    res.json({ id: user._id, name: user.name, email: user.email, role: user.role });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', authenticate, (req, res) => {
  res.clearCookie('token');
  logger.info('User logged out', { user: req.user._id, endpoint: '/api/auth/logout' });
  res.json({ message: 'Logged out' });
});

router.get('/me', (req, res) => {
  if (!req.cookies?.token && !req.headers.authorization) {
    return res.json(null);
  }

  authenticate(req, res, () => {
    res.json({ id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role });
  });
});

module.exports = router;
