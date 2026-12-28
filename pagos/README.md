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

## Cuentas y seguridad

Cada persona crea una cuenta con correo electrónico y contraseña, verifica su correo y accede únicamente a sus propios pagos. La cuenta incluye verificación en dos pasos opcional, recuperación de contraseña, cierre de sesiones, registro de actividad de seguridad y eliminación de cuenta.

Para enviar correos en la aplicación publicada, configura:

- `RESEND_API_KEY`: clave de API de Resend.
- `AUTH_EMAIL_FROM`: dirección remitente de un dominio verificado en Resend (opcional; el remitente de prueba de Resend tiene restricciones).

En desarrollo local, si no hay servicio de correo, los mensajes aparecen en el correo de prueba local. Mientras el servicio no esté configurado en la aplicación publicada, el usuario anterior de la aplicación privada puede seguir accediendo a sus datos y vincularlos después a una cuenta nueva.

Las contraseñas se almacenan con scrypt. Los pagos y los secretos de verificación en dos pasos se cifran con AES-256-GCM. La clave de cifrado se genera automáticamente y se conserva en la base de datos; para una protección mayor antes de un lanzamiento comercial, conviene administrar esta clave en un servicio independiente de gestión de claves.
