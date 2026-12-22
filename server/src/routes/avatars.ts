import { Router } from 'express';

const COLORS = ['#3A4D39', '#4F6F52', '#739072', '#5D5FEF', '#877EFF', '#B5651D'];

export const avatarsRouter = Router();

/** Generated avatar for users who have not uploaded a photo. */
avatarsRouter.get('/initials', (req, res) => {
  const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 100) : '';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]!.toUpperCase())
    .join('')
    .replace(/[<>&"']/g, '');
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  const color = COLORS[hash % COLORS.length];

  res
    .type('image/svg+xml')
    .set('Cache-Control', 'public, max-age=86400')
    .send(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">` +
        `<rect width="200" height="200" fill="${color}"/>` +
        `<text x="100" y="100" dy=".35em" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="80" font-weight="600" fill="#fff">${initials || '?'}</text>` +
        `</svg>`
    );
});
