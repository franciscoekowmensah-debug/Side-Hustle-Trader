const COMPANY_TRC20_WALLET = process.env.COMPANY_TRC20_WALLET || 'THKaz4HwcVjuxc3LH9JsQktgHKndyd3tuh';
const USDT_TRC20_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRONGRID_BASE_URL = (process.env.TRONGRID_BASE_URL || 'https://api.trongrid.io').replace(/\/$/, '');

function isValidTronTxHash(txHash) {
    return typeof txHash === 'string' && /^[0-9a-fA-F]{64}$/.test(txHash.trim());
}

function buildHeaders() {
    const headers = { 'Accept': 'application/json' };
    if (process.env.TRONGRID_API_KEY) {
        headers['TRON-PRO-API-KEY'] = process.env.TRONGRID_API_KEY;
    }
    return headers;
}

/**
 * Verifies a confirmed incoming USDT (TRC-20) transfer to the company wallet via TronGrid.
 * Returns { verified: true, amount, txHash, from, to, timestamp } on success,
 * or { verified: false, retryable, reason } when not found / unconfirmed / invalid.
 */
async function verifyUsdtTrc20Deposit(rawTxHash) {
    const txHash = String(rawTxHash || '').trim().toLowerCase();
    if (!isValidTronTxHash(txHash)) {
        return {
            verified: false,
            retryable: false,
            reason: 'Invalid TRON transaction hash. It must be a 64-character hex string.'
        };
    }

    const headers = buildHeaders();
    const accountTxUrl = `${TRONGRID_BASE_URL}/v1/accounts/${COMPANY_TRC20_WALLET}/transactions/trc20?only_confirmed=true&only_to=true&limit=100&contract_address=${USDT_TRC20_CONTRACT}`;

    try {
        const res = await fetch(accountTxUrl, { headers, signal: AbortSignal.timeout(7000) });
        if (!res.ok) {
            return {
                verified: false,
                retryable: true,
                reason: `TronGrid returned HTTP ${res.status}.`
            };
        }

        const payload = await res.json();
        const list = Array.isArray(payload?.data) ? payload.data : [];
        const match = list.find(item => String(item?.transaction_id || '').toLowerCase() === txHash);

        if (!match) {
            return {
                verified: false,
                retryable: true,
                reason: 'Confirmed USDT (TRC-20) transfer to our deposit wallet was not found yet. If you just sent it, wait ~60 seconds for TRON confirmation and try again.'
            };
        }

        const decimals = Number(match?.token_info?.decimals ?? 6);
        const amount = Number((Number(match.value) / Math.pow(10, decimals)).toFixed(2));
        if (!Number.isFinite(amount) || amount <= 0) {
            return {
                verified: false,
                retryable: false,
                reason: 'Transfer amount was invalid or zero.'
            };
        }

        return {
            verified: true,
            amount,
            txHash,
            from: match.from || null,
            to: match.to || COMPANY_TRC20_WALLET,
            timestamp: match.block_timestamp || Date.now()
        };
    } catch (err) {
        return {
            verified: false,
            retryable: true,
            reason: `Unable to reach TronGrid: ${err.message}`
        };
    }
}

module.exports = {
    COMPANY_TRC20_WALLET,
    USDT_TRC20_CONTRACT,
    isValidTronTxHash,
    verifyUsdtTrc20Deposit
};
