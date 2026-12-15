import { createCoinRenderer } from './coin-renderer.js';

window.dispatchEvent(new CustomEvent('gomeet:mode-renderer', { detail: createCoinRenderer }));
