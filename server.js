const express = require('express');
const cors = require('cors');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.warn('Warning: SUPABASE_URL or SUPABASE_KEY is not set.');
}

const supabase = createClient(SUPABASE_URL || '', SUPABASE_KEY || '');

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({ ok: true, service: 'tv-winrate-tracker' });
});

// TradingView Webhook Endpoint
app.post('/webhook', async (req, res) => {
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

    const row = {
      symbol: String(symbol).trim().toUpperCase(),
      side: side ? String(side).trim().toUpperCase() : 'N/A',
      result: cleanResult,
      rr: cleanRR,
      session: session ? String(session).trim() : 'N/A'
    };

    const { data, error } = await supabase
      .from('trades')
      .insert([row])
      .select()
      .single();

    if (error) {
      console.error('Supabase insert error:', error);
      return res.status(500).json({ error: error.message });
    }

    return res.status(200).json({ status: 'saved', trade: data });
  } catch (err) {
    console.error('Webhook processing error:', err);
    return res.status(500).json({ error: 'Invalid payload or server error' });
  }
});

// Dashboard Stats Endpoint
app.get('/api/stats', async (req, res) => {
  try {
    const { data: trades, error } = await supabase
      .from('trades')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const list = trades || [];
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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`TV WinRate Tracker running on port ${PORT}`);
});
