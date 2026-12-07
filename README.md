# LaTasa

Aplicación web para consultar, desde el teléfono, las tasas de cambio más usadas en Venezuela y ver cuánta brecha hay entre ellas.

**Demo:** https://tasaya.sergiopenamedina1.workers.dev/

## Qué hace

- Convierte **US$ → Bs** y **Bs → US$** con la tasa que elijas.
- Compara dos tasas y muestra si **ahorras** o **pierdes**, en bolívares y en porcentaje.
- Muestra el **Dólar BCV**, el **Euro BCV** y el **USDT (promedio P2P)**, y la brecha entre todas ellas.
- Se actualiza al abrirla, al volver a ella y cada 2 minutos mientras está abierta. Si no hay conexión, muestra las últimas tasas guardadas.

## Aviso importante

Las tasas son **referencias informativas**. Pueden diferir de lo que cobre cada comercio y pueden tener retrasos o errores según la fuente. El BCV publica su tasa una vez por día hábil; el USDT cambia durante el día. No es una oferta de compra o venta ni asesoría financiera.

La app no recopila datos personales: solo guarda en tu teléfono las tasas que elegiste y las últimas consultadas.

## Cómo funciona

Todo está en un solo archivo, `worker.js`, que corre en [Cloudflare Workers](https://workers.cloudflare.com/):

- La ruta `/` entrega la aplicación (HTML, CSS y JavaScript del navegador).
- La ruta `/api` entrega las tasas en formato JSON.
- El resultado se guarda en caché 2 minutos para no saturar las fuentes.

## Fuentes de datos

| Dato | Fuente | Notas |
|---|---|---|
| Dólar BCV | [DolarApi Venezuela](https://ve.dolarapi.com) (`/v1/dolares/oficial`) | API comunitaria, no oficial del BCV |
| Euro BCV | [DolarApi Venezuela](https://ve.dolarapi.com) (`/v1/euros/oficial`) | Igual que la anterior |
| USDT | Binance P2P (anuncios de compra de USDT con VES) | Promedio recortado: se descarta el 20 % de valores extremos. **No es una API oficial para uso público**: puede cambiar o bloquear sin aviso |
| USDT (respaldo) | DolarApi Venezuela (`/v1/dolares/paralelo`) | Se usa solo si Binance no responde; la app lo indica |

## Cómo desplegarlo

### Opción A: desde el panel de Cloudflare (sin instalar nada)

1. Crea un Worker nuevo en **Workers & Pages** con la plantilla "Hello World".
2. Toca **Edit code**, borra el contenido y pega todo `worker.js`.
3. Toca **Deploy** y abre la dirección `.workers.dev` que te da Cloudflare.

### Opción B: con Wrangler

Requiere [Node.js](https://nodejs.org/).

```bash
npm install -g wrangler   # instala la herramienta
wrangler login            # vincula tu cuenta de Cloudflare
wrangler dev              # prueba la app en tu computador (localhost)
wrangler deploy           # publica la app en Cloudflare
```

La configuración está en `wrangler.jsonc`. El campo `name` debe coincidir con el de tu Worker si quieres actualizar uno que ya existe.

## Dónde modificar cosas

Con Ctrl+F dentro de `worker.js`:

- **Nombre de la app:** busca `LaTasa`.
- **Colores:** variables `--ac`, `--bg`, etc., al inicio de la sección `<style>`.
- **Nombres de las tasas:** variable `N` en la parte final del archivo.
- **Cada cuánto se refresca:** `setInterval(cargar,120000)` (milisegundos).
- **Cuántos anuncios de Binance se promedian:** `rows: 20` en `binanceP2P()`.
- **Cuánto dura la caché:** `max-age=120` en `cachedData()` (segundos).

Dentro del bloque `const HTML = `...`` no uses comillas invertidas ni la combinación `${`, porque rompen la app.

## Ideas pendientes

- Ícono propio, pantalla completa y modo sin conexión (PWA completa).
- Botón de compartir.
- Límite de cambio brusco para descartar datos sospechosos de las fuentes.
- Publicación como app de Android.

## Créditos

Proyecto personal de **serg1nho**. Código creado con ayuda de [Claude](https://claude.ai) (Anthropic).

© 2026 serg1nho.