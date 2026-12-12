const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DB_FILE = path.join(__dirname, 'trades.json');

// Faayilii trades.json yoo hin jiraanne uumi
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify([], null, 2));
}

function readTrades() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Error reading trades.json:', err);
    return [];
  }
}

function writeTrades(trades) {
  fs.writeFileSync(DB_FILE, JSON.stringify(trades, null, 2));
}

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({ ok: true, storage: 'trades.json' });
});

// TradingView Webhook Endpoint
app.post('/webhook', (req, res) => {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { symbol, side, result, rr, session } = body || {};

    if (!symbol || !result) {
      return res.status(400).json({ error: 'symbol and result are required' });
    }

    const cleanResult = String(result).trim().toUpperCase();
    if (!['WIN', 'LOSS'].includes(cleanResult)) {
      return res.status(400).json({ error: 'result must be WIN or LOSS' });
    }

    const defaultRR = cleanResult === 'WIN' ? 3 : -1;
    const parsedRR = rr !== undefined && rr !== null && rr !== '' ? Number(rr) : defaultRR;
    const cleanRR = Number.isFinite(parsedRR) ? parsedRR : defaultRR;

    const trades = readTrades();
    const newTrade = {
      id: Date.now(),
      created_at: new Date().toISOString(),
      symbol: String(symbol).trim().toUpperCase(),
      side: side ? String(side).trim().toUpperCase() : 'N/A',
      result: cleanResult,
      rr: cleanRR,
      session: session ? String(session).trim() : 'N/A'
    };

    trades.unshift(newTrade);
    writeTrades(trades);

    return res.status(200).json({ status: 'saved', trade: newTrade });
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(500).json({ error: 'Invalid payload or server error' });
  }
});

// Dashboard Stats Endpoint
app.get('/api/stats', (req, res) => {
  try {
    const list = readTrades();
    const total = list.length;
    const wins = list.filter(t => t.result === 'WIN').length;
    const losses = list.filter(t => t.result === 'LOSS').length;
    const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(2)) : 0;
    const netRR = Number(list.reduce((sum, t) => sum + Number(t.rr || 0), 0).toFixed(2));
    const expectancy = total > 0 ? Number((netRR / total).toFixed(2)) : 0;

    return res.json({
      total,
      wins,
      losses,
      winRate,
      netRR,
      expectancy,
      trades: list
    });
  } catch (err) {
    console.error('Stats error:', err);
    return res.status(500).json({ error: 'Failed to load stats' });
  }
});

// Reset Trades Endpoint
app.delete('/api/reset', (req, res) => {
  try {
    writeTrades([]);
    return res.json({ status: 'cleared' });
  } catch (err) {
    console.error('Reset error:', err);
    return res.status(500).json({ error: 'Failed to reset trades' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`TV WinRate Tracker (trades.json) running on port ${PORT}`);
});
