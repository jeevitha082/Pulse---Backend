const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.post('/summarize', async (req, res, next) => {
  try {
    const { description } = z.object({ description: z.string().trim().min(10).max(5000) }).parse(req.body);
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ message: 'GEMINI_API_KEY is not configured' });
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Summarize this task in 2 short sentences:\n${description}` }] }],
      }),
    });
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const data = await response.json();
    const summary = data.candidates?.[0]?.content?.parts?.[0]?.text || 'Unable to generate a summary.';
    res.json({ summary });
  } catch (error) { next(error); }
});

module.exports = router;
