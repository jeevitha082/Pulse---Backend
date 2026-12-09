const express = require('express');
const { z } = require('zod');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/:userId', async (req, res, next) => {
  try {
    const messages = await Message.find({
      $or: [
        { sender: req.user._id, recipient: req.params.userId },
        { sender: req.params.userId, recipient: req.user._id },
      ],
    }).populate('sender recipient', 'name email').sort({ createdAt: 1 });
    res.json(messages);
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const data = z.object({ recipient: z.string(), text: z.string().trim().min(1).max(2000) }).parse(req.body);
    const message = await Message.create({ ...data, sender: req.user._id });
    await message.populate('sender recipient', 'name email');
    await Notification.create({ recipient: data.recipient, message: `New message from ${req.user.name}`, type: 'chat' });
    req.app.get('io')?.to(`user:${data.recipient}`).emit('chat:message', message);
    res.status(201).json(message);
  } catch (error) { next(error); }
});

module.exports = router;
