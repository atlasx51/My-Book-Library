// server/routes/books.js
const router     = require('express').Router();
const { body, param, query, validationResult } = require('express-validator');
const requireAuth = require('../middleware/auth');
const pool       = require('../db/pool');

const VALID_GENRES  = ['Fiction','Non-Fiction','Science Fiction','Fantasy','Mystery','Thriller','Romance','Biography','History','Self-Help','Science','Philosophy','Poetry','Other'];
const VALID_STATUSES = ['unread','reading','read'];

// All book routes require auth
router.use(requireAuth);

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
}

// ── GET /api/books ───────────────────────────────────────────
// Supports ?genre=&status=&search=&sort=added_at|title|rating&order=asc|desc
router.get('/', [
  query('genre').optional().isIn(VALID_GENRES),
  query('status').optional().isIn(VALID_STATUSES),
  query('search').optional().isString().trim().isLength({ max: 200 }),
  query('sort').optional().isIn(['added_at','title','rating','pages']),
  query('order').optional().isIn(['asc','desc']),
], validate, async (req, res) => {
  const { genre, status, search, sort = 'added_at', order = 'desc' } = req.query;
  try {
    let q = 'SELECT * FROM books WHERE user_id = $1';
    const params = [req.userId];
    let i = 2;
    if (genre)  { q += ` AND genre = $${i++}`;  params.push(genre); }
    if (status) { q += ` AND status = $${i++}`; params.push(status); }
    if (search) { q += ` AND (title ILIKE $${i} OR author ILIKE $${i})`; params.push(`%${search}%`); i++; }
    q += ` ORDER BY ${sort} ${order.toUpperCase()}`;
    const result = await pool.query(q, params);
    res.json({ books: result.rows, total: result.rowCount });
  } catch (err) {
    console.error('GET /books error:', err.message);
    res.status(500).json({ error: 'Failed to fetch books.' });
  }
});

// ── GET /api/books/stats ─────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)                                        AS total,
        COUNT(*) FILTER (WHERE status = 'read')         AS read,
        COUNT(*) FILTER (WHERE status = 'reading')      AS reading,
        COUNT(*) FILTER (WHERE status = 'unread')       AS unread,
        COUNT(DISTINCT genre)                           AS genres,
        ROUND(AVG(rating) FILTER (WHERE rating > 0), 1) AS avg_rating,
        SUM(pages) FILTER (WHERE status = 'read')       AS pages_read
      FROM books WHERE user_id = $1
    `, [req.userId]);
    res.json({ stats: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats.' });
  }
});

// ── GET /api/books/suggest ───────────────────────────────────
router.get('/suggest', async (req, res) => {
  try {
    // Prefer unread, weighted by rating, randomised
    const result = await pool.query(`
      SELECT * FROM books
      WHERE user_id = $1
      ORDER BY
        CASE WHEN status != 'read' THEN 0 ELSE 1 END,
        RANDOM()
      LIMIT 3
    `, [req.userId]);
    res.json({ suggestions: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch suggestions.' });
  }
});

// ── GET /api/books/:id ───────────────────────────────────────
router.get('/:id', [
  param('id').isUUID(),
], validate, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM books WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'Book not found.' });
    res.json({ book: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch book.' });
  }
});

// ── POST /api/books ──────────────────────────────────────────
router.post('/', [
  body('title').trim().isLength({ min: 1, max: 500 }),
  body('author').trim().isLength({ min: 1, max: 300 }),
  body('genre').optional().isIn(VALID_GENRES),
  body('pages').optional({ nullable: true }).isInt({ min: 1, max: 99999 }),
  body('summary').optional().isString().isLength({ max: 5000 }),
  body('rating').optional().isInt({ min: 0, max: 5 }),
  body('status').optional().isIn(VALID_STATUSES),
  body('emoji').optional().isString().isLength({ max: 10 }),
  body('isbn').optional().isString().isLength({ max: 20 }),
  body('cover_url').optional({ nullable: true }).isURL(),
], validate, async (req, res) => {
  const { title, author, genre = 'Other', pages, summary, rating = 0, status = 'unread', emoji = '📚', isbn, cover_url } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO books (user_id, title, author, genre, pages, summary, rating, status, emoji, isbn, cover_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.userId, title, author, genre, pages || null, summary || null, rating, status, emoji, isbn || null, cover_url || null]
    );
    res.status(201).json({ book: result.rows[0] });
  } catch (err) {
    console.error('POST /books error:', err.message);
    res.status(500).json({ error: 'Failed to add book.' });
  }
});

// ── PATCH /api/books/:id ─────────────────────────────────────
router.patch('/:id', [
  param('id').isUUID(),
  body('title').optional().trim().isLength({ min: 1, max: 500 }),
  body('author').optional().trim().isLength({ min: 1, max: 300 }),
  body('genre').optional().isIn(VALID_GENRES),
  body('pages').optional({ nullable: true }).isInt({ min: 1, max: 99999 }),
  body('summary').optional().isString().isLength({ max: 5000 }),
  body('rating').optional().isInt({ min: 0, max: 5 }),
  body('status').optional().isIn(VALID_STATUSES),
  body('emoji').optional().isString().isLength({ max: 10 }),
], validate, async (req, res) => {
  const allowed = ['title','author','genre','pages','summary','rating','status','emoji'];
  const fields = Object.keys(req.body).filter(k => allowed.includes(k));
  if (!fields.length) return res.status(400).json({ error: 'No valid fields to update.' });

  const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
  const values = fields.map(f => req.body[f]);
  try {
    const result = await pool.query(
      `UPDATE books SET ${sets} WHERE id = $1 AND user_id = $${fields.length + 2} RETURNING *`,
      [req.params.id, ...values, req.userId]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Book not found.' });
    res.json({ book: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update book.' });
  }
});

// ── DELETE /api/books/:id ────────────────────────────────────
router.delete('/:id', [
  param('id').isUUID(),
], validate, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM books WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'Book not found.' });
    res.json({ deleted: result.rows[0].id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete book.' });
  }
});

module.exports = router;
