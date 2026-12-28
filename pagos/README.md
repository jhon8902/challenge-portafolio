# Al día — Pagos pendientes

Aplicación en español para organizar administración, servicios, suscripciones y otros pagos. La moneda inicial es COP y la zona horaria inicial es America/Bogota.

## Funciones

- Crear, editar y eliminar pagos únicos o recurrentes.
- Registrar pagos, consultar el historial y deshacer registros.
- Controlar créditos con valor inicial, cuotas pagadas y pendientes, valor ajustable de cada cuota y finalización automática.
- Recordatorios dentro de la aplicación y notificaciones del navegador.
- Calendario mensual y exportación `.ics` con alertas.
- Gráficos de pagos mensuales y distribución por categoría.
- Datos de ejemplo opcionales, que se pueden eliminar sin borrar los pagos reales.
- Copias de seguridad en JSON y exportación del historial en CSV.

Las notificaciones del navegador requieren que la aplicación esté abierta. Para recibir alertas cuando está cerrada, importa el archivo `.ics` en tu calendario. Este archivo no se sincroniza automáticamente.

## Desarrollo

```bash
npm install
npm run dev
```

```bash
npm test
npm run build
npm start
```

La aplicación publicada guarda los datos de cada usuario en PostgreSQL. En desarrollo utiliza PGlite local. Esta aplicación es independiente del portafolio ubicado en la raíz del repositorio.
