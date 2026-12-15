# Three.js 0.180.0

`three.module.min.js`, `three.core.min.js` и `THREE-LICENSE.txt` скопированы побайтно из npm-пакета `three@0.180.0`, полученного 18.11.2026 командой `npm pack`. Лицензия MIT. Рендерер загружается с локального сервера; CDN и внешних текстур при просмотре нет. Файлы включены в source inventory CHECK.

`GLTFExporter.js` и `BufferGeometryUtils.js` взяты из того же закреплённого пакета. Импорт `three` заменён на локальный `three.module.min.js`. В r13 GLTFExporter загружается при сборке файлов, стенд отдаёт готовые GLB и ZIP. `fflate.module.js` 0.8.2 из сборки Three.js сохранён как источник упаковки r12. [GLTFExporter r180](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/exporters/GLTFExporter.js) · [Лицензия fflate](FFLATE-LICENSE.txt).

Источник пакета: [npm tarball](https://registry.npmjs.org/three/-/three-0.180.0.tgz). Первичные технические справки: [ExtrudeGeometry](https://threejs.org/docs/pages/ExtrudeGeometry.html), [LatheGeometry](https://threejs.org/docs/pages/LatheGeometry.html), [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html), [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html). Фактическая проверка выполняется на локально закреплённом r180, актуальная онлайн-документация не заменяет результат браузерного прогона.
