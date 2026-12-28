(function () {
    const state = {
        selectedSymbol: 'AAPL',
        interval: '5m',
        region: 'ALL',
        quotes: [],
        quoteMap: new Map(),
        candles: [],
        predictionStats: null,
        predictions: [],
        chart: null,
        candleSeries: null,
        volumeSeries: null
    };

    function fmtPrice(val) {
        return Number(val || 0).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function fmtVolume(val) {
        const n = Number(val || 0);
        if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
        if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
        if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
        return String(n);
    }

    function escapeText(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function isDarkMode() {
        return document.body.classList.contains('dark-mode') || localStorage.getItem('sht_theme') === 'dark';
    }

    function getChartThemeOptions() {
        const dark = isDarkMode();
        return {
            layout: {
                background: { color: dark ? '#0d1117' : '#ffffff' },
                textColor: dark ? '#8b949e' : '#4b5563'
            },
            grid: {
                vertLines: { color: dark ? '#1b222c' : '#f1f5f9' },
                horzLines: { color: dark ? '#1b222c' : '#f1f5f9' }
            },
            rightPriceScale: {
                borderColor: dark ? '#30363d' : '#e2e8f0'
            },
            timeScale: {
                borderColor: dark ? '#30363d' : '#e2e8f0',
                timeVisible: true,
                secondsVisible: false
            }
        };
    }

    function initChart() {
        const container = document.getElementById('tv-candlestick-chart');
        if (!container || typeof window.LightweightCharts === 'undefined') return;

        const themeOpts = getChartThemeOptions();
        state.chart = window.LightweightCharts.createChart(container, {
            ...themeOpts,
            crosshair: {
                mode: window.LightweightCharts.CrosshairMode.Normal
            }
        });

        window.addEventListener('sht:theme-change', () => {
            if (state.chart) {
                state.chart.applyOptions(getChartThemeOptions());
            }
        });

        state.candleSeries = state.chart.addCandlestickSeries({
            upColor: '#26a69a',
            downColor: '#ef5350',
            borderVisible: false,
            wickUpColor: '#26a69a',
            wickDownColor: '#ef5350'
        });

        state.volumeSeries = state.chart.addHistogramSeries({
            color: '#26a69a',
            priceFormat: { type: 'volume' },
            priceScaleId: ''
        });

        state.volumeSeries.priceScale().applyOptions({
            scaleMargins: { top: 0.8, bottom: 0 }
        });

        state.chart.subscribeCrosshairMove(param => {
            if (!param || !param.time) {
                updateOhlcBar(state.candles[state.candles.length - 1]);
                return;
            }
            const candle = param.seriesData.get(state.candleSeries);
            const vol = param.seriesData.get(state.volumeSeries);
            if (candle) {
                updateOhlcBar({ ...candle, volume: vol ? vol.value : 0 });
            }
        });

        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(entries => {
                for (const entry of entries) {
                    if (entry.contentRect.width > 0 && state.chart) {
                        state.chart.applyOptions({
                            width: entry.contentRect.width,
                            height: entry.contentRect.height
                        });
                    }
                }
            }).observe(container);
        }
    }

    function updateOhlcBar(candle) {
        if (!candle) return;
        const oEl = document.getElementById('ohlc-open');
        const hEl = document.getElementById('ohlc-high');
        const lEl = document.getElementById('ohlc-low');
        const cEl = document.getElementById('ohlc-close');
        const vEl = document.getElementById('ohlc-vol');
        if (oEl) oEl.textContent = fmtPrice(candle.open);
        if (hEl) hEl.textContent = fmtPrice(candle.high);
        if (lEl) lEl.textContent = fmtPrice(candle.low);
        if (cEl) cEl.textContent = fmtPrice(candle.close);
        if (vEl && candle.volume !== undefined) vEl.textContent = fmtVolume(candle.volume);
    }

    async function loadCandles(symbol, interval) {
        try {
            const res = await fetch(`/api/market/candles/${encodeURIComponent(symbol)}?interval=${encodeURIComponent(interval)}`);
            const data = await res.json();
            if (!data.success || !Array.isArray(data.candles)) return;

            state.candles = data.candles;
            if (state.candleSeries && state.volumeSeries) {
                state.candleSeries.setData(data.candles.map(c => ({
                    time: c.time,
                    open: c.open,
                    high: c.high,
                    low: c.low,
                    close: c.close
                })));
                state.volumeSeries.setData(data.candles.map(c => ({
                    time: c.time,
                    value: c.volume || 0,
                    color: c.close >= c.open ? 'rgba(38, 166, 154, 0.35)' : 'rgba(239, 83, 80, 0.35)'
                })));
                state.chart.timeScale().fitContent();
            }

            updateChartHeader(data);
            updateOhlcBar(data.candles[data.candles.length - 1]);
            updateSelectedAssetSummary();
        } catch (err) {
            console.error('Chart load failed:', err);
        }
    }

    function updateChartHeader(info) {
        if (!info) return;
        const up = Number(info.change) >= 0;
        const sign = up ? '+' : '';
        document.getElementById('chart-symbol-title').textContent = info.symbol;
        document.getElementById('chart-company-name').textContent = info.name;
        document.getElementById('chart-exchange-badge').textContent = info.exchange || 'GLOBAL';
        document.getElementById('chart-live-price').textContent = `$${fmtPrice(info.price)}`;

        const changeEl = document.getElementById('chart-live-change');
        changeEl.className = `fw-semibold ${up ? 'text-success' : 'text-danger'}`;
        changeEl.textContent = `${sign}${fmtPrice(info.change)} (${sign}${Number(info.changePercent).toFixed(2)}%)`;

        const rangeEl = document.getElementById('chart-day-range');
        if (rangeEl && info.dayLow && info.dayHigh) {
            rangeEl.textContent = `$${fmtPrice(info.dayLow)} – $${fmtPrice(info.dayHigh)}`;
        }

        const feedBadge = document.getElementById('chart-feed-badge');
        if (feedBadge) {
            feedBadge.textContent = info.source === 'yahoo' ? 'LIVE MARKET' : 'REAL-TIME FEED';
        }
    }

    async function refreshQuotes() {
        try {
            const res = await fetch('/api/market/quotes');
            const data = await res.json();
            if (!data.success || !Array.isArray(data.quotes)) return;

            state.quotes = data.quotes;
            state.quoteMap = new Map(data.quotes.map(q => [q.symbol, q]));

            renderTickerTape();
            renderWatchlist();
            updateSelectedAssetSummary();
            updateActivePredictionLive();

            const activeQuote = state.quoteMap.get(state.selectedSymbol);
            if (activeQuote) {
                updateChartHeader(activeQuote);
                if (state.candles.length > 0 && state.candleSeries) {
                    const last = { ...state.candles[state.candles.length - 1] };
                    last.close = activeQuote.price;
                    last.high = Math.max(last.high, activeQuote.price);
                    last.low = Math.min(last.low, activeQuote.price);
                    state.candles[state.candles.length - 1] = last;
                    state.candleSeries.update({
                        time: last.time,
                        open: last.open,
                        high: last.high,
                        low: last.low,
                        close: last.close
                    });
                }
            }
        } catch (err) {
            console.error('Quote refresh failed:', err);
        }
    }

    function renderTickerTape() {
        const track = document.getElementById('dashboard-market-ticker');
        if (!track || state.quotes.length === 0) return;
        const items = state.quotes.map(q => {
            const up = Number(q.changePercent) >= 0;
            return `<span class="text-nowrap small">
                <strong class="text-white">${escapeText(q.symbol)}</strong>
                <span class="text-light">$${fmtPrice(q.price)}</span>
                <span class="${up ? 'text-success' : 'text-danger'} fw-bold">${up ? '▲ +' : '▼ '}${Number(q.changePercent).toFixed(2)}%</span>
            </span>`;
        }).join('<span class="text-secondary">|</span>');
        track.innerHTML = items + '<span class="text-secondary">|</span>' + items;
    }

    function renderWatchlist() {
        const grid = document.getElementById('global-watchlist-grid');
        if (!grid) return;

        const filtered = state.region === 'ALL'
            ? state.quotes
            : state.quotes.filter(q => q.region === state.region);

        if (filtered.length === 0) {
            grid.innerHTML = '<div class="text-muted small">No symbols in this region.</div>';
            return;
        }

        grid.innerHTML = filtered.map(q => {
            const up = Number(q.changePercent) >= 0;
            const activeCls = q.symbol === state.selectedSymbol ? 'active' : '';
            return `
                <button type="button" class="watchlist-item ${activeCls}" data-symbol="${escapeText(q.symbol)}">
                    <div class="d-flex justify-content-between align-items-center">
                        <strong class="terminal-primary-text small">${escapeText(q.symbol)}</strong>
                        <span class="badge ${up ? 'bg-success' : 'bg-danger'} bg-opacity-25 ${up ? 'text-success' : 'text-danger'}" style="font-size:0.7rem;">
                            ${up ? '+' : ''}${Number(q.changePercent).toFixed(2)}%
                        </span>
                    </div>
                    <div class="text-muted text-truncate" style="font-size:0.72rem;">${escapeText(q.name)}</div>
                    <div class="terminal-primary-text fw-semibold small mt-1">$${fmtPrice(q.price)}</div>
                </button>
            `;
        }).join('');

        grid.querySelectorAll('.watchlist-item').forEach(btn => {
            btn.addEventListener('click', () => {
                selectSymbol(btn.dataset.symbol);
            });
        });
    }

    function selectSymbol(symbol) {
        if (!symbol || symbol === state.selectedSymbol) return;
        state.selectedSymbol = symbol;
        renderWatchlist();
        updateSelectedAssetSummary();
        loadCandles(symbol, state.interval);
    }

    function updateSelectedAssetSummary() {
        const quote = state.quoteMap.get(state.selectedSymbol);
        const assetEl = document.getElementById('call-selected-asset');
        const profitEl = document.getElementById('call-estimated-profit');
        if (assetEl) {
            assetEl.textContent = quote
                ? `${quote.symbol} ($${fmtPrice(quote.price)})`
                : state.selectedSymbol;
        }
        if (profitEl && state.predictionStats) {
            const base = state.predictionStats.activeCapital > 0 ? state.predictionStats.activeCapital : 100;
            const est = base * state.predictionStats.predictionBonusRate;
            profitEl.textContent = state.predictionStats.activeCapital > 0
                ? `+$${est.toFixed(2)}`
                : `+$${est.toFixed(2)} (Practice)`;
        }
    }

    async function loadPredictions() {
        try {
            const res = await fetch('/api/predictions');
            const data = await res.json();
            if (!data.success) return;

            if (Array.isArray(data.newlySettled) && data.newlySettled.length > 0) {
                data.newlySettled.forEach(item => {
                    if (item.is_practice) {
                        showToast(`Practice call on ${item.symbol} settled ${item.status === 'won' ? 'correctly' : 'incorrectly'}. No real bonus was credited.`, 'info');
                        return;
                    }
                    if (item.status === 'won') {
                        showToast(`Market Call WON on ${item.symbol}! +$${Number(item.profit).toFixed(2)} call bonus credited.`, 'success');
                    } else {
                        showToast(`Market Call on ${item.symbol} settled. No call bonus earned; your daily return is unaffected.`, 'info');
                    }
                });
                if (typeof window.loadDashboardDetails === 'function') {
                    window.loadDashboardDetails();
                }
            }

            state.predictionStats = data.stats;
            state.predictions = data.predictions || [];
            renderPredictionDesk();
        } catch (err) {
            console.error('Failed to load predictions:', err);
        }
    }

    function renderPredictionDesk() {
        const stats = state.predictionStats;
        if (!stats) return;

        document.getElementById('call-active-capital').textContent = `$${stats.activeCapital.toFixed(2)}`;
        document.getElementById('call-payout-rate').textContent = `${(stats.predictionBonusRate * 100).toFixed(1)}%`;
        document.getElementById('call-win-rate').textContent = `${stats.winRate}%`;

        const practiceNotice = document.getElementById('call-practice-notice');
        const modeBadge = document.getElementById('prediction-mode-badge');
        if (stats.activeCapital <= 0) {
            if (practiceNotice) practiceNotice.hidden = false;
            if (modeBadge) {
                modeBadge.textContent = 'PRACTICE MODE';
                modeBadge.className = 'badge bg-warning text-dark';
            }
        } else {
            if (practiceNotice) practiceNotice.hidden = true;
            if (modeBadge) {
                modeBadge.textContent = '24H LIVE CALL';
                modeBadge.className = 'badge bg-primary';
            }
        }

        const activeCall = state.predictions.find(p => p.status === 'active');
        const activeBox = document.getElementById('active-prediction-box');
        const highBtn = document.getElementById('btn-predict-high');
        const lowBtn = document.getElementById('btn-predict-low');

        if (activeCall && activeBox) {
            activeBox.hidden = false;
            document.getElementById('active-call-title').textContent =
                `${activeCall.symbol} • ${activeCall.direction === 'HIGH' ? 'HIGHER (BULLISH)' : 'LOWER (BEARISH)'}`;
            document.getElementById('active-call-entry').textContent = `$${fmtPrice(activeCall.entry_price)}`;

            const settleBtn = document.getElementById('settle-call-btn');
            const isMatured = new Date(activeCall.settles_at).getTime() <= Date.now();
            if (settleBtn) {
                settleBtn.hidden = !(isMatured || stats.allowInstantSettle);
                settleBtn.onclick = () => settlePrediction(activeCall.id);
            }

            if (highBtn && lowBtn) {
                highBtn.disabled = !stats.allowInstantSettle;
                lowBtn.disabled = !stats.allowInstantSettle;
            }
            updateActivePredictionLive();
        } else {
            if (activeBox) activeBox.hidden = true;
            if (highBtn && lowBtn) {
                highBtn.disabled = false;
                lowBtn.disabled = false;
            }
        }

        updateSelectedAssetSummary();
        renderPredictionHistory();
    }

    function updateActivePredictionLive() {
        const activeCall = state.predictions.find(p => p.status === 'active');
        if (!activeCall) return;

        const quote = state.quoteMap.get(activeCall.symbol);
        const currentPrice = quote ? Number(quote.price) : Number(activeCall.entry_price);
        const entryPrice = Number(activeCall.entry_price);
        const winning = (activeCall.direction === 'HIGH' && currentPrice >= entryPrice) ||
                        (activeCall.direction === 'LOW' && currentPrice < entryPrice);

        const curEl = document.getElementById('active-call-current');
        const statusEl = document.getElementById('active-call-live-status');
        if (curEl) curEl.textContent = `$${fmtPrice(currentPrice)}`;
        if (statusEl) {
            const pct = entryPrice > 0 ? (((currentPrice - entryPrice) / entryPrice) * 100) : 0;
            const sign = pct >= 0 ? '+' : '';
            statusEl.className = `badge ${winning ? 'bg-success' : 'bg-danger'}`;
            statusEl.textContent = `${winning ? 'IN PROFIT' : 'TRAILING'} (${sign}${pct.toFixed(2)}%)`;
        }
    }

    function updateCountdown() {
        const activeCall = state.predictions.find(p => p.status === 'active');
        const el = document.getElementById('active-call-countdown');
        if (!activeCall || !el) return;

        const diffMs = new Date(activeCall.settles_at).getTime() - Date.now();
        if (diffMs <= 0) {
            el.textContent = 'Ready to settle';
            const settleBtn = document.getElementById('settle-call-btn');
            if (settleBtn) settleBtn.hidden = false;
            return;
        }
        const hrs = Math.floor(diffMs / 3600000);
        const mins = Math.floor((diffMs % 3600000) / 60000);
        const secs = Math.floor((diffMs % 60000) / 1000);
        el.textContent = `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    }

    function renderPredictionHistory() {
        const listEl = document.getElementById('prediction-history-list');
        if (!listEl) return;

        const history = state.predictions.slice(0, 8);
        if (history.length === 0) {
            listEl.innerHTML = '<p class="small text-muted mb-0">No market calls placed yet. Pick a stock and predict Higher or Lower!</p>';
            return;
        }

        listEl.innerHTML = history.map(p => {
            const badge = p.status === 'won'
                ? '<span class="badge bg-success">WON</span>'
                : p.status === 'lost'
                    ? '<span class="badge bg-secondary">PROTECTED</span>'
                    : '<span class="badge bg-primary">ACTIVE</span>';
            const profitText = p.status === 'won'
                ? `<span class="text-success fw-bold">+$${Number(p.profit).toFixed(2)}</span>`
                : p.status === 'lost'
                    ? '<span class="text-muted">$0.00</span>'
                    : '<span class="text-info">24h</span>';
            const practiceTag = p.is_practice ? ' <span class="badge bg-dark border border-secondary text-muted">Practice</span>' : '';
            return `
                <div class="d-flex justify-content-between align-items-center py-2 terminal-history-row small">
                    <div>
                        <strong class="terminal-primary-text">${escapeText(p.symbol)}</strong>
                        <span class="${p.direction === 'HIGH' ? 'text-success' : 'text-danger'} fw-semibold">${escapeText(p.direction)}</span>${practiceTag}
                        <div class="text-muted" style="font-size:0.75rem;">
                            Entry $${fmtPrice(p.entry_price)}${p.exit_price ? ` &rarr; Exit $${fmtPrice(p.exit_price)}` : ''}
                        </div>
                    </div>
                    <div class="text-end">
                        ${badge}<br>
                        ${profitText}
                    </div>
                </div>
            `;
        }).join('');
    }

    async function placePrediction(direction) {
        const highBtn = document.getElementById('btn-predict-high');
        const lowBtn = document.getElementById('btn-predict-low');
        const activeBtn = direction === 'HIGH' ? highBtn : lowBtn;
        const originalHtml = activeBtn ? activeBtn.innerHTML : '';

        if (highBtn) highBtn.disabled = true;
        if (lowBtn) lowBtn.disabled = true;
        if (activeBtn) {
            activeBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Locking 24h Call...';
        }

        try {
            const res = await fetch('/api/predictions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbol: state.selectedSymbol, direction })
            });
            const data = await res.json();
            if (data.success) {
                showToast(data.message, 'success');
                await loadPredictions();
            } else {
                showToast(data.error || 'Could not place market call.', 'warning');
            }
        } catch (err) {
            console.error(err);
            showToast('Network error placing market call.', 'error');
        } finally {
            if (activeBtn && originalHtml) activeBtn.innerHTML = originalHtml;
            renderPredictionDesk();
        }
    }

    async function settlePrediction(id) {
        try {
            const res = await fetch(`/api/predictions/${id}/settle`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            const data = await res.json();
            if (data.success) {
                showToast(data.message, data.prediction?.status === 'won' ? 'success' : 'info');
                await loadPredictions();
                if (typeof window.loadDashboardDetails === 'function') {
                    window.loadDashboardDetails();
                }
            } else {
                showToast(data.error || 'Could not settle market call.', 'warning');
            }
        } catch (err) {
            console.error(err);
            showToast('Network error settling market call.', 'error');
        }
    }

    function bindEvents() {
        document.querySelectorAll('#chart-interval-group button').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#chart-interval-group button').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.interval = btn.dataset.interval;
                loadCandles(state.selectedSymbol, state.interval);
            });
        });

        document.querySelectorAll('#watchlist-region-tabs button').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#watchlist-region-tabs button').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                state.region = btn.dataset.region;
                renderWatchlist();
            });
        });

        document.getElementById('btn-predict-high')?.addEventListener('click', () => placePrediction('HIGH'));
        document.getElementById('btn-predict-low')?.addEventListener('click', () => placePrediction('LOW'));
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (!document.getElementById('tv-candlestick-chart')) return;
        initChart();
        bindEvents();
        refreshQuotes();
        loadCandles(state.selectedSymbol, state.interval);
        loadPredictions();

        const lowData = localStorage.getItem('sht_low_data') === 'true';
        setInterval(refreshQuotes, lowData ? 30000 : 5000);
        setInterval(() => loadCandles(state.selectedSymbol, state.interval), lowData ? 60000 : 20000);
        setInterval(updateCountdown, 1000);
    });
})();
