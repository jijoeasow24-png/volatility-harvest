// qqq-alert.js — Intraday 1-minute bars + live quote for the dip/recovery alert tool.
// Powers client-side polling that detects an N% intraday drop (buy signal) and a
// subsequent N% recovery off the post-signal low (sell signal).

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  // Short edge cache only — this feed needs to stay close to real time.
  res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');

  const ticker = (req.query.ticker || 'QQQ').trim().toUpperCase().slice(0, 10);

  try {
    const url = `https://query2.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1m&range=1d`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    });
    const d = await r.json();
    const raw = d.chart?.result?.[0];
    if (!raw) return res.status(404).json({ error: 'no data for ' + ticker });

    const meta = raw.meta || {};
    const q = raw.indicators?.quote?.[0] || {};
    const timestamps = raw.timestamp || [];

    const bars = [];
    for (let i = 0; i < timestamps.length; i++) {
      const c = q.close?.[i];
      if (c == null) continue;
      bars.push({
        t: timestamps[i] * 1000,
        c: Math.round(c * 100) / 100,
        h: q.high?.[i] != null ? Math.round(q.high[i] * 100) / 100 : c,
        l: q.low?.[i] != null ? Math.round(q.low[i] * 100) / 100 : c,
      });
    }

    const price = meta.regularMarketPrice ?? bars[bars.length - 1]?.c;
    if (price == null) return res.status(404).json({ error: 'no price for ' + ticker });

    const prevClose = meta.chartPreviousClose ?? meta.previousClose ?? bars[0]?.c ?? price;
    const dayHigh = bars.length ? Math.max(...bars.map(b => b.h)) : price;
    const dayLow  = bars.length ? Math.min(...bars.map(b => b.l)) : price;

    res.json({
      ticker,
      price: Math.round(price * 100) / 100,
      prevClose: Math.round(prevClose * 100) / 100,
      changePct: prevClose > 0 ? Math.round(((price - prevClose) / prevClose) * 10000) / 100 : 0,
      dayHigh: Math.round(dayHigh * 100) / 100,
      dayLow: Math.round(dayLow * 100) / 100,
      marketState: meta.marketState || 'CLOSED', // PRE, REGULAR, POST, POSTPOST, CLOSED
      exchangeTimezoneName: meta.exchangeTimezoneName || 'America/New_York',
      asOf: Date.now(),
      bars,
    });
  } catch (e) {
    res.status(500).json({ error: 'fetch failed' });
  }
}
