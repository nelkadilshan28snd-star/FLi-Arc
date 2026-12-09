export default function handler(req, res) {
  if (req.method === "POST" || req.method === "PUT") {
    return res.status(200).json({ ok: true, saved: true });
  }
  return res.status(200).json({ ok: true, data: {} });
}
