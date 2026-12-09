export default function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const identifier = String(body.email || body.username || body.identifier || '').trim();
  const password = String(body.password || '');

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Employee ID / email and password are required.' });
  }

  return res.status(200).json({
    ok: true,
    user: {
      id: identifier.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'user',
      name: identifier,
      email: identifier.includes('@') ? identifier : `${identifier.toLowerCase()}@fli.lk`,
      isAdmin: identifier.toLowerCase() === 'rangika' || identifier.toLowerCase() === 'admin'
    }
  });
}
