# Kit Navideño para Mi Ganancia (Guía para Agente Antigravity)

Este paquete contiene los recursos gráficos, estilos CSS y el mapa de ubicación (`manifest.json`) para implementar un **Modo Navideño** limpio, moderno y no intrusivo en el sistema POS **Mi Ganancia**.

## Contenido del ZIP
- `manifest.json`: Catálogo estructurado con cada recurso, su descripción, ubicación exacta y animación recomendada.
- `christmas-animations.css`: Animaciones CSS listas para importar (con soporte para `prefers-reduced-motion`).
- `assets/svg/`: 7 vectores SVG livianos y escalables, listos para usar inmediatamente.
- `assets/png/`: Carpeta opcional por si el usuario coloca las versiones PNG ilustradas de alta resolución descargadas desde el chat.

## Instrucciones sugeridas para Antigravity
1. **Leer `manifest.json`** para identificar cada recurso y su ubicación objetivo en las pantallas de **Resumen** y **Nueva venta**.
2. **Importar `christmas-animations.css`** en el layout principal de la aplicación.
3. **Respetar la usabilidad del POS:**
   - Todos los elementos decorativos deben llevar `pointer-events: none` y `user-select: none` para no interferir con botones, precios ni el carrito.
   - El Papá Noel del carrito vacío (`04-santa-carrito-vacio`) solo debe mostrarse cuando `cart.length === 0`.
   - Mantener la nieve sutil (máximo 15–18 copos) para no afectar el rendimiento en equipos de caja.
4. **Control en Ajustes:** Crear un toggle **"Modo Navideño"** en la sección de *Ajustes* (guardado en `localStorage`) para encender o apagar toda la decoración con un clic.
