const express = require('express');
const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const Task = require('../models/Task');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, and PDF files are allowed'));
    }
    cb(null, true);
  },
});

router.post('/:taskId', authenticate, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'A file is required' });
    const task = await Task.findById(req.params.taskId);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    const authorized = req.user.role === 'Admin'
      || String(task.assignedTo) === String(req.user._id)
      || String(task.createdBy) === String(req.user._id);
    if (!authorized) return res.status(403).json({ message: 'Permission denied' });
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'pulseworks/tasks', resource_type: 'auto' },
        (error, uploaded) => error ? reject(error) : resolve(uploaded),
      );
      stream.end(req.file.buffer);
    });
    task.attachment = { url: result.secure_url, name: req.file.originalname, type: req.file.mimetype };
    await task.save();
    res.json(task.attachment);
  } catch (error) { next(error); }
});

module.exports = router;
