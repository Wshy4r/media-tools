const markets = new Map([
    ['oman', ['MSM', 'MSX30']],
    ['egypt', ['EGX', 'EGX30']],
    ['jordan', ['ASE', 'ASEGI']]
]);

async function readJson(url) {
    const response = await fetch(url, {
        headers: {Accept: 'application/json'}, credentials: 'omit',
        cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('Quote unavailable');
    return response.json();
}

async function marketQuote(country) {
    if (country === 'bahrain') {
        const {bahrain} = await readJson('https://raw.githubusercontent.com/Wshy4r/media-tools/market-data/quotes.json');
        return bahrain?.sourceUrl === 'https://bahrainbourse.com/' ? bahrain : null;
    }
    const [market, index] = markets.get(country);
    try {
        const payload = await readJson('https://www.mubasher.info/api/v1/tadawuly/marketIndex/' + market);
        const entry = payload.data.indices.find(row => row.code === index);
        if (!entry || ![entry.value, entry.change, entry.changePercentage].every(Number.isFinite))
            throw new Error('Missing index');
        const {value, change, changePercentage} = entry;
        return {value, change, changePercentage, sourceUrl: 'https://www.mubasher.info/markets/' + market};
    } catch (err) {
        if (country !== 'jordan') throw err;
    }
    const chart = await readJson('https://www.ase.com.jo/en/charts/live_market?_format=json');
    const [stamp, value] = chart.at(-1);
    const utcDay = milliseconds => Math.floor(milliseconds / 86400000);
    const previous = chart.findLast(point => utcDay(point[0]) < utcDay(stamp))?.[1];
    if (!Number.isFinite(value) || !Number.isFinite(previous) || previous <= 0)
        throw new Error('Missing Amman close');
    const change = value - previous;
    return {value, change: Number(change.toFixed(2)), changePercentage: Number((100 * change / previous).toFixed(2)),
        sourceUrl: 'https://www.ase.com.jo/en'};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith('file:') || (message?.country !== 'bahrain' && !markets.has(message?.country))) return;
    marketQuote(message.country).then(respond, () => respond(null));
    return true;
});
