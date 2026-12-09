const express = require('express');
const { z } = require('zod');
const Task = require('../models/Task');
const Notification = require('../models/Notification');
const { authenticate, authorize } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.search) query.title = { $regex: req.query.search, $options: 'i' };
    if (req.user.role !== 'Admin') {
      query.$or = [{ assignedTo: req.user._id }, { createdBy: req.user._id }];
    }
    const tasks = await Task.find(query)
      .populate('assignedTo createdBy', 'name email')
      .sort(req.query.sort === 'dueDate' ? { dueDate: 1 } : { createdAt: -1 });
    res.json(tasks);
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const data = z.object({
      title: z.string().trim().min(3).max(120),
      description: z.string().max(5000).optional(),
      priority: z.enum(['Low', 'Medium', 'High']).optional(),
      status: z.enum(['Pending', 'In Progress', 'Completed']).optional(),
      dueDate: z.string().optional().nullable(),
      assignedTo: z.string().optional().nullable(),
    }).parse(req.body);
    const task = await Task.create({
      ...data,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      createdBy: req.user._id,
    });
    await task.populate('assignedTo createdBy', 'name email');
    if (task.assignedTo) {
      await Notification.create({
        recipient: task.assignedTo._id,
        message: `You were assigned: ${task.title}`,
        task: task._id,
      });
    }
    req.app.get('io')?.to(`user:${task.assignedTo?._id}`).emit('task:updated', task);
    req.app.get('io')?.to(`user:${task.assignedTo?._id}`).emit('notification', {
      message: `You were assigned: ${task.title}`,
      type: 'task',
    });
    logger.info('Task created', { user: req.user._id, task: task._id, endpoint: req.originalUrl });
    res.status(201).json(task);
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id).populate('assignedTo createdBy', 'name email');
    if (!task) return res.status(404).json({ message: 'Task not found' });
    const authorized = req.user.role === 'Admin'
      || String(task.assignedTo?._id) === String(req.user._id)
      || String(task.createdBy?._id) === String(req.user._id);
    if (!authorized) return res.status(403).json({ message: 'Permission denied' });
    res.json(task);
  } catch (error) { next(error); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    const authorized = req.user.role === 'Admin'
      || String(task.assignedTo) === String(req.user._id)
      || String(task.createdBy) === String(req.user._id);
    if (!authorized) return res.status(403).json({ message: 'Permission denied' });
    const data = z.object({
      title: z.string().trim().min(3).max(120).optional(),
      description: z.string().max(5000).optional(),
      priority: z.enum(['Low', 'Medium', 'High']).optional(),
      status: z.enum(['Pending', 'In Progress', 'Completed']).optional(),
      dueDate: z.string().optional().nullable(),
      assignedTo: z.string().optional().nullable(),
    }).parse(req.body);
    if (data.dueDate) data.dueDate = new Date(data.dueDate);
    Object.assign(task, data);
    await task.save();
    await task.populate('assignedTo createdBy', 'name email');
    req.app.get('io')?.emit('task:updated', task);
    logger.info('Task updated', { user: req.user._id, task: task._id, endpoint: req.originalUrl });
    res.json(task);
  } catch (error) { next(error); }
});

router.delete('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    await Notification.deleteMany({ task: task._id });
    req.app.get('io')?.emit('task:deleted', task._id);
    logger.info('Task deleted', { user: req.user._id, task: task._id, endpoint: req.originalUrl });
    res.json({ message: 'Task deleted' });
  } catch (error) { next(error); }
});

module.exports = router;
