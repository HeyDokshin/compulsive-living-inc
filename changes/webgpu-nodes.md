---
bump: patch
---

### Для разработки

- Материал можно написать узлами three (TSL) вместо GLSL: `await api.render.nodes()`. Это первый шаг пилота WebGPU, в игре он ничего не меняет.
- Деревья на узлах — за переключателем `render.nodes.leaves`, по умолчанию он выключен. `npm run frame -- --nodes` меряет их рядом с нынешними, `tools/webgpu.mjs` сравнивает WebGPU и WebGL2 на лесе из моделей игры.
