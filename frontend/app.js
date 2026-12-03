import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0';

// Permitir descarga remota de modelos desde Hugging Face Hub
env.allowLocalModels = false;

// Estado de la aplicación
let direction = 'en-es'; // 'en-es' o 'es-en'
let activeDevice = 'wasm';
const loadedPipelines = {}; // Caché en memoria para no recargar modelos

const models = {
    'en-es': 'Xenova/opus-mt-en-es',
    'es-en': 'Xenova/opus-mt-es-en'
};

// Referencias al DOM
const deviceBadge = document.getElementById('device-badge');
const directionLabel = document.getElementById('direction-label');
const toggleBtn = document.getElementById('toggle-btn');
const inputText = document.getElementById('input-text');
const translateBtn = document.getElementById('translate-btn');
const statusEl = document.getElementById('status');
const outputEl = document.getElementById('output-text');

// 1. Detección de aceleración por hardware (WebGPU con fallback a WASM)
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

// 2. Alternar dirección de traducción
toggleBtn.addEventListener('click', () => {
    direction = direction === 'en-es' ? 'es-en' : 'en-es';
    directionLabel.textContent = direction === 'en-es'
        ? 'Idioma: Inglés ➔ Español'
        : 'Idioma: Español ➔ Inglés';
});

// 3. Carga del pipeline con fallback transparente si WebGPU falla en tiempo de ejecución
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
        // Si WebGPU falla al compilar el modelo, hacemos fallback automático a WASM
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

// 4. Ejecución de la traducción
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