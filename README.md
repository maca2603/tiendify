# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Panel privado del vendedor

El panel usa las tablas `public.stores` y `public.products`, protegidas por RLS.
Para configurarlas, abrí el **SQL Editor** del proyecto de Supabase y ejecutá
el contenido de [`supabase/schema.sql`](./supabase/schema.sql). El script también
crea el bucket público `tiendify-media`; las cargas y listados quedan limitados
a la carpeta del usuario autenticado, aunque los archivos pueden leerse por URL
pública. Las vistas `storefront_stores` y `storefront_products` usan
`security_invoker = true` y exponen solo campos públicos de tiendas publicadas
y productos disponibles. Las funciones `seller_get_my_store` y
`seller_get_my_products` devuelven los campos privados únicamente al vendedor
autenticado dueño de los datos. No ejecuta migraciones automáticamente desde
la aplicación.

Las vidrieras públicas se sirven en `/tienda/:slug` mediante las vistas seguras `storefront_stores` y
`storefront_products`. Desde **Mi tienda**, el vendedor puede publicar u ocultar
su tienda; las nuevas tiendas quedan ocultas hasta que el vendedor las publique.

Para habilitar compras de invitados, ejecutá `supabase/orders.sql` en el SQL
Editor después de `supabase/schema.sql`. Ese script agrega tablas privadas y RPC
transaccionales; no otorga acceso directo a pedidos, no elimina datos y no se
ejecuta automáticamente desde la aplicación. Los pedidos quedan pendientes y
el vendedor coordina el pago fuera de la plataforma. `place_store_order`
verifica tienda, disponibilidad, variantes y stock, calcula los precios en la
base de datos y reserva el stock dentro de una transacción. Si el vendedor
cancela un pedido, el stock de los productos que todavía existen se restituye.
`seller_get_my_orders` y `seller_set_order_status` quedan limitadas al dueño
autenticado de la tienda.

La URL comercial se construye en un único módulo con
`VITE_PUBLIC_SITE_ORIGIN`. Configurá esa variable en `src/.env` para desarrollo
o en el entorno de compilación con el origen HTTPS real al publicar. Mientras no
exista una configuración válida, la aplicación no muestra ni copia un enlace
comercial ni recurre a `localhost`; el slug queda visible en el panel para poder
probar la ruta manualmente en desarrollo.
