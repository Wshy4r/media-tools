if (document.querySelector('#stock-app #fetch_live_data')) {
    document.addEventListener('media-tools-market-request', async event => {
        const {country, id} = event.detail;
        let quote = null;
        try {
            quote = await chrome.runtime.sendMessage({country});
        } finally {
            document.dispatchEvent(new CustomEvent('media-tools-market-response', {detail: {id, quote}}));
        }
    });
    document.documentElement.dataset.mediaToolsQuotes = 'ready';
}
