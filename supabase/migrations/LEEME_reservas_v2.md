# Reservas v2: cómo activar, pausar y reactivar

Dos archivos:

| Archivo | Para qué |
|---|---|
| `reservas_v2_aplicar.sql` | Activa "Modificar mi turno", el estado Cancelado y el campo Duración. |
| `reservas_v2_deshacer.sql` | Lo vuelve a sacar ("pausar"). |

Los dos se pueden correr más de una vez, van en una sola transacción (o se aplican completos o no se aplica nada) y **no borran turnos**.

## Activar

1. Supabase → SQL Editor → New query.
2. Antes de nada, anota cuántos turnos hay: `select count(*) from bookings;`
3. Pega todo `reservas_v2_aplicar.sql` y dale **Run**.
4. El resultado tiene que mostrar:
   - `columnas_nuevas` = **3**
   - `restricciones_de_status` = **0**
   - `turnos_totales` = el mismo número del paso 2
5. Recarga el panel de control: aparecen el filtro "Cancelados" y el campo "Duración".

El orden entre correr el SQL y publicar la web nueva da igual:
- **Web nueva sin el SQL**: funciona como la etapa 1 (varios servicios), sin link de modificar, sin Cancelado ni Duración.
- **SQL sin la web nueva**: la web actual sigue funcionando igual (ignora las columnas nuevas).

Lo recomendado: primero el SQL, después publicar la web.

## Pausar

Corre `reservas_v2_deshacer.sql`. Tiene que dar `columnas_nuevas` = **0** y el mismo `turnos_totales`.

Sin el SQL, la web deja sola de mandar el link "Modificar mi turno" en las reservas nuevas. Si una clienta abre un link viejo, ve su reserva con un botón para escribir por WhatsApp, pero no puede cambiarla.

Al pausar se pierde:
- las duraciones cargadas a mano (vuelven a usar la duración del servicio);
- la marca "Modificado por la clienta";
- el agrupamiento de las citas de varios servicios (los turnos siguen en la agenda y ocupando su horario).

Lo que queda: los turnos cancelados siguen como "cancelled", y la agenda los sigue tomando como horario libre.

## Reactivar

Vuelve a correr `reservas_v2_aplicar.sql`.

## Si algo sale mal

Si el SQL muestra un error, no se aplicó nada: la base queda exactamente como estaba. Copia el mensaje y pásamelo.
