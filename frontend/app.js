import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0';

env.allowLocalModels = false;

let direction = 'en-es';
let activeDevice = 'wasm';
const loadedPipelines = {}; 

const models = {
    'en-es': 'Xenova/opus-mt-en-es',
    'es-en': 'Xenova/opus-mt-es-en'
};

const deviceBadge = document.getElementById('device-badge');
const directionLabel = document.getElementById('direction-label');
const toggleBtn = document.getElementById('toggle-btn');
const inputText = document.getElementById('input-text');
const translateBtn = document.getElementById('translate-btn');
const statusEl = document.getElementById('status');
const outputEl = document.getElementById('output-text');

async function detectHardware() {
    if ('gpu' in navigator) {
        try {
            const adapter = await navigator.gpu.requestAdapter();
            if (adapter) {
                activeDevice = 'webgpu';
                deviceBadge.textContent = 'Aceleración: WebGPU Activa';
                return;
            }
        } catch (e) {
            console.warn('WebGPU disponible en navigator pero falló al pedir adaptador:', e);
        }
    }
    activeDevice = 'wasm';
    deviceBadge.textContent = 'Aceleración: WASM (CPU Fallback)';
}

await detectHardware();

toggleBtn.addEventListener('click', () => {
    direction = direction === 'en-es' ? 'es-en' : 'en-es';
    directionLabel.textContent = direction === 'en-es'
        ? 'Idioma: Inglés ➔ Español'
        : 'Idioma: Español ➔ Inglés';
});

async function getTranslator(dir) {
    if (loadedPipelines[dir]) {
        return loadedPipelines[dir];
    }

    const modelName = models[dir];
    statusEl.textContent = `Cargando modelo (${modelName})...`;

    const progressCallback = (info) => {
        if (info.status === 'progress') {
            const pct = Math.round(info.progress);
            statusEl.textContent = `Descargando modelo (${info.file}): ${pct}%...`;
        } else if (info.status === 'ready') {
            statusEl.textContent = 'Modelo listo.';
        }
    };

    try {
        loadedPipelines[dir] = await pipeline('translation', modelName, {
            device: activeDevice,
            progress_callback: progressCallback
        });
    } catch (err) {
        if (activeDevice === 'webgpu') {
            console.warn('Fallo al iniciar modelo en WebGPU, cambiando a WASM...', err);
            activeDevice = 'wasm';
            deviceBadge.textContent = 'Aceleración: WASM (Fallback por compatibilidad)';
            loadedPipelines[dir] = await pipeline('translation', modelName, {
                device: 'wasm',
                progress_callback: progressCallback
            });
        } else {
            throw err;
        }
    }

    return loadedPipelines[dir];
}

translateBtn.addEventListener('click', async () => {
    const text = inputText.value.trim();
    if (!text) {
        statusEl.textContent = 'Por favor, introduce algún texto.';
        return;
    }

    translateBtn.disabled = true;
    toggleBtn.disabled = true;

    try {
        const translator = await getTranslator(direction);
        statusEl.textContent = 'Traduciendo...';

        const result = await translator(text);
        outputEl.textContent = result[0].translation_text;
        statusEl.textContent = 'Traducción completada.';
    } catch (error) {
        console.error(error);
        statusEl.textContent = 'Error durante la traducción. Revisa la consola.';
        outputEl.textContent = `Error: ${error.message}`;
    } finally {
        translateBtn.disabled = false;
        toggleBtn.disabled = false;
    }
});