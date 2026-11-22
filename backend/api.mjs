// Mock of the API the application calls while it bootstraps.
// Listens on 127.0.0.1 only. What it answers is a lab control, not something a visitor sets:
//   GET /__control?status=503     -> later /api/user calls answer 503 (any 200-599)
//   GET /__control?delay=1500     -> later /api/user calls answer after 1.5 s (to keep renders in flight)
//   GET /__control                -> current settings
// Each call keeps the settings that were current when it arrived.
// API_STATUS sets the initial status (default 200), API_PORT the port (default 4401).
import express from 'express';

const port = Number(process.env.API_PORT ?? 4401);
let status = Number(process.env.API_STATUS ?? 200);
let delay = 0;

const app = express();
app.disable('x-powered-by');

app.get('/__control', (req, res) => {
  if (req.query.status !== undefined) {
    const next = Number(req.query.status);
    if (!Number.isInteger(next) || next < 200 || next > 599) {
      res.status(400).json({ error: 'status must be an integer between 200 and 599' });
      return;
    }
    status = next;
  }
  if (req.query.delay !== undefined) {
    const next = Number(req.query.delay);
    if (!Number.isInteger(next) || next < 0 || next > 30_000) {
      res.status(400).json({ error: 'delay must be an integer between 0 and 30000' });
      return;
    }
    delay = next;
  }
  res.json({ status, delay });
});

app.get('/api/user', (req, res) => {
  const answer = status;
  setTimeout(() => {
    if (answer < 300) {
      res.status(answer).json({ id: 1, name: 'Ada' });
    } else {
      res.status(answer).json({ error: `status ${answer}` });
    }
  }, delay);
});

app.listen(port, '127.0.0.1', (error) => {
  if (error) {
    throw error;
  }
  console.log(`mock API listening on http://127.0.0.1:${port} (answering ${status})`);
});
