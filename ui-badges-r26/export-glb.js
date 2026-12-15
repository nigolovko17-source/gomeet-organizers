async function downloadFile(path) {
  const response = await fetch(new URL(`assets/badges/glb-r26/${path}`, import.meta.url));
  if (!response.ok) throw new Error(`Achievement export: HTTP ${response.status}`);
  return response.blob();
}

export function makeBadgeFile(badge) {
  return downloadFile(`${badge.archive ? 'archive' : badge.group}/${badge.id}.glb`);
}

export function makeCollectionFile() {
  return downloadFile('gomeet-achievements-glb.zip');
}

export async function makeCompactBadgeFile(badge) {
  const [{ readBadgeSource }, { createCoinModel }, { GLTFExporter }] = await Promise.all([
    import('./badge-geometry.js?v=26'), import('./coin-model.js?v=26'), import('./assets/vendor/GLTFExporter.js'),
  ]);
  const model = await createCoinModel({ compact: true });
  try {
    model.setBadge(badge, await readBadgeSource(badge));
    const data = await new GLTFExporter().parseAsync(model.coin, {
      binary: true, onlyVisible: true, maxTextureSize: 512,
    });
    return new Blob([data], { type: 'model/gltf-binary' });
  } finally {
    model.dispose();
  }
}
