const express = require('express');
const { z } = require('zod');
const User = require('../models/User');
const Task = require('../models/Task');
const { authenticate, authorize } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const users = req.user.role === 'Admin'
      ? await User.find().select('-password').sort({ createdAt: -1 })
      : await User.find({ _id: { $ne: req.user._id }, active: true }).select('-password').sort({ name: 1 });
    res.json(users);
  } catch (error) { next(error); }
});

router.get('/me/tasks', async (req, res, next) => {
  try {
    const tasks = await Task.find({
      $or: [{ assignedTo: req.user._id }, { createdBy: req.user._id }],
    }).populate('assignedTo createdBy', 'name email').sort({ updatedAt: -1 });
    res.json(tasks);
  } catch (error) { next(error); }
});

router.patch('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const data = z.object({
      role: z.enum(['Admin', 'Member']).optional(),
      active: z.boolean().optional(),
    }).parse(req.body);
    const user = await User.findByIdAndUpdate(req.params.id, data, { new: true }).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    logger.info('Admin updated user', { user: req.user._id, target: user._id, endpoint: req.originalUrl });
    res.json(user);
  } catch (error) { next(error); }
});

module.exports = router;
