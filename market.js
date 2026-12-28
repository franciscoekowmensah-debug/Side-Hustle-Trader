const GLOBAL_SYMBOLS = [
    { symbol: 'AAPL', name: 'Apple Inc.', region: 'US', exchange: 'NASDAQ', sector: 'Technology', basePrice: 228.50 },
    { symbol: 'NVDA', name: 'NVIDIA Corp.', region: 'US', exchange: 'NASDAQ', sector: 'Semiconductors', basePrice: 138.20 },
    { symbol: 'MSFT', name: 'Microsoft Corp.', region: 'US', exchange: 'NASDAQ', sector: 'Technology', basePrice: 425.80 },
    { symbol: 'TSLA', name: 'Tesla Inc.', region: 'US', exchange: 'NASDAQ', sector: 'Automotive & AI', basePrice: 342.10 },
    { symbol: 'AMZN', name: 'Amazon.com Inc.', region: 'US', exchange: 'NASDAQ', sector: 'E-Commerce & Cloud', basePrice: 210.40 },
    { symbol: 'GOOGL', name: 'Alphabet Inc.', region: 'US', exchange: 'NASDAQ', sector: 'Technology', basePrice: 184.60 },
    { symbol: 'META', name: 'Meta Platforms', region: 'US', exchange: 'NASDAQ', sector: 'Social & AI', basePrice: 592.30 },
    { symbol: 'ASML', name: 'ASML Holding NV', region: 'Europe', exchange: 'EURONEXT / NASDAQ', sector: 'Semiconductors', basePrice: 718.90 },
    { symbol: 'SAP', name: 'SAP SE', region: 'Europe', exchange: 'XETRA / NYSE', sector: 'Enterprise Software', basePrice: 245.10 },
    { symbol: 'SHEL', name: 'Shell plc', region: 'Europe', exchange: 'LSE / NYSE', sector: 'Energy', basePrice: 66.40 },
    { symbol: 'TSM', name: 'TSMC', region: 'Asia', exchange: 'TWSE / NYSE', sector: 'Semiconductors', basePrice: 196.75 },
    { symbol: 'SONY', name: 'Sony Group Corp.', region: 'Asia', exchange: 'TSE / NYSE', sector: 'Consumer Tech', basePrice: 21.85 },
    { symbol: 'BTC-USD', name: 'Bitcoin', region: 'Crypto', exchange: 'CRYPTO', sector: 'Cryptocurrency', basePrice: 65000 },
    { symbol: 'ETH-USD', name: 'Ethereum', region: 'Crypto', exchange: 'CRYPTO', sector: 'Cryptocurrency', basePrice: 3500 },
    { symbol: 'BNB-USD', name: 'BNB', region: 'Crypto', exchange: 'CRYPTO', sector: 'Cryptocurrency', basePrice: 600 },
    { symbol: 'SOL-USD', name: 'Solana', region: 'Crypto', exchange: 'CRYPTO', sector: 'Cryptocurrency', basePrice: 150 },
    { symbol: 'XRP-USD', name: 'XRP', region: 'Crypto', exchange: 'CRYPTO', sector: 'Cryptocurrency', basePrice: 0.60 },
    { symbol: 'DOGE-USD', name: 'Dogecoin', region: 'Crypto', exchange: 'CRYPTO', sector: 'Cryptocurrency', basePrice: 0.16 },
    { symbol: '^GSPC', name: 'S&P 500 Index', region: 'Indices', exchange: 'US INDEX', sector: 'Broad Market', basePrice: 5985.40 },
    { symbol: '^IXIC', name: 'NASDAQ Composite', region: 'Indices', exchange: 'US INDEX', sector: 'Tech Index', basePrice: 19240.80 },
    { symbol: '^FTSE', name: 'FTSE 100 Index', region: 'Indices', exchange: 'UK INDEX', sector: 'UK Blue Chip', basePrice: 8245.60 },
    { symbol: '^N225', name: 'Nikkei 225', region: 'Indices', exchange: 'JP INDEX', sector: 'Japan Market', basePrice: 39120.50 }
];

const SYMBOL_MAP = new Map(GLOBAL_SYMBOLS.map(item => [item.symbol, item]));

const INTERVAL_CONFIG = {
    '1m': { yahooInterval: '1m', yahooRange: '1d', stepSec: 60, count: 120, ttlMs: 15 * 1000 },
    '5m': { yahooInterval: '5m', yahooRange: '5d', stepSec: 300, count: 120, ttlMs: 20 * 1000 },
    '15m': { yahooInterval: '15m', yahooRange: '5d', stepSec: 900, count: 120, ttlMs: 30 * 1000 },
    '1h': { yahooInterval: '60m', yahooRange: '1mo', stepSec: 3600, count: 120, ttlMs: 60 * 1000 },
    '1d': { yahooInterval: '1d', yahooRange: '6mo', stepSec: 86400, count: 120, ttlMs: 5 * 60 * 1000 }
};

const candleCache = new Map();
const quoteCache = new Map();

function hashSymbol(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function roundPrice(value, basePrice) {
    const decimals = basePrice < 50 ? 2 : 2;
    return Number(value.toFixed(decimals));
}

function generateFallbackCandles(meta, intervalKey) {
    const cfg = INTERVAL_CONFIG[intervalKey] || INTERVAL_CONFIG['5m'];
    const nowSec = Math.floor(Date.now() / 1000);
    const alignedNow = Math.floor(nowSec / cfg.stepSec) * cfg.stepSec;
    const volatility = cfg.stepSec >= 86400 ? 0.016 : cfg.stepSec >= 3600 ? 0.007 : 0.0025;

    // Anchor historical candles deterministically per bucket so charts remain consistent,
    // while allowing the latest candle to tick with current time.
    const candles = [];
    let price = meta.basePrice * (0.97 + (hashSymbol(meta.symbol) % 60) / 1000);
    const startSec = alignedNow - (cfg.count - 1) * cfg.stepSec;

    for (let i = 0; i < cfg.count; i++) {
        const t = startSec + i * cfg.stepSec;
        const isLast = i === cfg.count - 1;
        const bucketSeed = hashSymbol(`${meta.symbol}:${cfg.stepSec}:${isLast ? Math.floor(Date.now() / 4000) : t}`);
        const rand = seededRandom(bucketSeed);

        const open = price;
        const drift = (rand() - 0.492) * volatility * open;
        const close = Math.max(open * 0.5, open + drift);
        const wickUp = rand() * volatility * 0.6 * open;
        const wickDown = rand() * volatility * 0.6 * open;
        const high = Math.max(open, close) + wickUp;
        const low = Math.min(open, close) - wickDown;
        const volume = Math.floor((80000 + rand() * 420000) * (cfg.stepSec / 60));

        candles.push({
            time: t,
            open: roundPrice(open, meta.basePrice),
            high: roundPrice(high, meta.basePrice),
            low: roundPrice(low, meta.basePrice),
            close: roundPrice(close, meta.basePrice),
            volume
        });

        price = close;
    }

    const latest = candles[candles.length - 1];
    const prevClose = candles[candles.length - 2]?.close || latest.open;
    const dayHigh = Math.max(...candles.slice(-24).map(c => c.high));
    const dayLow = Math.min(...candles.slice(-24).map(c => c.low));

    return {
        symbol: meta.symbol,
        name: meta.name,
        region: meta.region,
        exchange: meta.exchange,
        sector: meta.sector,
        currency: 'USD',
        interval: intervalKey,
        source: 'simulated',
        marketState: 'LIVE_FEED',
        price: latest.close,
        previousClose: prevClose,
        change: roundPrice(latest.close - prevClose, meta.basePrice),
        changePercent: Number((((latest.close - prevClose) / prevClose) * 100).toFixed(2)),
        dayHigh: roundPrice(dayHigh, meta.basePrice),
        dayLow: roundPrice(dayLow, meta.basePrice),
        volume: latest.volume,
        candles,
        updatedAt: Date.now()
    };
}

async function fetchYahooChart(symbol, intervalKey) {
    const cfg = INTERVAL_CONFIG[intervalKey] || INTERVAL_CONFIG['5m'];
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${cfg.yahooInterval}&range=${cfg.yahooRange}&includePrePost=false`;

    const response = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/json'
        },
        signal: AbortSignal.timeout(4500)
    });

    if (!response.ok) {
        throw new Error(`Yahoo Finance returned ${response.status}`);
    }

    const json = await response.json();
    const result = json?.chart?.result?.[0];
    if (!result || !Array.isArray(result.timestamp) || !result.indicators?.quote?.[0]) {
        throw new Error('Incomplete chart payload');
    }

    const metaInfo = result.meta || {};
    const quote = result.indicators.quote[0];
    const timestamps = result.timestamp;
    const candles = [];
    const seenTimes = new Set();

    for (let i = 0; i < timestamps.length; i++) {
        const t = Number(timestamps[i]);
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i] ?? 0;

        if (!Number.isFinite(t) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) {
            continue;
        }
        if (seenTimes.has(t)) continue;
        seenTimes.add(t);

        candles.push({
            time: t,
            open: Number(o.toFixed(2)),
            high: Number(h.toFixed(2)),
            low: Number(l.toFixed(2)),
            close: Number(c.toFixed(2)),
            volume: Math.max(0, Math.round(Number(v) || 0))
        });
    }

    if (candles.length < 5) {
        throw new Error('Insufficient valid candles');
    }

    const meta = SYMBOL_MAP.get(symbol) || { symbol, name: metaInfo.shortName || symbol, region: 'Global', exchange: metaInfo.exchangeName || 'MARKET', sector: 'Equities', basePrice: candles[candles.length - 1].close };
    const latest = candles[candles.length - 1];
    const livePrice = Number.isFinite(metaInfo.regularMarketPrice) ? Number(metaInfo.regularMarketPrice.toFixed(2)) : latest.close;
    const prevClose = Number.isFinite(metaInfo.chartPreviousClose)
        ? Number(metaInfo.chartPreviousClose.toFixed(2))
        : (Number.isFinite(metaInfo.previousClose) ? Number(metaInfo.previousClose.toFixed(2)) : candles[0].open);

    const change = Number((livePrice - prevClose).toFixed(2));
    const changePercent = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

    return {
        symbol: meta.symbol,
        name: meta.name,
        region: meta.region,
        exchange: metaInfo.exchangeName || meta.exchange,
        sector: meta.sector,
        currency: metaInfo.currency || 'USD',
        interval: intervalKey,
        source: 'yahoo',
        marketState: metaInfo.marketState || 'REGULAR',
        price: livePrice,
        previousClose: prevClose,
        change,
        changePercent,
        dayHigh: Number((metaInfo.regularMarketDayHigh || Math.max(...candles.slice(-24).map(c => c.high))).toFixed(2)),
        dayLow: Number((metaInfo.regularMarketDayLow || Math.min(...candles.slice(-24).map(c => c.low))).toFixed(2)),
        volume: Number(metaInfo.regularMarketVolume || latest.volume || 0),
        candles: candles.slice(-160),
        updatedAt: Date.now()
    };
}

async function getCandles(symbol, intervalKey = '5m') {
    const cleanSymbol = String(symbol || 'AAPL').toUpperCase();
    const meta = SYMBOL_MAP.get(cleanSymbol);
    if (!meta) {
        return null;
    }

    const validInterval = INTERVAL_CONFIG[intervalKey] ? intervalKey : '5m';
    const cacheKey = `${cleanSymbol}:${validInterval}`;
    const cached = candleCache.get(cacheKey);
    const ttl = INTERVAL_CONFIG[validInterval].ttlMs;

    if (cached && (Date.now() - cached.updatedAt) < ttl) {
        return cached;
    }

    let payload;
    try {
        payload = await fetchYahooChart(cleanSymbol, validInterval);
    } catch (err) {
        payload = generateFallbackCandles(meta, validInterval);
    }

    candleCache.set(cacheKey, payload);
    quoteCache.set(cleanSymbol, {
        symbol: payload.symbol,
        name: payload.name,
        region: payload.region,
        exchange: payload.exchange,
        sector: payload.sector,
        price: payload.price,
        previousClose: payload.previousClose,
        change: payload.change,
        changePercent: payload.changePercent,
        dayHigh: payload.dayHigh,
        dayLow: payload.dayLow,
        volume: payload.volume,
        source: payload.source,
        marketState: payload.marketState,
        updatedAt: payload.updatedAt
    });

    return payload;
}

async function getQuote(symbol) {
    const cleanSymbol = String(symbol || 'AAPL').toUpperCase();
    const meta = SYMBOL_MAP.get(cleanSymbol);
    if (!meta) return null;

    const cached = quoteCache.get(cleanSymbol);
    if (cached && (Date.now() - cached.updatedAt) < 12 * 1000) {
        return cached;
    }

    const data = await getCandles(cleanSymbol, '5m');
    return quoteCache.get(cleanSymbol) || {
        symbol: data.symbol,
        name: data.name,
        region: data.region,
        exchange: data.exchange,
        sector: data.sector,
        price: data.price,
        previousClose: data.previousClose,
        change: data.change,
        changePercent: data.changePercent,
        dayHigh: data.dayHigh,
        dayLow: data.dayLow,
        volume: data.volume,
        source: data.source,
        marketState: data.marketState,
        updatedAt: data.updatedAt
    };
}

async function getAllQuotes() {
    const results = await Promise.all(GLOBAL_SYMBOLS.map(item => getQuote(item.symbol)));
    return results.filter(Boolean);
}

function getSymbolList() {
    return GLOBAL_SYMBOLS.map(({ symbol, name, region, exchange, sector }) => ({
        symbol,
        name,
        region,
        exchange,
        sector
    }));
}

module.exports = {
    GLOBAL_SYMBOLS,
    SYMBOL_MAP,
    getSymbolList,
    getCandles,
    getQuote,
    getAllQuotes
};
