(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const items = [];
    let busy = false;
    let stop = false;
    let nextId = 1;
    let metadataQueue = Promise.resolve();
    const resizeRate = value => Math.max(1, Math.min(100, Math.round(Number(value) || 70)));
    const mode = () => $('compress-mode').value;
    const bytes = value => value < 1024 ? `${value} B` : value < 1048576 ? `${(value / 1024).toFixed(1)} KB` : `${(value / 1048576).toFixed(2)} MB`;
    const rate = value => Math.max(1, Math.min(95, Math.round(Number(value) || 30)));
    const pause = () => new Promise(resolve => setTimeout(resolve, 0));
    const size = blob => bytes(blob.size);

    function sync() {
        const done = items.filter(item => item.output);
        const original = done.reduce((sum, item) => sum + item.file.size, 0);
        const result = done.reduce((sum, item) => sum + item.output.size, 0);
        $('compress-summary').textContent = `${items.length} image${items.length === 1 ? '' : 's'} selected · ${done.length} ready` +
            (done.length ? ` · ${bytes(Math.abs(original - result))} ${result <= original ? 'saved' : 'larger'} (${Math.abs(100 * (1 - result / original)).toFixed(1)}%)` : '') +
            (busy ? ' · Working…' : '');
        $('compress-empty').hidden = items.length > 0;
        $('compress-all').disabled = busy || !items.length;
        $('compress-clear').disabled = busy || !items.length;
        $('compress-download-all').disabled = busy || !done.length;
        $('compress-apply').disabled = busy || !items.length;
        $('compress-format').disabled = busy;
        $('compress-mode').disabled = busy;
        $('compress-resize').disabled = busy;
        $('compress-drop').disabled = busy;
        $('compress-stop').hidden = !busy;
        for (const item of items) {
            item.compress.disabled = busy;
            item.remove.disabled = busy;
            item.rateInput.disabled = busy || mode() === 'resize';
            item.resizeInput.disabled = busy || mode() === 'compress';
            item.compress.textContent = mode() === 'compress' ? 'Compress' : mode() === 'resize' ? 'Resize' : 'Process';
            item.download.disabled = busy || !item.output;
        }
    }

    function showEstimate(item) {
        const target = Math.max(1, Math.floor(item.file.size * (1 - item.rate / 100)));
        const estimates = [];
        if (mode() !== 'resize') estimates.push(`${size(item.file)} − ${item.rate}% → ≈ ${bytes(target)}`);
        if (mode() !== 'compress') {
            estimates.push(item.width ? `${item.width} × ${item.height} → ${Math.max(1, Math.round(item.width * item.resize / 100))} × ${Math.max(1, Math.round(item.height * item.resize / 100))} (${item.resize}%)` : 'Reading dimensions…');
        }
        item.estimate.textContent = estimates.join(' · ');
        item.estimateNote.textContent = mode() === 'resize' ? 'Target dimensions · file size available after resizing' : 'Target size' + (mode() === 'both' ? ' and dimensions' : '');
    }

    function updateMode() {
        const resizing = mode() !== 'compress';
        $('compress-format').options[0].textContent = mode() === 'resize' ? 'Auto (original format)' : 'Auto (JPG / WebP)';
        $('compress-resize-controls').hidden = !resizing;
        $('compress-rate').closest('.compress-rate').parentElement.hidden = mode() === 'resize';
        $('compress-all').textContent = mode() === 'compress' ? 'Compress all' : mode() === 'resize' ? 'Resize all' : 'Compress & resize all';
        $('compress-help').textContent = mode() === 'compress'
            ? 'Compression targets the chosen file size reduction; dimensions may shrink if needed.'
            : mode() === 'resize' ? 'Resize keeps your selected dimensions. The resulting file size depends on the image and format.'
            : 'Both applies your exact resize percentage, then targets the file size reduction. If the size target cannot be reached at these dimensions, the result is clearly marked.';
        for (const item of items) {
            item.resizeInput.parentElement.hidden = !resizing;
            item.rateInput.parentElement.hidden = mode() === 'resize';
            discard(item, false);
        }
        sync();
    }

    function discard(item, update = true) {
        showEstimate(item);
        item.output = null;
        item.outputName = null;
        item.result.textContent = 'Ready';
        item.result.className = 'compress-result';
        if (update) sync();
    }

    function addFiles(files) {
        if (busy) return;
        let skipped = 0;
        const fragment = document.createDocumentFragment();
        for (const file of files) {
            if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !file.size) { skipped++; continue; }
            const item = { id: nextId++, file, rate: rate($('compress-rate').value), resize: resizeRate($('compress-resize').value), output: null, preview: URL.createObjectURL(file) };
            const row = document.createElement('tr');
            row.innerHTML = '<td><div class="compress-file"><img class="compress-thumb" alt="" loading="lazy"><span class="compress-name"></span></div></td><td class="compress-original"></td><td><label class="compress-row-rate">Reduce by <input type="number" min="1" max="95"> %</label><label class="compress-row-resize">Resize to <input type="number" min="1" max="100"> %</label></td><td class="compress-result-cell"><div class="compress-estimate"></div><div class="compress-muted compress-estimate-note"></div><div class="compress-result">Ready to compress</div></td><td><div class="compress-actions"><button type="button" class="btn btn-dark btn-sm">Compress</button><button type="button" class="btn btn-outline-dark btn-sm" disabled>Download</button><button type="button" class="btn btn-outline-dark btn-sm">Remove</button></div></td>';
            row.querySelector('img').src = item.preview;
            row.querySelector('.compress-name').textContent = file.name;
            row.querySelector('.compress-original').textContent = size(file);
            item.rateInput = row.querySelector('.compress-row-rate input');
            item.resizeInput = row.querySelector('.compress-row-resize input');
            item.resizeInput.value = item.resize;
            item.resizeInput.setAttribute('aria-label', `Resize percentage for ${file.name}`);
            item.resizeInput.parentElement.hidden = mode() === 'compress';
            item.rateInput.parentElement.hidden = mode() === 'resize';
            item.rateInput.value = item.rate;
            item.rateInput.setAttribute('aria-label', `Reduction percentage for ${file.name}`);
            item.result = row.querySelector('.compress-result');
            item.estimate = row.querySelector('.compress-estimate');
            item.estimateNote = row.querySelector('.compress-estimate-note');
            showEstimate(item);
            [item.compress, item.download, item.remove] = row.querySelectorAll('button');
            item.rateInput.addEventListener('input', () => {
                if (!item.rateInput.value || !item.rateInput.validity.valid) return;
                item.rate = rate(item.rateInput.value);
                discard(item);
            });
            item.rateInput.addEventListener('change', () => {
                item.rate = rate(item.rateInput.value);
                item.rateInput.value = item.rate;
                discard(item);
            });
            for (const event of ['input', 'change']) item.resizeInput.addEventListener(event, () => {
                if (event === 'input' && (!item.resizeInput.value || !item.resizeInput.validity.valid)) return;
                item.resize = resizeRate(item.resizeInput.value);
                if (event === 'change') item.resizeInput.value = item.resize;
                discard(item);
            });
            item.compress.addEventListener('click', () => run([item]));
            item.download.addEventListener('click', () => download(item.output, item.outputName));
            item.remove.addEventListener('click', () => {
                URL.revokeObjectURL(item.preview);
                items.splice(items.indexOf(item), 1);
                row.remove();
                sync();
            });
            items.push(item);
            metadataQueue = metadataQueue.then(async () => {
                if (!items.includes(item)) return;
                const image = new Image();
                try {
                    image.src = item.preview;
                    await image.decode();
                    if (!items.includes(item)) return;
                    item.width = image.naturalWidth;
                    item.height = image.naturalHeight;
                    row.querySelector('.compress-original').textContent = `${size(file)} · ${item.width} × ${item.height} · ${file.type.split('/')[1].toUpperCase()}`;
                    showEstimate(item);
                } catch {
                    if (items.includes(item)) item.estimate.textContent = 'Unable to read image dimensions';
                } finally { image.src = ''; }
            });
            fragment.appendChild(row);
        }
        $('compress-list').appendChild(fragment);
        $('compress-files').value = '';
        sync();
        if (skipped) $('compress-summary').textContent += ` · Skipped ${skipped} unsupported or empty file(s). Use JPG, PNG or WebP.`;
    }

    // This function runs inside a dedicated worker, including when opened from file://.
    function compressionWorkerMain(packedWasm) {
        const codec = self['magick-wasm'];
        const binary = Uint8Array.from(atob(packedWasm), c => c.charCodeAt(0));
        const stream = new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'));
        const ready = new Response(stream).arrayBuffer().then(data => codec.initializeImageMagick(new Uint8Array(data)));
        const formats = {'image/jpeg': codec.MagickFormat.Jpeg, 'image/png': codec.MagickFormat.Png,
            'image/webp': codec.MagickFormat.WebP};

        self.onmessage = async ({data}) => {
            try {
                await ready;
                const {file, type, action, resize, target} = data;
                const settings = new codec.MagickReadSettings();
                settings.format = formats[file.type];
                settings.frameCount = 1;
                const input = new Uint8Array(await file.arrayBuffer());
                const result = codec.ImageMagick.read(input, settings, image => {
                    image.autoOrient();
                    const scale = action === 'compress'
                        ? Math.min(1, 8192 / Math.max(image.width, image.height), Math.sqrt(24000000 / (image.width * image.height)))
                        : resize / 100;
                    const width = Math.max(1, Math.round(image.width * scale));
                    const height = Math.max(1, Math.round(image.height * scale));
                    if (width > 16384 || height > 16384 || width * height > 64000000)
                        throw new Error('Selected dimensions are too large. Choose a smaller resize percentage.');
                    if (image.width !== width || image.height !== height) image.resize(width, height);
                    if (type === 'image/jpeg') {
                        image.backgroundColor = codec.MagickColors.White;
                        image.alpha(codec.AlphaAction.Remove);
                    }
                    function encode(quality) {
                        image.quality = quality;
                        return image.write(formats[type], bytes => new Blob([bytes], {type}));
                    }
                    let best;
                    for (let attempt = 0; attempt < 16; attempt++) {
                        const high = encode(95);
                        if (action === 'resize' || high.size <= target) {
                            return {blob: high, width: image.width, height: image.height};
                        }
                        const low = encode(10);
                        if (!best || low.size < best.blob.size)
                            best = {blob: low, width: image.width, height: image.height};
                        if (low.size <= target) {
                            let lower = 10, upper = 95, blob = low;
                            while (upper - lower > 1) {
                                const mid = Math.floor((upper + lower) / 2);
                                const candidate = encode(mid);
                                if (candidate.size <= target) { lower = mid; blob = candidate; }
                                else upper = mid;
                            }
                            return {blob, width: image.width, height: image.height};
                        }
                        if (action !== 'compress' || (image.width === 1 && image.height === 1)) break;
                        const factor = Math.min(0.85, Math.max(0.2, Math.sqrt(target / low.size) * 0.92));
                        image.resize(Math.max(1, Math.round(image.width * factor)), Math.max(1, Math.round(image.height * factor)));
                    }
                    return best;
                });
                self.postMessage(result);
            } catch (error) {
                self.postMessage({error: error.message || 'Could not process the original image.'});
            }
        };
    }

    let codecScript;
    let worker;
    async function processInWorker(options) {
        if (!window.makeCompressionWorkerBlob) {
            if (!codecScript) codecScript = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.onload = resolve;
                script.onerror = () => { codecScript = null; reject(new Error('Could not load the bundled image encoder.')); };
                script.src = 'vendor/magick-wasm/codec.js';
                document.head.appendChild(script);
            });
            await codecScript;
        }
        if (!worker) {
            const url = URL.createObjectURL(window.makeCompressionWorkerBlob(compressionWorkerMain));
            try { worker = new Worker(url); }
            finally { URL.revokeObjectURL(url); }
        }
        return new Promise((resolve, reject) => {
            worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data);
            worker.onerror = event => {
                worker.terminate();
                worker = null;
                reject(new Error(event.message || 'Image encoder failed to start.'));
            };
            worker.postMessage(options);
        });
    }

    function finishImage(item, best, type, width, height, resizeOnly, target) {
        item.output = best;
        const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp';
        item.outputName = `${item.file.name.replace(/\.[^.]+$/, '')}-${mode() === 'compress' ? 'compressed' : 'resized'}-${item.id}.${extension}`;
        const saved = 100 * (1 - best.size / item.file.size);
        item.result.textContent = `Actual: ${size(best)} · ${Math.abs(saved).toFixed(1)}% ${saved >= 0 ? 'smaller' : 'larger'} · ${width} × ${height} · ${extension.toUpperCase()}` +
            (!resizeOnly && best.size > target ? ' · Closest achievable; target not reached' : '');
        item.result.className = 'compress-result compress-success';
    }

    async function compressImage(item, format) {
        if (mode() === 'compress' && item.file.type === 'image/jpeg' &&
            (format === 'auto' || format === 'image/jpeg') &&
            ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
            const response = await fetch('/api/compress-jpeg?reduce=' + item.rate, {
                method: 'POST', headers: {'Content-Type': 'image/jpeg'}, body: item.file
            });
            if (response.ok) {
                const result = await response.blob();
                if (result.type !== 'image/jpeg') throw new Error('Invalid response from JPEG encoder.');
                finishImage(item, result, result.type, Number(response.headers.get('X-Image-Width')),
                    Number(response.headers.get('X-Image-Height')), false, item.file.size * (1 - item.rate / 100));
                return;
            }
            if (![404, 501].includes(response.status)) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.error || 'Could not compress JPEG.');
            }
        }
        const action = mode();
        const type = format === 'auto'
            ? (action === 'resize' || item.file.type === 'image/jpeg' ? item.file.type : 'image/webp')
            : format;
        const target = Math.max(1, Math.floor(item.file.size * (1 - item.rate / 100)));
        const result = await processInWorker({file: item.file, type, action, resize: item.resize, target});
        if (action === 'compress' && result.blob.size >= item.file.size)
            throw new Error('Already very small; no smaller result. Original kept.');
        finishImage(item, result.blob, type, result.width, result.height, action === 'resize', target);
    }

    async function run(selection) {
        if (busy) return;
        busy = true;
        stop = false;
        const format = $('compress-format').value;
        $('compress-progress').hidden = false;
        $('compress-progress').max = selection.length;
        $('compress-progress').value = 0;
        $('compress-stop').disabled = false;
        sync();
        try {
            for (const item of selection) {
                if (stop) break;
                item.output = null;
                item.result.className = 'compress-result';
                item.result.textContent = 'Processing…';
                await pause();
                try { await compressImage(item, format); }
                catch (error) {
                    item.result.textContent = error.message || 'Could not read this image.';
                    item.result.className = 'compress-result compress-error';
                }
                $('compress-progress').value++;
                sync();
            }
        } finally {
            worker?.terminate();
            worker = null;
            busy = false;
            $('compress-progress').hidden = true;
            sync();
            if (stop) $('compress-summary').textContent += ' · Stopped. Completed results are ready to download.';
        }
    }

    function download(blob, name) {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // ZIP store method: images are already compressed; avoid another large dependency.
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
    }
    async function makeZip(selection) {
        if (selection.length > 65535) throw new Error('Too many images for one ZIP. Download smaller batches.');
        const parts = [], directory = [];
        let offset = 0, directorySize = 0;
        for (const item of selection) {
            const name = new TextEncoder().encode(item.outputName.replace(/[\\/]/g, '_'));
            const data = new Uint8Array(await item.output.arrayBuffer());
            if (name.length > 65535 || offset + data.length + name.length + 30 > 0xffffffff) throw new Error('ZIP exceeds 4 GB. Download smaller batches.');
            let crc = 0xffffffff;
            for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 255] ^ (crc >>> 8);
            crc = (crc ^ 0xffffffff) >>> 0;
            const header = new Uint8Array(30 + name.length);
            const h = new DataView(header.buffer);
            h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
            h.setUint16(12, 33, true); h.setUint32(14, crc, true);
            h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
            header.set(name, 30);
            const entry = new Uint8Array(46 + name.length);
            const e = new DataView(entry.buffer);
            e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true);
            e.setUint16(14, 33, true); e.setUint32(16, crc, true); e.setUint32(20, data.length, true); e.setUint32(24, data.length, true);
            e.setUint16(28, name.length, true); e.setUint32(42, offset, true); entry.set(name, 46);
            parts.push(header, item.output);
            directory.push(entry);
            directorySize += entry.length;
            offset += header.length + data.length;
            await pause();
        }
        if (offset + directorySize > 0xffffffff) throw new Error('ZIP exceeds 4 GB. Download smaller batches.');
        const end = new Uint8Array(22);
        const e = new DataView(end.buffer);
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, selection.length, true); e.setUint16(10, selection.length, true);
        e.setUint32(12, directorySize, true); e.setUint32(16, offset, true);
        return new Blob([...parts, ...directory, end], { type: 'application/zip' });
    }

    $('compress-drop').addEventListener('click', () => $('compress-files').click());
    $('compress-files').addEventListener('change', event => addFiles(event.target.files));
    const drop = $('compress-drop');
    drop.addEventListener('dragover', event => { event.preventDefault(); if (!busy) drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', event => { event.preventDefault(); drop.classList.remove('dragover'); addFiles(event.dataTransfer.files); });
    // Prevent an accidental drop outside the picker from navigating away from this batch.
    for (const type of ['dragover', 'drop']) $('compress-app').addEventListener(type, event => event.preventDefault());
    $('compress-rate-range').addEventListener('input', event => { $('compress-rate').value = event.target.value; });
    $('compress-rate').addEventListener('change', event => {
        event.target.value = rate(event.target.value);
        $('compress-rate-range').value = event.target.value;
    });
    $('compress-apply').addEventListener('click', () => {
        for (const item of items) {
            item.rate = rate($('compress-rate').value);
            item.rateInput.value = item.rate;
            item.resize = resizeRate($('compress-resize').value);
            item.resizeInput.value = item.resize;
            discard(item, false);
        }
        sync();
    });
    $('compress-mode').addEventListener('change', updateMode);
    $('compress-resize').addEventListener('change', event => { event.target.value = resizeRate(event.target.value); });
    $('compress-format').addEventListener('change', () => {
        for (const item of items) discard(item, false);
        sync();
    });
    $('compress-all').addEventListener('click', () => run([...items]));
    $('compress-stop').addEventListener('click', () => { stop = true; $('compress-stop').disabled = true; });
    $('compress-clear').addEventListener('click', () => {
        for (const item of items) URL.revokeObjectURL(item.preview);
        items.length = 0;
        $('compress-list').replaceChildren();
        sync();
    });
    $('compress-download-all').addEventListener('click', async () => {
        busy = true;
        sync();
        $('compress-stop').hidden = true;
        $('compress-summary').textContent = 'Preparing ZIP…';
        try { download(await makeZip(items.filter(item => item.output)), 'compressed-images.zip'); }
        catch (error) { alert(error.message || 'Could not prepare ZIP. Try individual downloads.'); }
        finally { busy = false; sync(); }
    });
    updateMode();
})();
